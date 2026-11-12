// Persistence for business document requests.
//
// Firestore when it is configured (production), in memory otherwise (tests and local runs). The same interface
// either way, so the routes never know which one they are using.

import { getStorage } from 'firebase-admin/storage';
import { FieldValue } from 'firebase-admin/firestore';
import { getDb } from '../services/firestore.js';
import type { TemplateItem, ReceivedDocument } from './checklist.js';

export interface Organisation { id: string; name: string; ownerUid: string; createdAt: string }
export interface Template { id: string; orgId: string; name: string; items: TemplateItem[]; createdAt: string }
export interface BusinessRequest {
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

export interface B2BRepo {
  orgByOwner(uid: string): Promise<Organisation | null>;
  saveOrg(org: Organisation): Promise<void>;
  orgById(id: string): Promise<Organisation | null>;
  saveTemplate(t: Template): Promise<void>;
  templateById(id: string): Promise<Template | null>;
  templatesForOrg(orgId: string): Promise<Template[]>;
  saveRequest(r: BusinessRequest): Promise<void>;
  /**
   * Atomically adds one document to a request's documents array. Not the same as
   * `saveRequest(r)` after `r.documents.push(doc)`: that reads the whole request, mutates
   * the copy, and writes it back — if a second upload for the same request completes in
   * between (very possible: there's often an AI analysis call, which can take several
   * seconds, between the read and the write), whichever save lands last silently discards
   * the other upload's document. This method never reads-then-writes the whole object, so
   * two concurrent uploads can never race each other.
   */
  appendDocument(requestId: string, doc: ReceivedDocument): Promise<void>;
  requestById(id: string): Promise<BusinessRequest | null>;
  requestByTokenHash(hash: string): Promise<BusinessRequest | null>;
  requestsForOrg(orgId: string): Promise<BusinessRequest[]>;
  /** Which storage backend is in use, for the health check. */
  kind(): 'firestore' | 'memory';
}

export function createMemoryRepo(): B2BRepo {
  const orgs = new Map<string, Organisation>();
  const templates = new Map<string, Template>();
  const requests = new Map<string, BusinessRequest>();
  return {
    kind: () => 'memory',
    async orgByOwner(uid) { return [...orgs.values()].find((o) => o.ownerUid === uid) ?? null; },
    async saveOrg(org) { orgs.set(org.id, org); },
    async orgById(id) { return orgs.get(id) ?? null; },
    async saveTemplate(t) { templates.set(t.id, t); },
    async templateById(id) { return templates.get(id) ?? null; },
    async templatesForOrg(orgId) { return [...templates.values()].filter((t) => t.orgId === orgId); },
    async saveRequest(r) { requests.set(r.id, structuredClone(r)); },
    // Mutates the Map's own stored object directly and synchronously — no `await` between
    // reading it and changing it, so nothing else can interleave (Node is single-threaded;
    // the race this guards against is strictly an async-gap problem). Never exposes this
    // live reference to a caller — every read method below still returns a clone.
    async appendDocument(requestId, doc) {
      const r = requests.get(requestId);
      if (!r) throw new Error('Request not found');
      r.documents.push(structuredClone(doc));
    },
    async requestById(id) { const r = requests.get(id); return r ? structuredClone(r) : null; },
    async requestByTokenHash(hash) { const r = [...requests.values()].find((x) => x.tokenHash === hash); return r ? structuredClone(r) : null; },
    async requestsForOrg(orgId) { return [...requests.values()].filter((r) => r.orgId === orgId).map((r) => structuredClone(r)); },
  };
}

export function createFirestoreRepo(): B2BRepo {
  const db = getDb();
  if (!db) throw new Error('Firestore is not configured');
  const col = {
    orgs: db.collection('b2bOrganisations'),
    templates: db.collection('b2bTemplates'),
    requests: db.collection('b2bRequests'),
  };
  return {
    kind: () => 'firestore',
    async orgByOwner(uid) {
      const snap = await col.orgs.where('ownerUid', '==', uid).limit(1).get();
      return snap.empty ? null : (snap.docs[0].data() as Organisation);
    },
    async saveOrg(org) { await col.orgs.doc(org.id).set(org); },
    async orgById(id) { const d = await col.orgs.doc(id).get(); return d.exists ? (d.data() as Organisation) : null; },
    async saveTemplate(t) { await col.templates.doc(t.id).set(t); },
    async templateById(id) { const d = await col.templates.doc(id).get(); return d.exists ? (d.data() as Template) : null; },
    async templatesForOrg(orgId) { const snap = await col.templates.where('orgId', '==', orgId).get(); return snap.docs.map((d) => d.data() as Template); },
    async saveRequest(r) { await col.requests.doc(r.id).set(r); },
    // Firestore's own atomic array union — the server applies this directly to whatever the
    // document currently holds, so two concurrent calls for the same request both land
    // (arrayUnion still works correctly even though we never add the literal-same object
    // twice: each uploaded document gets its own randomUUID id, so there's nothing to dedupe).
    async appendDocument(requestId, doc) { await col.requests.doc(requestId).update({ documents: FieldValue.arrayUnion(doc) }); },
    async requestById(id) { const d = await col.requests.doc(id).get(); return d.exists ? (d.data() as BusinessRequest) : null; },
    async requestByTokenHash(hash) { const snap = await col.requests.where('tokenHash', '==', hash).limit(1).get(); return snap.empty ? null : (snap.docs[0].data() as BusinessRequest); },
    async requestsForOrg(orgId) { const snap = await col.requests.where('orgId', '==', orgId).get(); return snap.docs.map((d) => d.data() as BusinessRequest); },
  };
}

/** Firestore when it is configured, memory otherwise. */
export function createB2BRepo(): B2BRepo {
  return getDb() ? createFirestoreRepo() : createMemoryRepo();
}

/**
 * Keeps the supplier's file bytes in Firebase Storage when it is enabled. Returns the storage path, or null when
 * storage isn't available — callers then say honestly that the file was checked but not kept.
 */
export async function saveSupplierFile(requestId: string, documentId: string, base64: string, mimeType: string): Promise<string | null> {
  if (!getDb()) return null;
  try {
    const bucket = getStorage().bucket();
    const ext = (mimeType.split('/')[1] ?? 'bin').split(';')[0].replace(/[^a-z0-9]/gi, '') || 'bin';
    const path = `b2b/${requestId}/${documentId}.${ext}`;
    await bucket.file(path).save(Buffer.from(base64, 'base64'), { metadata: { contentType: mimeType } });
    return path;
  } catch (err) {
    console.warn('[b2b] could not keep the supplier file:', (err as Error).message);
    return null;
  }
}
