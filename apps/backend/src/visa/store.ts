// Persistence for the visa-order marketplace: a buyer's order, a vendor profile, and the
// admin-assignment between them.
//
// Firestore when it is configured (production), in memory otherwise (tests and local runs) — same
// shape as the b2b module's store.ts, which this deliberately mirrors.

import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import { getStorage } from 'firebase-admin/storage';
import { getDb } from '../services/firestore.js';

export interface VendorProfile {
  id: string;
  name: string;
  contactEmail: string;
  countries: string[];
  notes?: string;
  active: boolean;
  createdAt: string;
}

export interface VisaTravelerDetails {
  name: string;
  dateOfBirth: string;
  passportNumber: string;
  nationality: string;
  /** With country code — how our team follows up on WhatsApp. Missing on checks made before it was asked. */
  phone?: string;
}

export interface VisaOrderDocuments {
  passportPath?: string;
  photoPath?: string;
  supportingPaths?: string[];
}

export type VisaOrderStatus =
  // Free eligibility-check path (app.visawithease.com today): a guest submits traveler details
  // and documents, we review them, and tell them whether they're eligible to go ahead.
  | 'created' | 'submitted' | 'eligible' | 'not_eligible'
  // Paid-fulfillment path (built, kept, currently unused by the live product): a vendor partner
  // actually processes the visa with immigration once an order is paid.
  | 'paid' | 'assigned' | 'processing' | 'issued' | 'rejected';

