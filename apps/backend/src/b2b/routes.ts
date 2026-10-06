// Business document requests: a company builds a checklist, sends the supplier a unique link, and sees readiness.
//
// PROTOTYPE: state is kept in memory for this branch (like the mock services). Persisting it to Firestore is the
// next step before any real customer uses it. Files are recorded as metadata only; file storage is not built here.

import { createHash, randomBytes, randomUUID } from 'node:crypto';
import express, { type NextFunction, type Request, type RequestHandler, type Response } from 'express';
import { readiness, overallLabel, type ReceivedDocument, type TemplateItem } from './checklist.js';

const ALLOWED_MIME = ['application/pdf', 'image/jpeg', 'image/png', 'image/heic'];

interface Organisation { id: string; name: string; ownerUid: string; createdAt: string }
interface Template { id: string; orgId: string; name: string; items: TemplateItem[]; createdAt: string }
interface BusinessRequest {
  id: string;
  orgId: string;
  templateId: string;
  title: string;
  supplierName: string;
  supplierEmail: string;
  items: TemplateItem[];
  tokenHash: string;
  expiresAt: string;
  revoked: boolean;
  createdAt: string;
  documents: ReceivedDocument[];
}

export function createB2BStore() {
  return {
    orgs: new Map<string, Organisation>(),
    templates: new Map<string, Template>(),
    requests: new Map<string, BusinessRequest>(),
  };
}
export type B2BStore = ReturnType<typeof createB2BStore>;

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
const isoNow = () => new Date().toISOString();

function orgOf(store: B2BStore, uid: string): Organisation | undefined {
  return [...store.orgs.values()].find((o) => o.ownerUid === uid);
}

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
    items.push({
      id: randomUUID(),
      title,
      description: clean(r?.description, 400) ?? '',
      required: r?.required !== false,
    });
  }
  return items;
}

