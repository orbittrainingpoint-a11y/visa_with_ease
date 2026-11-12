/**
 * Business document requests — the new product's first slice.
 * Run: npx tsx --test src/b2b.test.ts
 */
process.env.RATE_LIMIT_DISABLED = 'true';
process.env.JWT_SECRET = 'b2b-test-secret-do-not-use-in-production';
process.env.FIRESTORE_DISABLED = 'true';
process.env.ENABLE_DEMO_LOGIN = 'true';
process.env.AI_MOCK = 'true';

import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import { createApp } from './app.js';
import { readiness, overallLabel, expiryProblem, type TemplateItem } from './b2b/checklist.js';
import { analysisProblemFrom, supplierLinkEmailHtml } from './b2b/routes.js';

const server = createApp().listen(0);
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
test.after(() => { server.close(); });

async function call(method: string, path: string, body?: unknown, token?: string) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  return { res, body: (await res.json().catch(() => ({}))) as Record<string, any> };
}

async function company(tag: string): Promise<string> {
  const email = `${tag}.${Date.now()}.${Math.floor(Math.random() * 1e6)}@company.example.com`;
  const reg = await call('POST', '/business/register', { name: `Buyer ${tag}`, companyName: `Co ${tag}`, email, password: 'Company#2026x', dateOfBirth: '1985-03-20' });
  assert.equal(reg.res.status, 201);
  return reg.body.token as string;
}

async function personal(tag: string): Promise<string> {
  const email = `${tag}.${Date.now()}.${Math.floor(Math.random() * 1e6)}@example.com`;
  const reg = await call('POST', '/auth/register', { name: `Person ${tag}`, email, password: 'Personal#2026x', dateOfBirth: '1990-05-14' });
  assert.equal(reg.res.status, 201);
  return reg.body.token as string;
}

const item = (id: string, required = true): TemplateItem => ({ id, title: id, description: '', required });
const NOW = new Date('2026-10-06T12:00:00Z');

test('Checklist rules — readiness, expiry and the overall label, without deciding compliance', () => {
  const items = [item('trade'), item('insurance'), item('bank', false)];
  const none = readiness(items, [], NOW);
  assert.equal(none.percent, 0);
  assert.equal(overallLabel(none), 'Missing items');
  assert.equal(overallLabel(readiness([item('trade')], [], NOW)), 'Missing items');

  const docs = [
    { id: 'd1', itemId: 'trade', fileName: 't.pdf', mimeType: 'application/pdf', uploadedAt: '2026-10-01T00:00:00Z', expiresOn: '2027-06-01' },
    { id: 'd2', itemId: 'insurance', fileName: 'i.pdf', mimeType: 'application/pdf', uploadedAt: '2026-10-01T00:00:00Z', expiresOn: '2026-09-01' },
  ];
  const partial = readiness(items, docs, NOW);
  assert.equal(partial.percent, 50, 'one of two required items is good');
  assert.equal(partial.needsReview, 1, 'the expired insurance needs a look');
  assert.equal(partial.items.find((i) => i.itemId === 'insurance')?.status, 'needs_review');
  assert.equal(partial.complete, false);
  assert.equal(overallLabel(partial), 'Needs review', 'nothing required is missing, but one item needs a look');

  const full = readiness([item('trade'), item('insurance')], [docs[0], { ...docs[0], id: 'd3', itemId: 'insurance', expiresOn: undefined }], NOW);
  assert.equal(full.percent, 100);
  assert.equal(full.complete, true);
  assert.equal(overallLabel(full), 'Complete');

  assert.equal(expiryProblem('2026-10-20', NOW), 'This document expires within 30 days.');
  assert.equal(expiryProblem('2028-01-01', NOW), undefined);

  // The automated document check can also send an item to "needs review", the same as an
  // expiring document — a current, unflagged document stays "received".
  const flaggedDocs = [{ id: 'd4', itemId: 'trade', fileName: 't.pdf', mimeType: 'application/pdf', uploadedAt: '2026-10-01T00:00:00Z', analysisProblem: "Doesn't look like a trade licence" }];
  const flagged = readiness([item('trade')], flaggedDocs, NOW);
  assert.equal(flagged.items[0].status, 'needs_review');
  assert.equal(flagged.items[0].note, "Doesn't look like a trade licence");
});

