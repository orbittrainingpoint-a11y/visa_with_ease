// Business document requests: a company builds a checklist, sends the supplier a unique link, and sees readiness.
//
// The company side needs a signed-in account. The supplier side needs only the link: it is the key, it expires,
// and it can be revoked. The company decides; this never says a supplier is compliant or approved.

import { createHash, randomBytes, randomUUID } from 'node:crypto';
import express, { type Request, type RequestHandler, type Response } from 'express';
import type { AuditResult } from '@visaiq/contracts';
import { readiness, overallLabel, type ReceivedDocument, type TemplateItem } from './checklist.js';
import { saveSupplierFile, type B2BRepo, type BusinessRequest, type Organisation, type Template } from './store.js';
import { analyzeTradeDocument } from './tradeDocumentVision.js';
import { escapeHtml, uploadProblem } from '../services/compliance.js';
import { isEmailConfigured, sendEmail } from '../services/email.js';
import { createBusinessAiProvider, type BusinessGrounding } from '../services/aiProviders.js';
import { chatRequestSchema } from '@visaiq/contracts';

/**
 * A red_flag finding always means a person should look again. Short of that, an overall
 * "issues_to_fix" score means the check found real problems even without a single finding
 * severe enough to be a red flag on its own. "attention_needed"/"excellent" stay out of
 * this — the document is still marked received, and the full findings are there to read,
 * but minor notes shouldn't block the checklist the way an expired document does.
 */
export function analysisProblemFrom(result: AuditResult | null): string | undefined {
  if (!result) return undefined;
  const redFlag = result.findings.find((f) => f.severity === 'red_flag');
  if (redFlag) return redFlag.title;
  if (result.status === 'issues_to_fix') return 'The automated check found issues with this document.';
  return undefined;
}

// companyName and title are both set by the requesting company (org name, checklist/template
// name) with no further restriction on their content — without escaping, a company could put
// HTML in either and have it rendered inside an email sent to a third party (the supplier) from
// Visa With Ease's own sending address, which is a real phishing vector, not just a display bug.
export function supplierLinkEmailHtml(companyName: string, title: string, url: string, expiresAt: string): string {
  const safeCompany = escapeHtml(companyName);
  const safeTitle = escapeHtml(title);
  const until = new Date(expiresAt).toLocaleDateString();
  return `
    <div style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:24px">
      <h2 style="color:#0B1F4B">${safeCompany} has requested some documents</h2>
      <p style="color:#334155">${safeCompany} is asking you to supply documents for “${safeTitle}”. No account is needed — the link below is all that's required.</p>
      <a href="${url}" style="display:inline-block;background:#1A56DB;color:#fff;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:700;margin:16px 0">Review and upload</a>
      <p style="color:#94A3B8;font-size:12px;margin-top:24px">This link is valid until ${until}. If you weren't expecting this, you can ignore this email — nothing is shared until you open the link.</p>
    </div>
  `;
}

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
const isoNow = () => new Date().toISOString();

function clean(s: unknown, max: number): string | null {
  if (typeof s !== 'string') return null;
  const t = s.trim();
  return t.length > 0 && t.length <= max ? t : null;
}

function validItems(input: unknown): TemplateItem[] | null {
  if (!Array.isArray(input) || input.length === 0 || input.length > 50) return null;
  const items: TemplateItem[] = [];
  for (const raw of input) {
    const r = raw as Record<string, unknown>;
    const title = clean(r?.title, 120);
    if (!title) return null;
    items.push({ id: randomUUID(), title, description: clean(r?.description, 400) ?? '', required: r?.required !== false });
  }
  return items;
}

/** Wraps an async handler so a failure reaches the error handler instead of hanging the request. */
const wrap = (fn: (req: Request, res: Response) => Promise<unknown>) =>
  (req: Request, res: Response, next: (e?: unknown) => void) => { fn(req, res).catch(next); };