export function b2bRouter(store: B2BStore, requireAuth: RequestHandler): express.Router {
  const router = express.Router();

  // ── The company side (signed in) ─────────────────────────────────────────────

  router.post('/organisation', requireAuth, (req: Request, res: Response) => {
    const name = clean(req.body?.name, 120);
    if (!name) return res.status(400).json({ error: { code: 'INVALID_BODY', message: 'A company name is required' } });
    const existing = orgOf(store, req.user!.uid);
    if (existing) return res.status(200).json({ organisation: existing });
    const org: Organisation = { id: randomUUID(), name, ownerUid: req.user!.uid, createdAt: isoNow() };
    store.orgs.set(org.id, org);
    res.status(201).json({ organisation: org });
  });

  router.get('/organisation', requireAuth, (req: Request, res: Response) => {
    res.json({ organisation: orgOf(store, req.user!.uid) ?? null });
  });

  router.post('/templates', requireAuth, (req: Request, res: Response) => {
    const org = orgOf(store, req.user!.uid);
    if (!org) return res.status(409).json({ error: { code: 'NO_ORGANISATION', message: 'Create your company first' } });
    const name = clean(req.body?.name, 120);
    const items = validItems(req.body?.items);
    if (!name || !items) return res.status(400).json({ error: { code: 'INVALID_BODY', message: 'A name and 1–50 checklist items are required' } });
    const template: Template = { id: randomUUID(), orgId: org.id, name, items, createdAt: isoNow() };
    store.templates.set(template.id, template);
    res.status(201).json({ template });
  });

  router.get('/templates', requireAuth, (req: Request, res: Response) => {
    const org = orgOf(store, req.user!.uid);
    const list = [...store.templates.values()].filter((t) => org && t.orgId === org.id);
    res.json({ templates: list });
  });

  /** Sends a checklist to a supplier. The link is shown once; only its hash is kept. */
  router.post('/requests', requireAuth, (req: Request, res: Response) => {
    const org = orgOf(store, req.user!.uid);
    if (!org) return res.status(409).json({ error: { code: 'NO_ORGANISATION', message: 'Create your company first' } });
    const template = store.templates.get(String(req.body?.templateId ?? ''));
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
    store.requests.set(request.id, request);
    res.status(201).json({ requestId: request.id, token, link: `/supply/${token}`, api: `/b2b/supply/${token}`, expiresAt: request.expiresAt });
  });

  router.get('/requests', requireAuth, (req: Request, res: Response) => {
    const org = orgOf(store, req.user!.uid);
    const now = new Date();
    const list = [...store.requests.values()]
      .filter((r) => org && r.orgId === org.id)
      .map((r) => {
        const rd = readiness(r.items, r.documents, now);
        return { id: r.id, title: r.title, supplierName: r.supplierName, createdAt: r.createdAt, expiresAt: r.expiresAt, revoked: r.revoked, percent: rd.percent, status: overallLabel(rd) };
      });
    res.json({ requests: list });
  });

  /** The readiness dashboard for one request: which items are in, which need a look, which are missing. */
  router.get('/requests/:id', requireAuth, (req: Request, res: Response) => {
    const org = orgOf(store, req.user!.uid);
    const r = store.requests.get(req.params.id as string);
    if (!r || !org || r.orgId !== org.id) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Request not found' } });
    const rd = readiness(r.items, r.documents);
    res.json({ request: { id: r.id, title: r.title, supplierName: r.supplierName, supplierEmail: r.supplierEmail, expiresAt: r.expiresAt, revoked: r.revoked }, readiness: rd, status: overallLabel(rd), documents: r.documents });
  });

  router.post('/requests/:id/revoke', requireAuth, (req: Request, res: Response) => {
    const org = orgOf(store, req.user!.uid);
    const r = store.requests.get(req.params.id as string);
    if (!r || !org || r.orgId !== org.id) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Request not found' } });
    r.revoked = true;
    res.json({ id: r.id, revoked: true });
  });

  // ── The supplier side (no account: the unique link is the key) ───────────────

  function openRequest(token: string): BusinessRequest | null {
    const hash = hashToken(token);
    const r = [...store.requests.values()].find((x) => x.tokenHash === hash);
    if (!r || r.revoked || Date.parse(r.expiresAt) < Date.now()) return null;
    return r;
  }

  router.get('/supply/:token', (req: Request, res: Response) => {
    const r = openRequest(req.params.token as string);
    if (!r) return res.status(404).json({ error: { code: 'LINK_NOT_AVAILABLE', message: 'This link has expired or was cancelled. Ask the sender for a new one.' } });
    const rd = readiness(r.items, r.documents);
    // What the supplier sees: the checklist and their own progress. Nothing about the company beyond its name.
    res.json({
      title: r.title,
      requestedBy: (store.orgs.get(r.orgId)?.name) ?? 'the requesting company',
      expiresAt: r.expiresAt,
      items: r.items.map((i) => ({ id: i.id, title: i.title, description: i.description, required: i.required })),
      readiness: { percent: rd.percent, items: rd.items.map((x) => ({ itemId: x.itemId, status: x.status, note: x.note })) },
    });
  });

  /** Records one document against one checklist item. Only the document's metadata is kept in this prototype. */
  router.post('/supply/:token/documents', (req: Request, res: Response, next: NextFunction) => {
    try {
      const r = openRequest(req.params.token as string);
      if (!r) return res.status(404).json({ error: { code: 'LINK_NOT_AVAILABLE', message: 'This link has expired or was cancelled.' } });
      const itemId = String(req.body?.itemId ?? '');
      if (!r.items.some((i) => i.id === itemId)) return res.status(400).json({ error: { code: 'INVALID_ITEM', message: 'That checklist item is not part of this request' } });
      const mimeType = String(req.body?.mimeType ?? '').toLowerCase();
      if (!ALLOWED_MIME.includes(mimeType)) return res.status(415).json({ error: { code: 'UNSUPPORTED_FILE_TYPE', message: 'Upload a PDF, JPG, PNG or HEIC file.' } });
      const fileName = clean(req.body?.fileName, 200) ?? 'document';
      const expiresOn = req.body?.expiresOn ? String(req.body.expiresOn) : undefined;
      if (expiresOn !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(expiresOn)) {
        return res.status(400).json({ error: { code: 'INVALID_DATE', message: 'The expiry date must be YYYY-MM-DD' } });
      }
      const doc: ReceivedDocument = { id: randomUUID(), itemId, fileName, mimeType, ...(expiresOn ? { expiresOn } : {}), uploadedAt: isoNow() };
      r.documents.push(doc);
      const rd = readiness(r.items, r.documents);
      res.status(201).json({ document: doc, readiness: { percent: rd.percent, complete: rd.complete } });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