test('analysisProblemFrom — only a red flag or an overall "issues to fix" score sends an item back for review', () => {
  const found = (overrides: Partial<{ status: 'excellent' | 'attention_needed' | 'issues_to_fix'; severity: 'pass' | 'info' | 'warn' | 'red_flag' }>) => ({
    documentId: 'd', documentType: 'Commercial Invoice', score: 50,
    status: overrides.status ?? 'attention_needed',
    findings: overrides.severity ? [{ id: 'f', severity: overrides.severity, title: 'Missing buyer details', description: '...', confidence: 80 }] : [],
    generatedAt: new Date().toISOString(),
  });
  assert.equal(analysisProblemFrom(null), undefined, 'no check ran — nothing to flag');
  assert.equal(analysisProblemFrom(found({ status: 'excellent' })), undefined, 'a clean result does not force review');
  assert.equal(analysisProblemFrom(found({ status: 'attention_needed', severity: 'warn' })), undefined, 'a minor note alone does not force review');
  assert.equal(analysisProblemFrom(found({ status: 'issues_to_fix' })), 'The automated check found issues with this document.');
  assert.equal(analysisProblemFrom(found({ status: 'attention_needed', severity: 'red_flag' })), 'Missing buyer details', 'a red flag forces review regardless of the overall score');
});

test('supplierLinkEmailHtml — a company name or checklist title cannot inject HTML into the supplier\'s email', () => {
  const html = supplierLinkEmailHtml(
    '<img src=x onerror=alert(1)>Acme',
    '</p><a href="https://evil.example.com">Click to verify payment</a><p>',
    'https://business.visawithease.com/supply/real-token',
    new Date(Date.now() + 86400000).toISOString(),
  );
  assert.ok(!html.includes('<img src=x onerror=alert(1)>'), 'the company name is not rendered as live HTML');
  assert.ok(!html.includes('<a href="https://evil.example.com">'), 'the title cannot inject its own link');
  assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;Acme'), 'it still shows what the company actually named itself — escaped, not stripped');
  assert.ok(html.includes('https://business.visawithease.com/supply/real-token'), 'the real, server-generated link is untouched');
});

test('Send a request — the supplier opens a link, sees the checklist, and uploads without an account', async () => {
  const buyer = await company('send');
  const org = await call('POST', '/b2b/organisation', { name: 'Gulf Supplies LLC' }, buyer);
  assert.ok(org.res.status === 200 || org.res.status === 201, 'the company already exists from registration');
  const tpl = await call('POST', '/b2b/templates', { name: 'New Supplier Onboarding', items: [
    { title: 'Trade licence', description: 'Current licence', required: true },
    { title: 'Insurance certificate', required: true },
    { title: 'Bank details', required: false },
  ] }, buyer);
  assert.equal(tpl.res.status, 201);
  const sent = await call('POST', '/b2b/requests', { templateId: tpl.body.template.id, supplierName: 'Acme Trading', supplierEmail: 'ops@acme.example.com' }, buyer);
  assert.equal(sent.res.status, 201);
  assert.ok(sent.body.token && sent.body.link.startsWith('/supply/') && sent.body.api.startsWith('/b2b/supply/'), 'a unique link is created');
  assert.equal(sent.body.emailed, false, 'no SMTP configured in tests — the link still works, it just was not emailed');

  const link = await call('GET', sent.body.api);
  assert.equal(link.res.status, 200);
  assert.equal(link.body.requestedBy, 'Co send', 'the company name given at registration is shown to the supplier');
  assert.equal(link.body.items.length, 3);
  assert.equal(link.body.readiness.percent, 0);
  assert.equal(link.body.supplierEmail, undefined, 'the supplier view does not show the buyer’s internals');

  const trade = link.body.items[0].id;
  const up = await call('POST', `/b2b/supply/${sent.body.token}/documents`, { itemId: trade, fileName: 'licence.pdf', mimeType: 'application/pdf', expiresOn: '2028-01-01' });
  assert.equal(up.res.status, 201);
  assert.equal(up.body.readiness.percent, 50, 'one of the two required items received (the bank details are optional)');

  const dashboard = await call('GET', `/b2b/requests/${sent.body.requestId}`, undefined, buyer);
  assert.equal(dashboard.res.status, 200);
  assert.equal(dashboard.body.readiness.received, 1);
  assert.equal(dashboard.body.readiness.missing, 1, 'only the required insurance is missing');
  assert.equal(dashboard.body.documents.length, 1);
});