export function b2bRouter(
  repo: B2BRepo,
  requireAuth: RequestHandler,
  requireBusiness: RequestHandler,
  // Neither supplier-facing route needs an account — the token is the only gate — so without
  // its own rate limit, a link (leaked, guessed from an astronomically large space, or just a
  // scripted supplier) could poll GET without bound, or hammer the upload route, which can
  // trigger a real, billed Gemini vision call per request (the same risk the consumer app's
  // own /audit route already guards against with auditLimiter — this was the one place that
  // pattern hadn't been applied). Both default to a no-op so existing callers (and every test
  // that doesn't care about rate limiting) keep working unchanged.
  documentLimiter: RequestHandler = (_req, _res, next) => next(),
  supplyLimiter: RequestHandler = (_req, _res, next) => next(),
): express.Router {
  // Every company endpoint needs a signed-in business account. Supplier endpoints need only the link.
  const company: RequestHandler[] = [requireAuth, requireBusiness];
  const router = express.Router();
  const businessAi = createBusinessAiProvider();

  // ── The company side (signed in) ─────────────────────────────────────────────

  router.post('/organisation', company, wrap(async (req, res) => {
    const name = clean(req.body?.name, 120);
    if (!name) return res.status(400).json({ error: { code: 'INVALID_BODY', message: 'A company name is required' } });
    const existing = await repo.orgByOwner(req.user!.uid);
    if (existing) return res.status(200).json({ organisation: existing });
    const org: Organisation = { id: randomUUID(), name, ownerUid: req.user!.uid, createdAt: isoNow() };
    await repo.saveOrg(org);
    res.status(201).json({ organisation: org });
  }));

  router.get('/organisation', company, wrap(async (req, res) => {
    res.json({ organisation: await repo.orgByOwner(req.user!.uid) });
  }));

  router.post('/templates', company, wrap(async (req, res) => {
    const org = await repo.orgByOwner(req.user!.uid);
    if (!org) return res.status(409).json({ error: { code: 'NO_ORGANISATION', message: 'Create your company first' } });
    const name = clean(req.body?.name, 120);
    const items = validItems(req.body?.items);
    if (!name || !items) return res.status(400).json({ error: { code: 'INVALID_BODY', message: 'A name and 1–50 checklist items are required' } });
    const template: Template = { id: randomUUID(), orgId: org.id, name, items, createdAt: isoNow() };
    await repo.saveTemplate(template);
    res.status(201).json({ template });
  }));

  router.get('/templates', company, wrap(async (req, res) => {
    const org = await repo.orgByOwner(req.user!.uid);
    res.json({ templates: org ? await repo.templatesForOrg(org.id) : [] });
  }));

  /** Sends a checklist to a supplier. The link is returned once; only its hash is kept. */
  router.post('/requests', company, wrap(async (req, res) => {
    const org = await repo.orgByOwner(req.user!.uid);
    if (!org) return res.status(409).json({ error: { code: 'NO_ORGANISATION', message: 'Create your company first' } });
    const template = await repo.templateById(String(req.body?.templateId ?? ''));
    if (!template || template.orgId !== org.id) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Checklist not found' } });
    const supplierName = clean(req.body?.supplierName, 120);
    const supplierEmail = clean(req.body?.supplierEmail, 254);
    if (!supplierName || !supplierEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(supplierEmail)) {
      return res.status(400).json({ error: { code: 'INVALID_BODY', message: 'The supplier’s name and a valid email are required' } });
    }
    const days = Math.min(Math.max(Number(req.body?.expiresInDays ?? 14), 1), 90);
    const token = randomBytes(24).toString('base64url');
    const request: BusinessRequest = {
      id: randomUUID(),
      orgId: org.id,
      templateId: template.id,
      title: clean(req.body?.title, 120) ?? template.name,
      supplierName,
      supplierEmail,
      items: template.items.map((i) => ({ ...i })),
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + days * 86400000).toISOString(),
      revoked: false,
      createdAt: isoNow(),
      documents: [],
    };
    await repo.saveRequest(request);
    const link = `/supply/${token}`;
    let emailed = false;
    if (isEmailConfigured()) {
      try {
        const url = `${process.env.FRONTEND_URL ?? 'http://localhost:5174'}${link}`;
        emailed = await sendEmail(supplierEmail, `${org.name} needs some documents from you`, supplierLinkEmailHtml(org.name, request.title, url, request.expiresAt));
      } catch {
        // The link still works either way — it's shown below for the company to send themselves.
        emailed = false;
      }
    }
    res.status(201).json({ requestId: request.id, token, link, api: `/b2b/supply/${token}`, expiresAt: request.expiresAt, emailed });
  }));

  router.get('/requests', company, wrap(async (req, res) => {
    const org = await repo.orgByOwner(req.user!.uid);
    const now = new Date();
    const list = org ? await repo.requestsForOrg(org.id) : [];
    res.json({
      requests: list.map((r) => {
        const rd = readiness(r.items, r.documents, now);
        return { id: r.id, title: r.title, supplierName: r.supplierName, createdAt: r.createdAt, expiresAt: r.expiresAt, revoked: r.revoked, percent: rd.percent, status: overallLabel(rd) };
      }),
    });
  }));

  /** The readiness dashboard for one request. */
  router.get('/requests/:id', company, wrap(async (req, res) => {
    const org = await repo.orgByOwner(req.user!.uid);
    const r = await repo.requestById(req.params.id as string);
    if (!r || !org || r.orgId !== org.id) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Request not found' } });
    const rd = readiness(r.items, r.documents);
    res.json({
      request: { id: r.id, title: r.title, supplierName: r.supplierName, supplierEmail: r.supplierEmail, expiresAt: r.expiresAt, revoked: r.revoked },
      readiness: rd,
      status: overallLabel(rd),
      documents: r.documents,
    });
  }));

  router.post('/requests/:id/revoke', company, wrap(async (req, res) => {
    const org = await repo.orgByOwner(req.user!.uid);
    const r = await repo.requestById(req.params.id as string);
    if (!r || !org || r.orgId !== org.id) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Request not found' } });
    r.revoked = true;
    await repo.saveRequest(r);
    res.json({ id: r.id, revoked: true });
  }));

  /** A business-scoped chat assistant, grounded in the caller's own checklists and requests. */
  router.post('/chat', company, wrap(async (req, res) => {
    const parsed = chatRequestSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: { code: 'INVALID_BODY', message: 'A chat message is required' } });
    const org = await repo.orgByOwner(req.user!.uid);
    if (!org) return res.json(await businessAi.chat(parsed.data));
    const [templates, requestList] = await Promise.all([repo.templatesForOrg(org.id), repo.requestsForOrg(org.id)]);
    const now = new Date();
    const grounding: BusinessGrounding = {
      orgName: org.name,
      templates: templates.map((t) => ({ name: t.name, itemCount: t.items.length })),
      requests: requestList.map((r) => {
        const rd = readiness(r.items, r.documents, now);
        return { supplierName: r.supplierName, title: r.title, percent: rd.percent, status: overallLabel(rd), revoked: r.revoked };
      }),
    };
    res.json(await businessAi.chat(parsed.data, grounding));
  }));

  // ── The supplier side (no account: the unique link is the key) ───────────────

  async function openRequest(token: string): Promise<BusinessRequest | null> {
    const r = await repo.requestByTokenHash(hashToken(token));
    if (!r || r.revoked || Date.parse(r.expiresAt) < Date.now()) return null;
    return r;
  }

  /** The most recent uploaded document for a checklist item, so a reloading page can show its analysis again. */
  function latestDocFor(r: BusinessRequest, itemId: string): (ReceivedDocument & { analysis?: AuditResult }) | undefined {
    const mine = r.documents.filter((d) => d.itemId === itemId) as Array<ReceivedDocument & { analysis?: AuditResult }>;
    return mine.length === 0 ? undefined : mine.reduce((a, b) => (a.uploadedAt >= b.uploadedAt ? a : b));
  }

  router.get('/supply/:token', supplyLimiter, wrap(async (req, res) => {
    const r = await openRequest(req.params.token as string);
    if (!r) return res.status(404).json({ error: { code: 'LINK_NOT_AVAILABLE', message: 'This link has expired or was cancelled. Ask the sender for a new one.' } });
    const org = await repo.orgById(r.orgId);
    const rd = readiness(r.items, r.documents);
    // What the supplier sees: the checklist, their own progress, and — if a check ran on their
    // latest upload for an item — what it found. Nothing about the company beyond its name.
    res.json({
      title: r.title,
      requestedBy: org?.name ?? 'the requesting company',
      expiresAt: r.expiresAt,
      items: r.items.map((i) => ({ id: i.id, title: i.title, description: i.description, required: i.required })),
      readiness: {
        percent: rd.percent,
        items: rd.items.map((x) => ({ itemId: x.itemId, status: x.status, note: x.note, analysis: latestDocFor(r, x.itemId)?.analysis })),
      },
    });
  }));

  /**
   * Records one document against one checklist item. The file is checked (type and size) and kept in storage when
   * storage is enabled; `stored` says whether the bytes were kept, so nothing claims more than happened.
   */
  router.post('/supply/:token/documents', documentLimiter, wrap(async (req, res) => {
    const r = await openRequest(req.params.token as string);
    if (!r) return res.status(404).json({ error: { code: 'LINK_NOT_AVAILABLE', message: 'This link has expired or was cancelled.' } });
    const itemId = String(req.body?.itemId ?? '');
    const item = r.items.find((i) => i.id === itemId);
    if (!item) return res.status(400).json({ error: { code: 'INVALID_ITEM', message: 'That checklist item is not part of this request' } });
    const mimeType = String(req.body?.mimeType ?? '').toLowerCase();
    const problem = uploadProblem(mimeType, req.body?.imageBase64);
    if (problem) return res.status(problem.status).json({ error: { code: problem.code, message: problem.message } });
    const fileName = clean(req.body?.fileName, 200) ?? 'document';
    const expiresOn = req.body?.expiresOn ? String(req.body.expiresOn) : undefined;
    if (expiresOn !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(expiresOn)) {
      return res.status(400).json({ error: { code: 'INVALID_DATE', message: 'The expiry date must be YYYY-MM-DD' } });
    }
    const documentId = randomUUID();
    const imageBase64 = typeof req.body?.imageBase64 === 'string' && req.body.imageBase64 ? req.body.imageBase64 : undefined;
    const storagePath = imageBase64 ? await saveSupplierFile(r.id, documentId, imageBase64, mimeType) : null;
    // Best-effort, same standard as everything else here: a failed or unconfigured check
    // returns null rather than a guess, and never blocks the upload itself from succeeding.
    const analysis = imageBase64
      ? await analyzeTradeDocument({ documentId, itemTitle: item.title, itemNote: item.description || undefined, imageBase64, mimeType })
      : null;
    const analysisProblem = analysisProblemFrom(analysis);
    const doc: ReceivedDocument & { storagePath?: string; analysis?: AuditResult } = {
      id: documentId, itemId, fileName, mimeType, ...(expiresOn ? { expiresOn } : {}), uploadedAt: isoNow(),
      ...(storagePath ? { storagePath } : {}),
      ...(analysisProblem ? { analysisProblem } : {}),
      ...(analysis ? { analysis } : {}),
    };
    // Atomic append — never a read-modify-write of the whole request, so a second upload
    // landing while this one was still being analyzed can't silently overwrite it.
    await repo.appendDocument(r.id, doc);
    r.documents.push(doc); // local copy only, so this response's own readiness reflects it
    const rd = readiness(r.items, r.documents);
    res.status(201).json({
      document: { id: doc.id, itemId, fileName, mimeType, expiresOn, uploadedAt: doc.uploadedAt },
      stored: !!storagePath,
      analysis,
      readiness: { percent: rd.percent, complete: rd.complete },
    });
  }));

  return router;
}
