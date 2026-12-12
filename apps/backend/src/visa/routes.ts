// Visa marketplace: a buyer searches the catalog, applies, uploads documents, pays, and tracks
// status; a vendor (one of our real fulfillment partners, assigned by an admin — see the
// /admin/vendors* and /admin/visa-orders* routes in app.ts) processes the order with immigration
// through their own channels and marks it issued.
//
// Mirrors apps/backend/src/b2b/routes.ts's shape: a router-factory taking the repo and auth
// middleware, a `wrap` helper for async error handling, manual validation (no zod schema here,
// matching b2b's own style) rather than bolting onto the unrelated "application" domain.

import { randomUUID } from 'node:crypto';
import express, { type Request, type RequestHandler, type Response } from 'express';
import { getSku, listCatalog, type VisaSku } from './catalog.js';
import { getVisaFileUrl, pickVendorForOrder, saveVisaFile, type VisaOrder, type VisaRepo, type VisaTravelerDetails } from './store.js';
import { uploadProblem } from '../services/compliance.js';
import { analyzeDocument } from '../services/documentAnalysis.js';
import { createRazorpayOrder, isRazorpayConfigured, razorpayKeyId, verifyRazorpaySignature } from '../services/razorpay.js';
import { isEmailConfigured, sendEligibilitySubmittedEmail, sendNewEligibilityCheckTeamEmail } from '../services/email.js';
import { appendAuditLog } from '../services/appStore.js';

/** Where a guest can reopen this application without an account — emailed to them and handed
 *  back from /submit so the client can show/bookmark it immediately. */
function statusUrl(order: VisaOrder): string {
  const base = process.env.FRONTEND_URL ?? 'http://localhost:5174';
  const token = order.guestAccessToken ? `&token=${order.guestAccessToken}` : '';
  return `${base}/visa/status?id=${order.id}${token}`;
}

/** Once a check is submitted it's frozen: re-submitting used to reset a decided result back to
 *  "Under review", and files could still be swapped after our team had looked at them. */
function stillEditable(order: VisaOrder, res: Response): boolean {
  if (order.status === 'created') return true;
  res.status(409).json({ error: { code: 'ALREADY_SUBMITTED', message: 'This check has already been submitted and can no longer be changed. Message us on WhatsApp if something needs correcting.' } });
  return false;
}

/** Traveler details from the application form, all required — the phone is how our team
 *  follows up on WhatsApp. */
function parseTraveler(td: unknown): { details: VisaTravelerDetails } | { error: string } {
  if (!td || typeof td !== 'object') return { error: 'Traveler details are required.' };
  const t = td as Record<string, unknown>;
  const name = clean(t.name, 120), dateOfBirth = clean(t.dateOfBirth, 20),
    passportNumber = clean(t.passportNumber, 30), nationality = clean(t.nationality, 80);
  const phone = clean(t.phone, 30);
  const missing = [!name && 'full name', !dateOfBirth && 'date of birth', !passportNumber && 'passport number',
    !nationality && 'nationality', !phone && 'phone number'].filter(Boolean);
  if (missing.length) return { error: `Please fill in your ${missing.join(', ')}.` };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth!) || Number.isNaN(Date.parse(dateOfBirth!)) || Date.parse(dateOfBirth!) > Date.now()) {
    return { error: 'Enter a valid date of birth.' };
  }
  const digits = phone!.replace(/[^\d]/g, '');
  if (!/^\+?[\d\s()-]+$/.test(phone!) || digits.length < 8 || digits.length > 15) {
    return { error: 'Enter a valid phone number with country code, e.g. +91 98765 43210.' };
  }
  return { details: { name: name!, dateOfBirth: dateOfBirth!, passportNumber: passportNumber!.toUpperCase(), nationality: nationality!, phone: phone! } };
}

function cardView(s: VisaSku) {
  return {
    skuCode: s.skuCode, destination: s.destination, region: s.region, nationality: s.nationality,
    category: s.category, categoryLabel: s.categoryLabel, tier: s.tier, tierLabel: s.tierLabel,
    processingDays: s.processingDays, entryType: s.entryType, price: s.price, cardFlag: s.cardFlag,
    imageUrl: s.imageUrl,
  };
}