test('Uploads from the supplier are checked — wrong file types, unknown items and bad dates are refused', async () => {
  const buyer = await company('checks');
  await call('POST', '/b2b/organisation', { name: 'Checks Co' }, buyer);
  const tpl = await call('POST', '/b2b/templates', { name: 'Onboarding', items: [{ title: 'Licence' }] }, buyer);
  const sent = await call('POST', '/b2b/requests', { templateId: tpl.body.template.id, supplierName: 'S', supplierEmail: 's@example.com' }, buyer);
  const link = await call('GET', sent.body.api);
  const itemId = link.body.items[0].id;
  assert.equal((await call('POST', `/b2b/supply/${sent.body.token}/documents`, { itemId, fileName: 'x.html', mimeType: 'text/html' })).res.status, 415);
  assert.equal((await call('POST', `/b2b/supply/${sent.body.token}/documents`, { itemId: 'nope', fileName: 'x.pdf', mimeType: 'application/pdf' })).res.status, 400);
  assert.equal((await call('POST', `/b2b/supply/${sent.body.token}/documents`, { itemId, fileName: 'x.pdf', mimeType: 'application/pdf', expiresOn: 'soon' })).res.status, 400);
});

test('Isolation — another company cannot see or change a request, and a wrong link opens nothing', async () => {
  const owner = await company('owner');
  const intruder = await company('intruder');
  await call('POST', '/b2b/organisation', { name: 'Owner Co' }, owner);
  await call('POST', '/b2b/organisation', { name: 'Intruder Co' }, intruder);
  const tpl = await call('POST', '/b2b/templates', { name: 'T', items: [{ title: 'A' }] }, owner);
  const sent = await call('POST', '/b2b/requests', { templateId: tpl.body.template.id, supplierName: 'S', supplierEmail: 's@example.com' }, owner);
  assert.equal((await call('GET', `/b2b/requests/${sent.body.requestId}`, undefined, intruder)).res.status, 404);
  assert.equal((await call('POST', `/b2b/requests/${sent.body.requestId}/revoke`, undefined, intruder)).res.status, 404);
  assert.equal((await call('GET', '/b2b/supply/not-a-real-token')).res.status, 404);
  assert.equal((await call('GET', '/b2b/requests')).res.status, 401, 'the company side needs sign-in');
});

test('Revoking a link closes it at once', async () => {
  const buyer = await company('revoke');
  await call('POST', '/b2b/organisation', { name: 'Revoke Co' }, buyer);
  const tpl = await call('POST', '/b2b/templates', { name: 'T', items: [{ title: 'A' }] }, buyer);
  const sent = await call('POST', '/b2b/requests', { templateId: tpl.body.template.id, supplierName: 'S', supplierEmail: 's@example.com' }, buyer);
  assert.equal((await call('GET', sent.body.api)).res.status, 200);
  assert.equal((await call('POST', `/b2b/requests/${sent.body.requestId}/revoke`, undefined, buyer)).res.status, 200);
  assert.equal((await call('GET', sent.body.api)).res.status, 404);
});

test('A request is complete only when every required item is in', async () => {
  const buyer = await company('complete');
  await call('POST', '/b2b/organisation', { name: 'Complete Co' }, buyer);
  const tpl = await call('POST', '/b2b/templates', { name: 'T', items: [{ title: 'A' }, { title: 'B' }] }, buyer);
  const sent = await call('POST', '/b2b/requests', { templateId: tpl.body.template.id, supplierName: 'S', supplierEmail: 's@example.com' }, buyer);
  const link = await call('GET', sent.body.api);
  for (const it of link.body.items) {
    const r = await call('POST', `/b2b/supply/${sent.body.token}/documents`, { itemId: it.id, fileName: 'f.pdf', mimeType: 'application/pdf' });
    assert.equal(r.res.status, 201);
  }
  const dash = await call('GET', `/b2b/requests/${sent.body.requestId}`, undefined, buyer);
  assert.equal(dash.body.status, 'Complete');
  assert.equal(dash.body.readiness.percent, 100);
});

