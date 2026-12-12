/**
 * Free visa eligibility check (app.visawithease.com): guest submits, files are really kept, the
 * admin can open them, and the check can't be submitted without a stored passport.
 * Run: npx tsx --test src/visa.test.ts
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const uploadDir = mkdtempSync(join(tmpdir(), 'visa-uploads-'));
process.env.VISA_UPLOAD_DIR = uploadDir;
process.env.RATE_LIMIT_DISABLED = 'true';
process.env.JWT_SECRET = 'visa-test-secret-do-not-use-in-production';
process.env.FIRESTORE_DISABLED = 'true';
process.env.ENABLE_DEMO_LOGIN = 'true';
process.env.AI_MOCK = 'true';

import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import { createApp } from './app.js';

const server = createApp().listen(0);
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
test.after(() => { server.close(); rmSync(uploadDir, { recursive: true, force: true }); });

async function call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...headers },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  return { res, body: (await res.json().catch(() => ({}))) as Record<string, any> };
}

async function adminToken(): Promise<string> {
  const r = await call('POST', '/auth/demo', { persona: 'platform_admin' });
  assert.equal(r.res.status, 201);
  return r.body.token as string;
}

// A tiny valid PNG (1×1) — enough to exercise storage without a real photo.
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

async function guestOrder() {
  const catalog = await call('GET', '/visa/catalog?nationality=India&category=tourist');
  const skuCode = catalog.body.skus[0].skuCode as string;
  const created = await call('POST', '/visa/orders', {
    skuCode, email: 'guest@example.com',
    travelerDetails: { name: 'Jane Doe', dateOfBirth: '1990-01-01', passportNumber: 'M1234567', nationality: 'India', phone: '+91 98765 43210' },
  });
  assert.equal(created.res.status, 201);
  return { id: created.body.order.id as string, token: { 'x-order-token': created.body.guestAccessToken as string } };
}

test('A check cannot be submitted without a stored passport', async () => {
  const { id, token } = await guestOrder();
  const r = await call('POST', `/visa/orders/${id}/submit`, {}, token);
  assert.equal(r.res.status, 400);
  assert.equal(r.body.error.code, 'PASSPORT_REQUIRED');
});

test('Uploads are really kept, and the admin can open them; strangers cannot', async () => {
  const { id, token } = await guestOrder();
  const up = await call('POST', `/visa/orders/${id}/documents`, { kind: 'passport', fileName: 'p.png', mimeType: 'image/png', imageBase64: PNG }, token);
  assert.equal(up.res.status, 201);
  assert.equal(up.body.stored, true);
  assert.equal(up.body.order.documents.passportUploaded, true);

  const sub = await call('POST', `/visa/orders/${id}/submit`, {}, token);
  assert.equal(sub.res.status, 200);

  const admin = await adminToken();
  const file = await fetch(`${base}/admin/visa-orders/${id}/documents/passport`, { headers: { authorization: `Bearer ${admin}` } });
  assert.equal(file.status, 200);
  assert.equal(file.headers.get('content-type'), 'image/png');
  assert.deepEqual(Buffer.from(await file.arrayBuffer()), Buffer.from(PNG, 'base64'), 'admin gets back exactly the bytes uploaded');

  const missing = await fetch(`${base}/admin/visa-orders/${id}/documents/photo`, { headers: { authorization: `Bearer ${admin}` } });
  assert.equal(missing.status, 404, 'no photo was uploaded');

  const anon = await fetch(`${base}/admin/visa-orders/${id}/documents/passport`);
  assert.equal(anon.status, 401, 'not signed in');
  const consumer = (await call('POST', '/auth/demo', { persona: 'consumer' })).body.token as string;
  const notAdmin = await fetch(`${base}/admin/visa-orders/${id}/documents/passport`, { headers: { authorization: `Bearer ${consumer}` } });
  assert.equal(notAdmin.status, 403, 'signed in but not an admin');
});

test('Catalog — card view is slim, single-SKU lookup works, responses are gzipped', async () => {
  const full = await call('GET', '/visa/catalog?category=tourist');
  const card = await call('GET', '/visa/catalog?view=card&category=tourist');
  assert.equal(card.body.skus.length, full.body.skus.length, 'same SKUs either way');
  assert.equal(card.body.skus[0].documents, undefined, 'card view leaves out the heavy fields');
  assert.ok(JSON.stringify(card.body).length * 5 < JSON.stringify(full.body).length, 'card view is a fraction of the size');
  assert.match(card.body.skus[0].imageUrl, /^\/visa-img\/[a-z]{2}-card\.jpg$/, 'images are self-hosted');

  const code = full.body.skus[0].skuCode as string;
  const one = await call('GET', `/visa/catalog/sku/${code}`);
  assert.equal(one.res.status, 200);
  assert.equal(one.body.sku.skuCode, code);
  assert.ok(Array.isArray(one.body.sku.documents));
  assert.equal((await call('GET', '/visa/catalog/sku/NOPE')).res.status, 404);

  const gz = await fetch(`${base}/visa/catalog?category=tourist`, { headers: { 'accept-encoding': 'gzip' } });
  assert.equal(gz.headers.get('content-encoding'), 'gzip');
});

test('Traveler details — missing fields are named, not silently dropped', async () => {
  const catalog = await call('GET', '/visa/catalog?view=card&nationality=India&category=tourist');
  const r = await call('POST', '/visa/orders', {
    skuCode: catalog.body.skus[0].skuCode, email: 'guest@example.com',
    travelerDetails: { name: 'Jane Doe', dateOfBirth: '1990-01-01', passportNumber: 'M1', nationality: 'India' },
  });
  assert.equal(r.res.status, 400);
  assert.match(r.body.error.message, /phone number/);
  const badPhone = await call('POST', '/visa/orders', {
    skuCode: catalog.body.skus[0].skuCode, email: 'guest@example.com',
    travelerDetails: { name: 'Jane Doe', dateOfBirth: '1990-01-01', passportNumber: 'M1', nationality: 'India', phone: '12' },
  });
  assert.equal(badPhone.res.status, 400);
});

test('Editing before submit updates the same check; after submit everything is locked', async () => {
  const { id, token } = await guestOrder();
  const fixed = await call('PATCH', `/visa/orders/${id}`, { travelerDetails: { name: 'Jane Q Doe', dateOfBirth: '1990-01-01', passportNumber: 'm1234567', nationality: 'India', phone: '+91 98765 43210' } }, token);
  assert.equal(fixed.res.status, 200);
  assert.equal(fixed.body.order.travelerDetails.name, 'Jane Q Doe');
  assert.equal(fixed.body.order.travelerDetails.passportNumber, 'M1234567', 'passport number normalised to upper case');

  await call('POST', `/visa/orders/${id}/documents`, { kind: 'passport', fileName: 'p.png', mimeType: 'image/png', imageBase64: PNG }, token);
  assert.equal((await call('POST', `/visa/orders/${id}/submit`, {}, token)).res.status, 200);

  const admin = await adminToken();
  const auth = { authorization: `Bearer ${admin}` };
  assert.equal((await call('POST', `/admin/visa-orders/${id}/review`, { eligibilityStatus: 'eligible', notes: 'Looks good' }, auth)).res.status, 200);

  const resubmit = await call('POST', `/visa/orders/${id}/submit`, {}, token);
  assert.equal(resubmit.res.status, 409, 'resubmitting must not reset a decided result');
  const status = await call('GET', `/visa/orders/${id}`, undefined, token);
  assert.equal(status.body.order.status, 'eligible');
  assert.equal((await call('POST', `/visa/orders/${id}/documents`, { kind: 'photo', fileName: 'p.png', mimeType: 'image/png', imageBase64: PNG }, token)).res.status, 409);
  assert.equal((await call('PATCH', `/visa/orders/${id}`, { travelerDetails: { name: 'X', dateOfBirth: '1990-01-01', passportNumber: 'M1', nationality: 'India', phone: '+91 98765 43210' } }, token)).res.status, 409);

  // A decision can be corrected by the admin.
  const changed = await call('POST', `/admin/visa-orders/${id}/review`, { eligibilityStatus: 'not_eligible' }, auth);
  assert.equal(changed.res.status, 200);
  assert.equal(changed.body.order.status, 'not_eligible');
});

test('The admin cannot review a draft that was never submitted', async () => {
  const { id } = await guestOrder();
  const admin = await adminToken();
  const r = await call('POST', `/admin/visa-orders/${id}/review`, { eligibilityStatus: 'eligible' }, { authorization: `Bearer ${admin}` });
  assert.equal(r.res.status, 409);
});

test('Text typed by a person is escaped before it goes into email HTML', async () => {
  const { escapeHtml } = await import('./services/email.js');
  assert.equal(escapeHtml('<a href="x">hi</a> & \'yo\''), '&lt;a href=&quot;x&quot;&gt;hi&lt;/a&gt; &amp; &#39;yo&#39;');
});