const wrap = (fn: (req: Request, res: Response) => Promise<unknown>) =>
  (req: Request, res: Response, next: (e?: unknown) => void) => { fn(req, res).catch(next); };

/** Runs right after an order is marked 'paid', for every payment method. When auto-assign is on
 *  (the default — see /admin/visa-settings), picks an eligible vendor and assigns immediately
 *  instead of leaving it for an admin to assign by hand. Leaves the order as 'paid' when no
 *  vendor qualifies, same as if auto-assign were off. */
export async function autoAssignIfEnabled(repo: VisaRepo, order: VisaOrder, ip: string): Promise<void> {
  if (!(await repo.getAutoAssignEnabled())) return;
  const vendor = pickVendorForOrder(order, await repo.listVendors(), await repo.listAllOrders());
  if (!vendor) return;
  order.assignedVendorId = vendor.id;
  order.status = 'assigned';
  order.updatedAt = new Date().toISOString();
  await repo.saveOrder(order);
  await appendAuditLog({ actor: 'system:auto-assign', action: 'AUTO_ASSIGN_VENDOR', resource: `${order.id}:${vendor.id}`, ip });
}

function clean(v: unknown, max: number): string | undefined {
  const s = typeof v === 'string' ? v.trim() : '';
  return s && s.length <= max ? s : undefined;
}

function isEmail(v: unknown): v is string {
  return typeof v === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) && v.length <= 160;
}

/** The shape returned to the buyer/vendor — never includes another buyer's uid, the guest access
 *  token, or internal storage paths beyond what the viewer is entitled to see. */
function publicOrder(o: VisaOrder) {
  return {
    id: o.id, email: o.email, skuCode: o.skuCode, destination: o.destination, nationality: o.nationality,
    category: o.category, categoryLabel: o.categoryLabel, tierLabel: o.tierLabel,
    price: o.price, currency: o.currency, travelerDetails: o.travelerDetails,
    documents: { passportUploaded: !!o.documents.passportPath, photoUploaded: !!o.documents.photoPath, supportingCount: o.documents.supportingPaths?.length ?? 0 },
    paymentStatus: o.paymentStatus, status: o.status, rejectionReason: o.rejectionReason,
    eligibilityNotes: o.eligibilityNotes,
    claimed: !!o.buyerUid,
    createdAt: o.createdAt, updatedAt: o.updatedAt,
  };
}