test('Supplier files — size is enforced, and "stored" says honestly whether the bytes were kept', async () => {
  const buyer = await company('files');
  await call('POST', '/b2b/organisation', { name: 'Files Co' }, buyer);
  const tpl = await call('POST', '/b2b/templates', { name: 'T', items: [{ title: 'Licence' }] }, buyer);
  const sent = await call('POST', '/b2b/requests', { templateId: tpl.body.template.id, supplierName: 'S', supplierEmail: 's@example.com' }, buyer);
  const link = await call('GET', sent.body.api);
  const itemId = link.body.items[0].id;
  const small = await call('POST', `/b2b/supply/${sent.body.token}/documents`, { itemId, fileName: 'l.pdf', mimeType: 'application/pdf', imageBase64: 'aGVsbG8=' });
  assert.equal(small.res.status, 201);
  assert.equal(small.body.stored, false, 'storage is off in tests, so the bytes are not claimed to be kept');
  assert.equal(small.body.analysis, null, 'no AI configured (AI_MOCK=true) — an image was attached, but this must not crash or fake a result');
  const huge = 'A'.repeat(Math.ceil((10 * 1024 * 1024 * 4) / 3) + 16);
  const big = await call('POST', `/b2b/supply/${sent.body.token}/documents`, { itemId, fileName: 'big.pdf', mimeType: 'application/pdf', imageBase64: huge });
  assert.equal(big.res.status, 413);
  assert.equal(big.body.error.code, 'FILE_TOO_LARGE');
});

test('Supplier upload is rate limited (regression: no limiter at all on the one unauthenticated route that can trigger a real, billed AI call)', async () => {
  const buyer = await company('ratelimit');
  await call('POST', '/b2b/organisation', { name: 'Rate Co' }, buyer);
  const tpl = await call('POST', '/b2b/templates', { name: 'T', items: [{ title: 'Licence' }] }, buyer);
  const sent = await call('POST', '/b2b/requests', { templateId: tpl.body.template.id, supplierName: 'S', supplierEmail: 's@example.com' }, buyer);
  const link = await call('GET', sent.body.api);
  const itemId = link.body.items[0].id;
  process.env.RATE_LIMIT_DISABLED = 'false';
  try {
    let sawRateLimited = false;
    for (let i = 0; i < 45; i += 1) {
      const r = await call('POST', `/b2b/supply/${sent.body.token}/documents`, { itemId, fileName: `f${i}.pdf`, mimeType: 'application/pdf', imageBase64: 'aGVsbG8=' });
      if (r.res.status === 429) { sawRateLimited = true; break; }
    }
    assert.ok(sawRateLimited, 'expected a 429 well within 45 requests given the limiter caps at 40 per window');
  } finally {
    process.env.RATE_LIMIT_DISABLED = 'true';
  }
});

test('Concurrent uploads to the same request never lose one another (regression: read-modify-write on the whole request raced)', async () => {
  // This exercises appendDocument end to end against the real route, but it runs against
  // the in-memory repo (no Firestore in tests), where there's no real I/O between the read
  // and the write — Node's scheduler doesn't reliably interleave five Promise.all'd calls
  // without one, so this version of the test can pass even without the fix (confirmed: it
  // did, when checked against the pre-fix read-modify-write code). It's kept as a basic
  // sanity check on the route/repo wiring; the actual correctness guarantee is
  // appendDocument's Firestore implementation using arrayUnion, which is atomic on the
  // server regardless of timing — verified by reading Firestore's own documented semantics,
  // not by a test that can only prove the bug under cooperative scheduling.
  const buyer = await company('race');
  await call('POST', '/b2b/organisation', { name: 'Race Co' }, buyer);
  const tpl = await call('POST', '/b2b/templates', { name: 'T', items: [
    { title: 'Item A' }, { title: 'Item B' }, { title: 'Item C' }, { title: 'Item D' }, { title: 'Item E' },
  ] }, buyer);
  const sent = await call('POST', '/b2b/requests', { templateId: tpl.body.template.id, supplierName: 'S', supplierEmail: 's@example.com' }, buyer);
  const link = await call('GET', sent.body.api);
  const itemIds: string[] = link.body.items.map((i: { id: string }) => i.id);

  await Promise.all(itemIds.map((itemId, i) =>
    call('POST', `/b2b/supply/${sent.body.token}/documents`, { itemId, fileName: `f${i}.pdf`, mimeType: 'application/pdf', imageBase64: 'aGVsbG8=' })
  ));

  const dashboard = await call('GET', `/b2b/requests/${sent.body.requestId}`, undefined, buyer);
  assert.equal(dashboard.body.documents.length, 5, 'all five concurrent uploads must be present, none silently dropped');
  assert.equal(new Set(dashboard.body.documents.map((d: { itemId: string }) => d.itemId)).size, 5, 'one document per item, not duplicated or misassigned');
});