export interface VisaOrder {
  id: string;
  /** null until a guest order is claimed by a signed-in account (see /visa/orders/:id/claim). */
  buyerUid: string | null;
  /** Mandatory contact email — the account's own email when signed in, or the address a guest typed. */
  email: string;
  /**
   * Set only on a guest-created order (buyerUid null) and cleared once claimed. The guest's one
   * way to prove "this is my order" for document uploads / status checks before they have an
   * account — sent back as x-order-token, same shape as the /supply/:token pattern elsewhere in
   * this app.
   */
  guestAccessToken?: string;
  skuCode: string;
  destination: string;
  nationality: string;
  category: string;
  categoryLabel: string;
  tierLabel: string;
  price: number;
  currency: string;
  travelerDetails?: VisaTravelerDetails;
  documents: VisaOrderDocuments;
  paymentStatus: 'unpaid' | 'paid';
  paymentRef?: { razorpayOrderId?: string; razorpayPaymentId?: string };
  status: VisaOrderStatus;
  assignedVendorId?: string;
  issuedDocumentPath?: string;
  rejectionReason?: string;
  /** Free-text note an admin leaves when marking an eligibility-check order 'eligible' or
   *  'not_eligible' — shown back to the applicant on their status page and in the result email. */
  eligibilityNotes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface VisaRepo {
  createVendor(input: { name: string; contactEmail: string; countries: string[]; notes?: string }): Promise<VendorProfile>;
  listVendors(): Promise<VendorProfile[]>;
  getVendor(id: string): Promise<VendorProfile | null>;

  createOrder(input: {
    buyerUid: string | null; email: string; skuCode: string; destination: string; nationality: string;
    category: string; categoryLabel: string; tierLabel: string;
    price: number; currency: string;
  }): Promise<VisaOrder>;
  saveOrder(order: VisaOrder): Promise<void>;
  getOrder(id: string): Promise<VisaOrder | null>;
  listOrdersForUser(buyerUid: string): Promise<VisaOrder[]>;
  listAllOrders(): Promise<VisaOrder[]>;
  listOrdersForVendor(vendorId: string): Promise<VisaOrder[]>;
  /** Whether a newly-paid order should auto-assign to a vendor (see pickVendorForOrder below)
   *  instead of waiting for an admin to assign it by hand. On by default; admins can switch it
   *  off from /admin/visa-settings and fall back to fully manual assignment. */
  getAutoAssignEnabled(): Promise<boolean>;
  setAutoAssignEnabled(enabled: boolean): Promise<void>;
  /** Which storage backend is in use, for the health check. */
  kind(): 'firestore' | 'memory';
}

/**
 * Picks the best vendor for a newly-paid order: an active vendor whose `countries` list covers
 * this destination (an empty list means "handles any destination"), preferring whichever
 * eligible vendor currently has the fewest active (assigned/processing, not yet issued/rejected)
 * orders — so repeat auto-assignments spread load instead of always picking the same vendor.
 * Returns null when no vendor qualifies; the order is left unassigned for an admin to pick by
 * hand rather than guessed at.
 */
export function pickVendorForOrder(order: VisaOrder, vendors: VendorProfile[], allOrders: VisaOrder[]): VendorProfile | null {
  const eligible = vendors.filter(
    (v) => v.active && (v.countries.length === 0 || v.countries.some((c) => c.toLowerCase() === order.destination.toLowerCase()))
  );
  if (eligible.length === 0) return null;
  const load = new Map<string, number>();
  for (const o of allOrders) {
    if (o.assignedVendorId && (o.status === 'assigned' || o.status === 'processing')) {
      load.set(o.assignedVendorId, (load.get(o.assignedVendorId) ?? 0) + 1);
    }
  }
  return eligible.reduce((best, v) => ((load.get(v.id) ?? 0) < (load.get(best.id) ?? 0) ? v : best));
}

function nowId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Builds a new order from createOrder's input. Firestore's `.set()` throws on an `undefined`
 * field, so a signed-in buyer's order must have no `guestAccessToken` key at all, not one set to
 * `undefined` — hence the conditional spread rather than always including the field.
 */
function newOrder(input: Parameters<VisaRepo['createOrder']>[0]): VisaOrder {
  const now = new Date().toISOString();
  return {
    id: nowId('order'), documents: {}, paymentStatus: 'unpaid', status: 'created',
    createdAt: now, updatedAt: now, ...input,
    ...(input.buyerUid ? {} : { guestAccessToken: randomUUID() }),
  };
}

export function createMemoryVisaRepo(): VisaRepo {
  const vendors = new Map<string, VendorProfile>();
  const orders = new Map<string, VisaOrder>();
  let autoAssignEnabled = true;
  return {
    kind: () => 'memory',
    async createVendor(input) {
      const vendor: VendorProfile = { id: nowId('vendor'), active: true, createdAt: new Date().toISOString(), ...input };
      vendors.set(vendor.id, vendor);
      return structuredClone(vendor);
    },
    async listVendors() { return [...vendors.values()].map((v) => structuredClone(v)); },
    async getVendor(id) { const v = vendors.get(id); return v ? structuredClone(v) : null; },
    async createOrder(input) {
      const order = newOrder(input);
      orders.set(order.id, order);
      return structuredClone(order);
    },
    async saveOrder(order) { orders.set(order.id, structuredClone(order)); },
    async getOrder(id) { const o = orders.get(id); return o ? structuredClone(o) : null; },
    async listOrdersForUser(buyerUid) { return [...orders.values()].filter((o) => o.buyerUid === buyerUid).map((o) => structuredClone(o)); },
    async listAllOrders() { return [...orders.values()].map((o) => structuredClone(o)); },
    async listOrdersForVendor(vendorId) { return [...orders.values()].filter((o) => o.assignedVendorId === vendorId).map((o) => structuredClone(o)); },
    async getAutoAssignEnabled() { return autoAssignEnabled; },
    async setAutoAssignEnabled(enabled) { autoAssignEnabled = enabled; },
  };
}

export function createFirestoreVisaRepo(): VisaRepo {
  const db = getDb();
  if (!db) throw new Error('Firestore is not configured');
  const col = {
    vendors: db.collection('vendors'),
    orders: db.collection('visaOrders'),
    settings: db.collection('visaSettings'),
  };
  return {
    kind: () => 'firestore',
    async createVendor(input) {
      const vendor: VendorProfile = { id: nowId('vendor'), active: true, createdAt: new Date().toISOString(), ...input };
      await col.vendors.doc(vendor.id).set(vendor);
      return vendor;
    },
    async listVendors() { const snap = await col.vendors.get(); return snap.docs.map((d) => d.data() as VendorProfile); },
    async getVendor(id) { const d = await col.vendors.doc(id).get(); return d.exists ? (d.data() as VendorProfile) : null; },
    async createOrder(input) {
      const order = newOrder(input);
      await col.orders.doc(order.id).set(order);
      return order;
    },
    async saveOrder(order) { await col.orders.doc(order.id).set(order); },
    async getOrder(id) { const d = await col.orders.doc(id).get(); return d.exists ? (d.data() as VisaOrder) : null; },
    async listOrdersForUser(buyerUid) { const snap = await col.orders.where('buyerUid', '==', buyerUid).get(); return snap.docs.map((d) => d.data() as VisaOrder); },
    async listAllOrders() { const snap = await col.orders.get(); return snap.docs.map((d) => d.data() as VisaOrder); },
    async listOrdersForVendor(vendorId) { const snap = await col.orders.where('assignedVendorId', '==', vendorId).get(); return snap.docs.map((d) => d.data() as VisaOrder); },
    async getAutoAssignEnabled() {
      const d = await col.settings.doc('global').get();
      const data = d.data() as { autoAssignEnabled?: boolean } | undefined;
      return data?.autoAssignEnabled ?? true;
    },
    async setAutoAssignEnabled(enabled) { await col.settings.doc('global').set({ autoAssignEnabled: enabled }, { merge: true }); },
  };
}

/** Firestore when it is configured, memory otherwise. */
export function createVisaRepo(): VisaRepo {
  return getDb() ? createFirestoreVisaRepo() : createMemoryVisaRepo();
}

// ── Uploaded files ───────────────────────────────────────────────────────────────────────────
//
// Two backends, chosen per file and recorded in the stored path itself so old paths keep working
// if the setting changes later:
//   - Cloud Storage, when FIREBASE_STORAGE_BUCKET names a real bucket (path `visa/...`).
//   - Local disk otherwise (path `disk:visa/...`), under VISA_UPLOAD_DIR — on the VPS that is a
//     Docker volume (see docker-compose.yml), so files survive rebuilds.
// The Firebase project has no default bucket, and getStorage().bucket() with no name throws —
// which is why, before this, every applicant upload was silently discarded.

const DISK_PREFIX = 'disk:';

function uploadRoot(): string {
  return resolve(process.env.VISA_UPLOAD_DIR ?? 'data/visa-uploads');
}

function storageBucketName(): string | null {
  const name = process.env.FIREBASE_STORAGE_BUCKET?.trim();
  return name && getDb() ? name : null;
}

const EXT_BY_MIME: Record<string, string> = {
  'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/png': 'png',
  'image/heic': 'heic', 'image/heif': 'heif', 'image/webp': 'webp',
};
export const MIME_BY_EXT: Record<string, string> = {
  pdf: 'application/pdf', jpg: 'image/jpeg', png: 'image/png', heic: 'image/heic', heif: 'image/heif', webp: 'image/webp',
};

/** Only ids this module generates itself ever reach a path — but never trust that blindly. */
function safeSegment(s: string): string {
  return s.replace(/[^a-zA-Z0-9_-]/g, '');
}

/**
 * Keeps an order's uploaded file (passport/photo/supporting doc, or the vendor's issued eVisa).
 * Returns the stored path, or null only when writing really failed — callers must treat null as
 * "not kept" and say so, never as success.
 */
export async function saveVisaFile(orderId: string, documentId: string, base64: string, mimeType: string): Promise<string | null> {
  const ext = EXT_BY_MIME[mimeType.toLowerCase()] ?? 'bin';
  const rel = `visa/${safeSegment(orderId)}/${safeSegment(documentId)}.${ext}`;
  const bytes = Buffer.from(base64, 'base64');
  try {
    const bucket = storageBucketName();
    if (bucket) {
      await getStorage().bucket(bucket).file(rel).save(bytes, { metadata: { contentType: mimeType } });
      return rel;
    }
    const full = join(uploadRoot(), rel);
    await mkdir(dirname(full), { recursive: true });
    await writeFile(full, bytes);
    return `${DISK_PREFIX}${rel}`;
  } catch (err) {
    console.error('[visa] could not keep the file:', (err as Error).message);
    return null;
  }
}

/** Reads a stored file back for an authorized viewer (admin review, assigned vendor). */
export async function readVisaFile(storedPath: string): Promise<{ bytes: Buffer; mimeType: string; fileName: string } | null> {
  const isDisk = storedPath.startsWith(DISK_PREFIX);
  const rel = isDisk ? storedPath.slice(DISK_PREFIX.length) : storedPath;
  const fileName = rel.split('/').pop() ?? 'document';
  const mimeType = MIME_BY_EXT[fileName.split('.').pop() ?? ''] ?? 'application/octet-stream';
  try {
    if (isDisk) {
      const root = uploadRoot();
      const full = resolve(root, rel);
      if (!full.startsWith(root + sep)) return null; // never step outside the upload folder
      return { bytes: await readFile(full), mimeType, fileName };
    }
    const bucket = storageBucketName();
    if (!bucket) return null;
    const [bytes] = await getStorage().bucket(bucket).file(rel).download();
    return { bytes, mimeType, fileName };
  } catch (err) {
    console.warn('[visa] could not read the file:', (err as Error).message);
    return null;
  }
}

/** A short-lived direct link, only for Cloud Storage paths — disk files are served through
 *  authenticated API routes instead (see readVisaFile). */
export async function getVisaFileUrl(storagePath: string): Promise<string | null> {
  const bucket = storageBucketName();
  if (!bucket || storagePath.startsWith(DISK_PREFIX)) return null;
  try {
    const [url] = await getStorage().bucket(bucket).file(storagePath).getSignedUrl({ action: 'read', expires: Date.now() + 15 * 60 * 1000 });
    return url;
  } catch (err) {
    console.warn('[visa] failed to sign read URL:', (err as Error).message);
    return null;
  }
}

/** Base URL of the eligibility-check site (app.visawithease.com) for links in emails. Separate
 *  from FRONTEND_URL, which points at www for the rest of the product. */
export function visaFrontendUrl(): string {
  const url = process.env.VISA_FRONTEND_URL || process.env.FRONTEND_URL;
  if (url) return url.replace(/\/+$/, '');
  if (process.env.NODE_ENV === 'production') console.error('[visa] VISA_FRONTEND_URL / FRONTEND_URL is not set — emailed links will point at localhost');
  return 'http://localhost:5174';
}
