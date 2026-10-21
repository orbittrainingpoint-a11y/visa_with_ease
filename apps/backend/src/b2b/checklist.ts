// Readiness for a business document request. Pure functions, so the rules are tested without a server.
//
// The business sets the checklist. This only reports what has been received and whether it looks usable.
// It never says a supplier is compliant or approved: that decision stays with the requesting company.

export interface TemplateItem {
  id: string;
  title: string;
  description: string;
  required: boolean;
}

export interface ReceivedDocument {
  id: string;
  itemId: string;
  fileName: string;
  mimeType: string;
  /** Expiry date the supplier gave for the document, YYYY-MM-DD, if the document has one. */
  expiresOn?: string;
  uploadedAt: string;
  /**
   * Set when the automated document check (if one ran) found something worth a second
   * look — e.g. the file doesn't look like the claimed document, or looks incomplete.
   * Absent when no check ran, or the check found nothing to flag; never a guess.
   */
  analysisProblem?: string;
}

export type ItemStatus = 'missing' | 'received' | 'needs_review';

export interface ItemReadiness {
  itemId: string;
  title: string;
  required: boolean;
  status: ItemStatus;
  /** Why an item needs review, in plain words. */
  note?: string;
}

export interface Readiness {
  percent: number;
  complete: boolean;
  requiredTotal: number;
  received: number;
  needsReview: number;
  missing: number;
  items: ItemReadiness[];
}

/** Expired, or expiring within 30 days, documents need a person to look at them. */
export function expiryProblem(expiresOn: string | undefined, now: Date): string | undefined {
  if (!expiresOn) return undefined;
  const expires = Date.parse(`${expiresOn}T23:59:59Z`);
  if (Number.isNaN(expires)) return 'The expiry date is not valid.';
  if (expires < now.getTime()) return 'This document has expired.';
  if (expires - now.getTime() < 30 * 86400000) return 'This document expires within 30 days.';
  return undefined;
}

export function itemStatus(item: TemplateItem, docs: ReceivedDocument[], now: Date): ItemReadiness {
  const mine = docs.filter((d) => d.itemId === item.id);
  if (mine.length === 0) return { itemId: item.id, title: item.title, required: item.required, status: 'missing' };
  // The newest document for an item is the one that counts.
  const latest = mine.reduce((a, b) => (a.uploadedAt >= b.uploadedAt ? a : b));
  const notes = [expiryProblem(latest.expiresOn, now), latest.analysisProblem].filter((n): n is string => Boolean(n));
  const note = notes.length > 0 ? notes.join(' ') : undefined;
  return {
    itemId: item.id,
    title: item.title,
    required: item.required,
    status: note ? 'needs_review' : 'received',
    ...(note ? { note } : {}),
  };
}

export function readiness(items: TemplateItem[], docs: ReceivedDocument[], now: Date = new Date()): Readiness {
  const rows = items.map((i) => itemStatus(i, docs, now));
  const required = rows.filter((r) => r.required);
  const okRequired = required.filter((r) => r.status === 'received');
  const needsReview = rows.filter((r) => r.status === 'needs_review').length;
  const missing = required.filter((r) => r.status === 'missing').length;
  const percent = required.length === 0 ? 100 : Math.round((okRequired.length / required.length) * 100);
  return {
    percent,
    complete: required.length > 0 && okRequired.length === required.length,
    requiredTotal: required.length,
    received: okRequired.length,
    needsReview,
    missing,
    items: rows,
  };
}

/** The status word shown for a whole request: Complete, Needs review, or Missing items. */
export function overallLabel(r: Readiness): 'Complete' | 'Needs review' | 'Missing items' {
  if (r.complete && r.needsReview === 0) return 'Complete';
  if (r.missing > 0) return 'Missing items';
  return 'Needs review';
}