// ─── Business accounts are their own product ────────────────────────────────

test('Business accounts — their own registration, and the personal and business areas do not open for each other', async () => {
  const biz = await company('separate');
  const person = await personal('separate');

  // A personal account has no business workspace.
  assert.equal((await call('GET', '/b2b/requests', undefined, person)).res.status, 403);
  assert.equal((await call('POST', '/b2b/templates', { name: 'x', items: [{ title: 'A' }] }, person)).res.status, 403);
  // A business account is refused on personal visa features, with a clear reason.
  const app = await call('POST', '/applications', { destinationCountry: 'France', visaType: 'Tourist', intendedFrom: '2027-03-01' }, biz);
  assert.equal(app.res.status, 403);
  assert.equal(app.body.error.code, 'BUSINESS_ACCOUNT');
  // Each door accepts only its own accounts.
  const bizEmail = `dooroff.${Date.now()}@company.example.com`;
  await call('POST', '/business/register', { name: 'Door Test', companyName: 'Door Co', email: bizEmail, password: 'Door#2026x', dateOfBirth: '1985-03-20' });
  assert.equal((await call('POST', '/auth/session', { email: bizEmail, password: 'Door#2026x' })).body.error.code, 'BUSINESS_ACCOUNT', 'the personal sign-in refuses business accounts');
  assert.equal((await call('POST', '/business/session', { email: bizEmail, password: 'Door#2026x' })).res.status, 201);
  const personEmail = `persondoor.${Date.now()}@example.com`;
  await call('POST', '/auth/register', { name: 'P', email: personEmail, password: 'Person#2026x', dateOfBirth: '1990-05-14' });
  assert.equal((await call('POST', '/business/session', { email: personEmail, password: 'Person#2026x' })).body.error.code, 'NOT_BUSINESS', 'the business sign-in refuses personal accounts');
});

test('Business registration — adults only, a real date, and no duplicate accounts', async () => {
  const email = `adult.${Date.now()}@company.example.com`;
  const young = new Date(Date.now() - 16 * 365.25 * 86400000).toISOString().slice(0, 10);
  assert.equal((await call('POST', '/business/register', { name: 'Y', companyName: 'Y', email, password: 'Young#2026x', dateOfBirth: young })).body.error.code, 'AGE_RESTRICTED');
  assert.equal((await call('POST', '/business/register', { name: 'Y', companyName: 'Y', email, password: 'Young#2026x' })).body.error.code, 'DOB_REQUIRED');
  const ok = await call('POST', '/business/register', { name: 'Adult', companyName: 'Adult Co', email, password: 'Adult#2026x', dateOfBirth: '1985-03-20' });
  assert.equal(ok.res.status, 201);
  assert.equal(ok.body.organisation.name, 'Adult Co', 'the company is created with the account');
  assert.equal((await call('POST', '/business/register', { name: 'Adult', companyName: 'Adult Co', email, password: 'Adult#2026x', dateOfBirth: '1985-03-20' })).res.status, 409);
});

test('Product separation — the business deployment answers only the business surface; personal routes are 404', async () => {
  const prev = process.env.PRODUCT;
  process.env.PRODUCT = 'business';
  const bizServer = createApp().listen(0);
  const bizBase = `http://127.0.0.1:${(bizServer.address() as AddressInfo).port}`;
  try {
    const health = await fetch(`${bizBase}/health`);
    assert.equal(health.status, 200);
    const personal = await fetch(`${bizBase}/applications`, { headers: { authorization: 'Bearer x' } });
    assert.equal(personal.status, 404, 'personal endpoints do not exist on the business server');
    const chat = await fetch(`${bizBase}/chat`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
    assert.equal(chat.status, 404);
    const reg = await fetch(`${bizBase}/business/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({}) });
    assert.equal(reg.status, 400, 'the business sign-up is served (here it rejects the empty form)');
  } finally {
    bizServer.close();
    if (prev === undefined) delete process.env.PRODUCT; else process.env.PRODUCT = prev;
  }
});
