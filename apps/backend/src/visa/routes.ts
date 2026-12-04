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
import { getSku, listCatalog } from './catalog.js';
import { getVisaFileUrl, saveVisaFile, type VisaOrder, type VisaRepo } from './store.js';
import { uploadProblem } from '../services/compliance.js';
import { analyzeDocument } from '../services/documentAnalysis.js';
import { createRazorpayOrder, isRazorpayConfigured, razorpayKeyId, verifyRazorpaySignature } from '../services/razorpay.js';

const wrap = (fn: (req: Request, res: Response) => Promise<unknown>) =>
  (req: Request, res: Response, next: (e?: unknown) => void) => { fn(req, res).catch(next); };

function clean(v: unknown, max: number): string | undefined {
  const s = typeof v === 'string' ? v.trim() : '';
  return s && s.length <= max ? s : undefined;
}

/** The shape returned to the buyer/vendor — never includes another buyer's uid or internal
 *  storage paths beyond what the viewer is entitled to see. */
function publicOrder(o: VisaOrder) {
  return {
    id: o.id, skuCode: o.skuCode, destination: o.destination, nationality: o.nationality,
    category: o.category, categoryLabel: o.categoryLabel, tierLabel: o.tierLabel,
    price: o.price, currency: o.currency, travelerDetails: o.travelerDetails,
    documents: { passportUploaded: !!o.documents.passportPath, photoUploaded: !!o.documents.photoPath, supportingCount: o.documents.supportingPaths?.length ?? 0 },
    paymentStatus: o.paymentStatus, status: o.status, rejectionReason: o.rejectionReason,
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
  const vendor: RequestHandler[] = [requireAuth, requireRole('vendor')];
  const router = express.Router();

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
    res.json({ skus: listCatalog(nationality, destination, category) });
  }));

  // ── Buyer (signed in) ─────────────────────────────────────────────────────────────────────────

  router.post('/visa/orders', buyer, wrap(async (req, res) => {
    const skuCode = clean(req.body?.skuCode, 80);
    if (!skuCode) return res.status(400).json({ error: { code: 'INVALID_BODY', message: 'skuCode is required' } });
    const sku = getSku(skuCode);
    if (!sku) return res.status(404).json({ error: { code: 'SKU_NOT_FOUND', message: 'That visa product is not available' } });
    let order = await repo.createOrder({
      buyerUid: req.user!.uid, skuCode: sku.skuCode, destination: sku.destination,
      nationality: sku.nationality, category: sku.category, categoryLabel: sku.categoryLabel,
      tierLabel: sku.tierLabel, price: sku.price, currency: sku.currency,
    });
    const td = req.body?.travelerDetails;
    if (td && typeof td === 'object') {
      const name = clean(td.name, 120), dateOfBirth = clean(td.dateOfBirth, 20),
        passportNumber = clean(td.passportNumber, 30), nationality = clean(td.nationality, 80);
      if (name && dateOfBirth && passportNumber && nationality) {
        order = { ...order, travelerDetails: { name, dateOfBirth, passportNumber, nationality }, updatedAt: new Date().toISOString() };
        await repo.saveOrder(order);
      }
    }
    res.status(201).json({ order: publicOrder(order) });
  }));

  router.get('/visa/orders', buyer, wrap(async (req, res) => {
    const orders = await repo.listOrdersForUser(req.user!.uid);
    res.json({ orders: orders.map(publicOrder) });
  }));

  router.get('/visa/orders/:id', buyer, wrap(async (req, res) => {
    const order = await ownOrder(req, res);
    if (!order) return;
    let issuedDocumentUrl: string | null = null;
    if (order.status === 'issued' && order.issuedDocumentPath) issuedDocumentUrl = await getVisaFileUrl(order.issuedDocumentPath);
    res.json({ order: publicOrder(order), issuedDocumentUrl });
  }));

  /**
   * Passport/photo/supporting-document upload. Checked (type/size) and kept in storage when
   * storage is enabled. The passport also gets run through the existing document-analysis
   * pipeline for authenticity signals shown to the buyer — informational only, never a decision
   * gate: a vendor, not this heuristic, decides whether a document is acceptable.
   */
  router.post('/visa/orders/:id/documents', buyer, documentLimiter, wrap(async (req, res) => {
    const order = await ownOrder(req, res);
    if (!order) return;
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
    let analysis = null;
    if (kind === 'passport') {
      try {
        analysis = await analyzeDocument({ applicationId: order.id, documentId, documentType: 'passport', imageBase64, mimeType });
      } catch { /* best-effort — never blocks the upload itself */ }
    }
    if (kind === 'passport' && storagePath) order.documents.passportPath = storagePath;
    if (kind === 'photo' && storagePath) order.documents.photoPath = storagePath;
    if (kind === 'supporting' && storagePath) order.documents.supportingPaths = [...(order.documents.supportingPaths ?? []), storagePath];
    order.updatedAt = new Date().toISOString();
    await repo.saveOrder(order);
    res.status(201).json({ stored: !!storagePath, analysis, order: publicOrder(order) });
  }));

  /**
   * Which payment method is currently active. Online checkout (Razorpay, below) is built and
   * wired, but deliberately kept OFF for now — PAYMENT_METHOD controls which path buyers see,
   * independent of whether Razorpay keys exist, so flipping it back on later needs no code
   * change. Bank details are env-driven, never hardcoded, and openly say when they're unset.
   */
  router.get('/visa/payment-info', buyer, wrap(async (_req, res) => {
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
    res.json({ order: publicOrder(order) });
  }));

  // ── Vendor (signed in, linked by an admin invite) ────────────────────────────────────────────

  router.get('/vendor/orders', vendor, wrap(async (req, res) => {
    const vendorId = await resolveVendorId(req.user!);
    if (!vendorId) return res.status(403).json({ error: { code: 'NOT_LINKED', message: 'This login is not linked to a vendor profile.' } });
    const orders = await repo.listOrdersForVendor(vendorId);
    // A vendor working the order needs the full traveler/document picture to actually process
    // it with immigration — unlike the consultant/access-grant pattern, assignment itself is the
    // authorization here, so publicOrder's redacted shape isn't used for this view.
    res.json({ orders });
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