export function visaRouter(
  repo: VisaRepo,
  requireAuth: RequestHandler,
  requireRole: (...roles: string[]) => RequestHandler,
  clientAccountOnly: RequestHandler,
  resolveVendorId: (user: { email?: string; uid: string }) => Promise<string | null>,
  // Same reasoning as b2b's documentLimiter: uploads here can trigger a real, billed vision call
  // per request, so this must never be unbounded even for a signed-in account.
  documentLimiter: RequestHandler = (_req, _res, next) => next(),
): express.Router {
  const buyer: RequestHandler[] = [requireAuth, clientAccountOnly];
  // clientAccountOnly reads req.user?.roles ?? [] and falls through when there's no user at all,
  // so it's also exactly right as the ONLY gate on a guest-capable route: it still blocks a
  // signed-in vendor/consultant/business-only account from using these, it just doesn't force a
  // session to exist in the first place. attachAuth (mounted globally in app.ts) has already
  // populated req.user whenever a valid bearer token is present, auth required or not.
  const buyerOrGuest: RequestHandler[] = [clientAccountOnly];
  const vendor: RequestHandler[] = [requireAuth, requireRole('vendor')];
  const router = express.Router();

  /** A signed-in buyer's own order, OR an unclaimed guest order presented with its access token
   *  (the `x-order-token` header) — the one door a guest has into their own application before
   *  they have an account at all. */
  async function ownOrGuestOrder(req: Request, res: Response): Promise<VisaOrder | null> {
    const order = await repo.getOrder(req.params.id as string);
    if (order) {
      if (req.user && order.buyerUid === req.user.uid) return order;
      const token = clean(req.headers['x-order-token'], 100);
      if (!order.buyerUid && token && order.guestAccessToken === token) return order;
    }
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Order not found' } });
    return null;
  }

  /** A signed-in buyer's own order only — used where guest access must not be enough (payment). */
  async function ownOrder(req: Request, res: Response): Promise<VisaOrder | null> {
    const order = await repo.getOrder(req.params.id as string);
    if (!order || order.buyerUid !== req.user!.uid) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Order not found' } });
      return null;
    }
    return order;
  }

  async function assignedOrder(req: Request, res: Response): Promise<{ order: VisaOrder; vendorId: string } | null> {
    const vendorId = await resolveVendorId(req.user!);
    if (!vendorId) {
      res.status(403).json({ error: { code: 'NOT_LINKED', message: 'This login is not linked to a vendor profile.' } });
      return null;
    }
    const order = await repo.getOrder(req.params.id as string);
    if (!order || order.assignedVendorId !== vendorId) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Order not found' } });
      return null;
    }
    return { order, vendorId };
  }

  // ── Catalog (public — browsing, like the Musafir search page, needs no account) ──────────────

  router.get('/visa/catalog', wrap(async (req, res) => {
    const nationality = clean(req.query.nationality, 80);
    const destination = clean(req.query.destination, 80);
    const category = clean(req.query.category, 20);
    const skus = listCatalog(nationality, destination, category);
    res.setHeader('Cache-Control', 'public, max-age=300');
    // ?view=card — just what a search/results card needs. The full SKU (documents, steps, FAQs,
    // notes) is ~5 KB each and was making the search page download ~2 MB.
    if (req.query.view === 'card') return res.json({ skus: skus.map(cardView) });
    res.json({ skus });
  }));

  /** One SKU by code — what the application form needs, instead of the whole catalog. */
  router.get('/visa/catalog/sku/:skuCode', wrap(async (req, res) => {
    const sku = getSku(String(req.params.skuCode ?? ''));
    if (!sku) return res.status(404).json({ error: { code: 'SKU_NOT_FOUND', message: 'That visa is not available' } });
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.json({ sku });
  }));

  // ── Buyer (signed in) ─────────────────────────────────────────────────────────────────────────

  /**
   * Create an order. Signed in: the normal path, buyerUid is the caller's own uid and email comes
   * from their account. Not signed in: a guest can still apply — buyerUid stays null and an email
   * is mandatory (the one contact point we have for them until they claim the order at checkout,
   * see /visa/orders/:id/claim below), returned alongside a guestAccessToken the client must hold
   * onto to reach this order again before it's claimed.
   */
  router.post('/visa/orders', buyerOrGuest, wrap(async (req, res) => {
    const skuCode = clean(req.body?.skuCode, 80);
    if (!skuCode) return res.status(400).json({ error: { code: 'INVALID_BODY', message: 'skuCode is required' } });
    const sku = getSku(skuCode);
    if (!sku) return res.status(404).json({ error: { code: 'SKU_NOT_FOUND', message: 'That visa product is not available' } });

    let buyerUid: string | null = null;
    let email: string;
    if (req.user) {
      buyerUid = req.user.uid;
      if (!isEmail(req.user.email)) return res.status(400).json({ error: { code: 'NO_ACCOUNT_EMAIL', message: 'Your account has no email on file.' } });
      email = req.user.email;
    } else {
      if (!isEmail(req.body?.email)) {
        return res.status(400).json({ error: { code: 'EMAIL_REQUIRED', message: 'A valid email address is required to apply as a guest.' } });
      }
      email = req.body.email;
    }

    // Validate traveler details before creating anything — they used to be dropped silently when
    // a field was missing, and the applicant only found out at the final submit.
    let travelerDetails: VisaTravelerDetails | undefined;
    if (req.body?.travelerDetails !== undefined) {
      const parsed = parseTraveler(req.body.travelerDetails);
      if ('error' in parsed) return res.status(400).json({ error: { code: 'INVALID_TRAVELER', message: parsed.error } });
      travelerDetails = parsed.details;
    }

    let order = await repo.createOrder({
      buyerUid, email, skuCode: sku.skuCode, destination: sku.destination,
      nationality: sku.nationality, category: sku.category, categoryLabel: sku.categoryLabel,
      tierLabel: sku.tierLabel, price: sku.price, currency: sku.currency,
    });
    if (travelerDetails) {
      order = { ...order, travelerDetails, updatedAt: new Date().toISOString() };
      await repo.saveOrder(order);
    }
    res.status(201).json({ order: publicOrder(order), guestAccessToken: order.guestAccessToken ?? null });
  }));

  /** Corrects traveler details on a check that hasn't been submitted yet — so going back in the
   *  form, or retrying after an error, updates the same check instead of creating a duplicate. */
  router.patch('/visa/orders/:id', buyerOrGuest, wrap(async (req, res) => {
    const order = await ownOrGuestOrder(req, res);
    if (!order) return;
    if (!stillEditable(order, res)) return;
    const parsed = parseTraveler(req.body?.travelerDetails);
    if ('error' in parsed) return res.status(400).json({ error: { code: 'INVALID_TRAVELER', message: parsed.error } });
    order.travelerDetails = parsed.details;
    order.updatedAt = new Date().toISOString();
    await repo.saveOrder(order);
    res.json({ order: publicOrder(order) });
  }));

  router.get('/visa/orders', buyer, wrap(async (req, res) => {
    const orders = await repo.listOrdersForUser(req.user!.uid);
    res.json({ orders: orders.map(publicOrder) });
  }));

  router.get('/visa/orders/:id', buyerOrGuest, wrap(async (req, res) => {
    const order = await ownOrGuestOrder(req, res);
    if (!order) return;
    let issuedDocumentUrl: string | null = null;
    if (order.status === 'issued' && order.issuedDocumentPath) issuedDocumentUrl = await getVisaFileUrl(order.issuedDocumentPath);
    res.json({ order: publicOrder(order), issuedDocumentUrl });
  }));

  /**
   * A signed-in buyer claims a guest order at checkout — "when going to pay then they have to
   * login": the wizard shows an inline sign-in/sign-up gate at the payment step, and once that
   * succeeds it calls this with the guestAccessToken it already holds to attach the order to the
   * now-authenticated account. Idempotent if the caller already owns it; a 403 on anything else
   * (wrong token, or someone else's order) rather than letting a guessed id/token pair through.
   */
  router.post('/visa/orders/:id/claim', requireAuth, clientAccountOnly, wrap(async (req, res) => {
    const order = await repo.getOrder(req.params.id as string);
    if (!order) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Order not found' } });
    if (order.buyerUid) {
      if (order.buyerUid !== req.user!.uid) {
        return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'This application belongs to a different account.' } });
      }
      return res.json({ order: publicOrder(order) });
    }
    const token = clean(req.body?.guestAccessToken, 100);
    if (!token || order.guestAccessToken !== token) {
      return res.status(403).json({ error: { code: 'INVALID_TOKEN', message: 'Could not verify this application.' } });
    }
    order.buyerUid = req.user!.uid;
    delete order.guestAccessToken; // Firestore's .set() rejects an explicit `undefined` value — delete the key instead.
    order.updatedAt = new Date().toISOString();
    await repo.saveOrder(order);
    res.json({ order: publicOrder(order) });
  }));

  /**
   * Passport/photo/supporting-document upload. Checked (type/size) and kept in storage when
   * storage is enabled. The passport also gets run through the existing document-analysis
   * pipeline for authenticity signals shown to the buyer — informational only, never a decision
   * gate: a vendor, not this heuristic, decides whether a document is acceptable.
   */
  router.post('/visa/orders/:id/documents', buyerOrGuest, documentLimiter, wrap(async (req, res) => {
    const order = await ownOrGuestOrder(req, res);
    if (!order) return;
    if (!stillEditable(order, res)) return;
    const kind = clean(req.body?.kind, 20);
    if (!kind || !['passport', 'photo', 'supporting'].includes(kind)) {
      return res.status(400).json({ error: { code: 'INVALID_BODY', message: 'kind must be passport, photo or supporting' } });
    }
    const mimeType = String(req.body?.mimeType ?? '').toLowerCase();
    const problem = uploadProblem(mimeType, req.body?.imageBase64);
    if (problem) return res.status(problem.status).json({ error: { code: problem.code, message: problem.message } });
    const imageBase64 = typeof req.body?.imageBase64 === 'string' ? req.body.imageBase64 : '';
    const documentId = kind === 'supporting' ? `supporting-${randomUUID()}` : kind;
    const storagePath = await saveVisaFile(order.id, documentId, imageBase64, mimeType);
    if (!storagePath) {
      // Never report success for a file we didn't keep — the whole point of this flow is that our
      // team reviews these documents.
      return res.status(503).json({ error: { code: 'UPLOAD_NOT_SAVED', message: "We couldn't save that file just now. Please try again in a minute." } });
    }
    let analysis = null;
    if (kind === 'passport') {
      try {
        analysis = await analyzeDocument({ applicationId: order.id, documentId, documentType: 'passport', imageBase64, mimeType });
      } catch { /* best-effort — never blocks the upload itself */ }
    }
    if (kind === 'passport') order.documents.passportPath = storagePath;
    if (kind === 'photo') order.documents.photoPath = storagePath;
    if (kind === 'supporting') order.documents.supportingPaths = [...(order.documents.supportingPaths ?? []), storagePath];
    order.updatedAt = new Date().toISOString();
    await repo.saveOrder(order);
    res.status(201).json({ stored: true, analysis, order: publicOrder(order) });
  }));

  /**
   * Submits a created order for a free eligibility review — no payment. Requires traveler
   * details and a stored passport copy: there's nothing for our team to judge eligibility on
   * without them. Emails the applicant a status link they can reopen without an account.
   */
  router.post('/visa/orders/:id/submit', buyerOrGuest, wrap(async (req, res) => {
    const order = await ownOrGuestOrder(req, res);
    if (!order) return;
    if (!stillEditable(order, res)) return;
    if (!order.travelerDetails) {
      return res.status(400).json({ error: { code: 'INCOMPLETE', message: 'Traveler details are required before submitting.' } });
    }
    if (!order.documents.passportPath) {
      return res.status(400).json({ error: { code: 'PASSPORT_REQUIRED', message: 'Upload a copy of your passport before submitting.' } });
    }
    order.status = 'submitted';
    order.updatedAt = new Date().toISOString();
    await repo.saveOrder(order);
    const url = statusUrl(order);
    if (isEmailConfigured()) {
      try { await sendEligibilitySubmittedEmail(order.email, order.destination, order.categoryLabel, url); } catch { /* best-effort */ }
      try {
        await sendNewEligibilityCheckTeamEmail({
          id: order.id, destination: order.destination, categoryLabel: order.categoryLabel, nationality: order.nationality,
          applicantName: order.travelerDetails.name, applicantEmail: order.email, phone: order.travelerDetails.phone,
          documentCount: [order.documents.passportPath, order.documents.photoPath].filter(Boolean).length + (order.documents.supportingPaths?.length ?? 0),
        });
      } catch (err) { console.warn('[visa] team notification failed:', (err as Error).message); }
    }
    res.json({ order: publicOrder(order), statusUrl: url });
  }));

  /**
   * Which payment method is currently active. Online checkout (Razorpay, below) is built and
   * wired, but deliberately kept OFF for now — PAYMENT_METHOD controls which path buyers see,
   * independent of whether Razorpay keys exist, so flipping it back on later needs no code
   * change. Bank details are env-driven, never hardcoded, and openly say when they're unset.
   */
  router.get('/visa/payment-info', wrap(async (_req, res) => {
    const method = process.env.PAYMENT_METHOD === 'razorpay' && isRazorpayConfigured() ? 'razorpay' : 'bank_transfer';
    res.json({
      method,
      bankTransfer: {
        bankName: process.env.BANK_TRANSFER_BANK_NAME ?? null,
        accountName: process.env.BANK_TRANSFER_ACCOUNT_NAME ?? null,
        accountNumber: process.env.BANK_TRANSFER_ACCOUNT_NUMBER ?? null,
        ifscOrSwift: process.env.BANK_TRANSFER_IFSC_OR_SWIFT ?? null,
        configured: !!(process.env.BANK_TRANSFER_ACCOUNT_NUMBER),
      },
    });
  }));

  router.post('/visa/orders/:id/pay/create', buyer, wrap(async (req, res) => {
    const order = await ownOrder(req, res);
    if (!order) return;
    if (!isRazorpayConfigured()) {
      return res.status(501).json({ error: { code: 'NOT_IMPLEMENTED', message: 'Payment processing is not yet configured on this server.' } });
    }
    const rzOrder = await createRazorpayOrder(order.price, order.currency, order.id);
    if (!rzOrder) return res.status(502).json({ error: { code: 'PAYMENT_PROVIDER_ERROR', message: 'Could not start payment. Try again shortly.' } });
    order.paymentRef = { ...order.paymentRef, razorpayOrderId: rzOrder.id };
    order.updatedAt = new Date().toISOString();
    await repo.saveOrder(order);
    res.status(201).json({ razorpayOrderId: rzOrder.id, amount: order.price, currency: order.currency, keyId: razorpayKeyId() });
  }));

  router.post('/visa/orders/:id/pay/verify', buyer, wrap(async (req, res) => {
    const order = await ownOrder(req, res);
    if (!order) return;
    const { razorpayOrderId, razorpayPaymentId, razorpaySignature } = req.body ?? {};
    if (typeof razorpayOrderId !== 'string' || typeof razorpayPaymentId !== 'string' || typeof razorpaySignature !== 'string') {
      return res.status(400).json({ error: { code: 'INVALID_BODY', message: 'razorpayOrderId, razorpayPaymentId and razorpaySignature are required' } });
    }
    // Must match the order we actually created the Razorpay order under — otherwise a buyer
    // could pay for order A and attach that receipt to order B.
    if (order.paymentRef?.razorpayOrderId !== razorpayOrderId) {
      return res.status(400).json({ error: { code: 'ORDER_MISMATCH', message: 'This payment does not match this order.' } });
    }
    if (!verifyRazorpaySignature(razorpayOrderId, razorpayPaymentId, razorpaySignature)) {
      return res.status(400).json({ error: { code: 'PAYMENT_VERIFICATION_FAILED', message: 'Could not verify this payment.' } });
    }
    order.paymentStatus = 'paid';
    order.status = 'paid';
    order.paymentRef = { ...order.paymentRef, razorpayPaymentId };
    order.updatedAt = new Date().toISOString();
    await repo.saveOrder(order);
    await autoAssignIfEnabled(repo, order, req.ip ?? '?');
    res.json({ order: publicOrder(order) });
  }));

  // ── Vendor (signed in, linked by an admin invite) ────────────────────────────────────────────

  router.get('/vendor/orders', vendor, wrap(async (req, res) => {
    const vendorId = await resolveVendorId(req.user!);
    if (!vendorId) return res.status(403).json({ error: { code: 'NOT_LINKED', message: 'This login is not linked to a vendor profile.' } });
    const orders = await repo.listOrdersForVendor(vendorId);
    // A vendor working the order needs the full traveler/document picture to actually process
    // it with immigration — unlike the consultant/access-grant pattern, assignment itself is the
    // authorization here, so publicOrder's redacted shape isn't used for this view. The guest
    // access token is the one exception: a paid, assigned order is always already claimed (pay
    // requires login), so it's never actually set here, but it's still not this viewer's secret to see.
    res.json({ orders: orders.map((o) => { const { guestAccessToken: _omit, ...rest } = o; return rest; }) });
  }));

  router.post('/vendor/orders/:id/status', vendor, documentLimiter, wrap(async (req, res) => {
    const found = await assignedOrder(req, res);
    if (!found) return;
    const { order } = found;
    const status = clean(req.body?.status, 20);
    if (!status || !['processing', 'issued', 'rejected'].includes(status)) {
      return res.status(400).json({ error: { code: 'INVALID_BODY', message: 'status must be processing, issued or rejected' } });
    }
    if (status === 'rejected') {
      order.rejectionReason = clean(req.body?.rejectionReason, 500) ?? 'Not specified';
    }
    if (status === 'issued') {
      const doc = req.body?.issuedDocument;
      if (doc && typeof doc === 'object') {
        const mimeType = String(doc.mimeType ?? '').toLowerCase();
        const problem = uploadProblem(mimeType, doc.imageBase64);
        if (problem) return res.status(problem.status).json({ error: { code: problem.code, message: problem.message } });
        const storagePath = await saveVisaFile(order.id, 'issued-evisa', String(doc.imageBase64 ?? ''), mimeType);
        if (storagePath) order.issuedDocumentPath = storagePath;
      }
    }
    order.status = status as VisaOrder['status'];
    order.updatedAt = new Date().toISOString();
    await repo.saveOrder(order);
    res.json({ order });
  }));

  return router;
}
