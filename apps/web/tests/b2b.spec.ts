/**
 * Business document requests, end to end in a browser, with business and personal access kept separate.
 */
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

const API = process.env.VITE_API_BASE_URL ?? 'http://localhost:3001';
const BIZ_KEY = 'visaiq.business.session';

async function businessAccount(request: APIRequestContext) {
  const email = `b2b.${Date.now()}.${Math.floor(Math.random() * 1e6)}@company.example.com`;
  const r = await request.post(`${API}/business/register`, { data: { name: 'Buyer Person', companyName: 'Gulf Supplies LLC', email, password: 'Company#2026x', dateOfBirth: '1985-03-20' } });
  expect(r.status()).toBe(201);
  return (await r.json()) as { token: string; user: { email: string } };
}

async function useBusinessSession(page: Page, session: { token: string; user: unknown }) {
  await page.goto('/business/sign-in');
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [BIZ_KEY, JSON.stringify(session)] as const);
}

test('a company sends a checklist link; the supplier uploads with no account; readiness updates', async ({ page, request }) => {
  const session = await businessAccount(request);
  const auth = { Authorization: `Bearer ${session.token}` };
  const tpl = await (await request.post(`${API}/b2b/templates`, { headers: auth, data: { name: 'New Supplier Onboarding', items: [
    { title: 'Trade licence', required: true },
    { title: 'Insurance certificate', required: true },
  ] } })).json();
  const sent = await (await request.post(`${API}/b2b/requests`, { headers: auth, data: { templateId: tpl.template.id, supplierName: 'Acme Trading', supplierEmail: 'ops@acme.example.com' } })).json();

  // The supplier opens the link in a browser with no account.
  await page.goto(sent.link);
  await expect(page.getByRole('heading', { name: 'New Supplier Onboarding' })).toBeVisible();
  await expect(page.getByText('Document request from Gulf Supplies LLC')).toBeVisible();
  await expect(page.getByText('0% of required documents received')).toBeVisible();

  const licence = page.getByRole('region', { name: 'Trade licence' });
  await licence.getByLabel('Upload Trade licence').setInputFiles({ name: 'licence.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 test') });
  await expect(page.getByText('50% of required documents received')).toBeVisible();
  await expect(licence.getByText('Received', { exact: true })).toBeVisible();

  // The company signs in to its own business area and checks status — the requests list
  // and per-request readiness live on their own Status page, not the dashboard.
  await useBusinessSession(page, session);
  await page.goto('/business/status');
  await expect(page.getByRole('button', { name: /Acme Trading/ })).toContainText('50%');
  await page.getByRole('button', { name: /Acme Trading/ }).click();
  await expect(page.getByRole('region', { name: 'Readiness' })).toContainText('50% complete');
  await expect(page.getByRole('region', { name: 'Readiness' })).toContainText('Visa With Ease does not approve or certify suppliers');
});

test('the Import / Export Documents starter fills the checklist form, and the supplier sees the guidance', async ({ page, request }) => {
  const session = await businessAccount(request);
  await useBusinessSession(page, session);
  await page.goto('/business');
  await expect(page.getByRole('heading', { name: 'Gulf Supplies LLC' })).toBeVisible();

  await page.getByRole('button', { name: /Import \/ Export Documents/ }).click();
  await expect(page.getByLabel('Checklist name')).toHaveValue('Import / Export Documents');
  const items = await page.getByLabel(/One document per line/).inputValue();
  expect(items).toContain('Commercial Invoice — States the goods, quantity, price and terms of sale between buyer and seller.');
  expect(items).toContain('(optional)');

  await page.getByRole('button', { name: 'Save checklist' }).click();
  await expect(page.getByText(/Import \/ Export Documents — \d+ items/)).toBeVisible();

  // Send it to a supplier and confirm the per-document guidance reaches their page.
  await page.getByLabel('Supplier name').fill('Acme Trading');
  await page.getByLabel('Supplier email').fill('ops@acme.example.com');
  await page.getByLabel('Checklist', { exact: true }).selectOption({ label: 'Import / Export Documents' });
  await page.getByRole('button', { name: 'Create link' }).click();
  await expect(page.locator('p.form-success')).toBeVisible();
  const sentText = await page.locator('p.form-success').innerText();
  const supplyPath = sentText.match(/\/supply\/\S+/)?.[0];
  expect(supplyPath).toBeTruthy();

  await page.goto(supplyPath!);
  await expect(page.getByRole('heading', { name: 'Import / Export Documents' })).toBeVisible();
  const invoice = page.getByRole('region', { name: 'Commercial Invoice' });
  await expect(invoice.getByText('States the goods, quantity, price and terms of sale between buyer and seller.')).toBeVisible();
  const licence = page.getByRole('region', { name: 'Import or Export Licence' });
  await expect(licence.getByText('(optional)')).toBeVisible();
});

test('the automated document check, when one runs, shows its findings on the supplier page', async ({ page, request }) => {
  const session = await businessAccount(request);
  const auth = { Authorization: `Bearer ${session.token}` };
  const tpl = await (await request.post(`${API}/b2b/templates`, { headers: auth, data: { name: 'Checked Onboarding', items: [
    { title: 'Commercial Invoice', description: 'States the goods, quantity, price and terms of sale.', required: true },
  ] } })).json();
  const sent = await (await request.post(`${API}/b2b/requests`, { headers: auth, data: { templateId: tpl.template.id, supplierName: 'Acme Trading', supplierEmail: 'ops@acme.example.com' } })).json();

  // The real backend runs with AI_MOCK=true in tests (no live Gemini call), so a real
  // upload here always gets analysis: null — that path is tested on the backend
  // (b2b.test.ts). What this test owns is the frontend: given a check DID run and found
  // something, does the page actually render it? The page reads analysis from the GET
  // (it reloads after every upload), so that's the call this fulfills; the POST response
  // itself only needs to be valid enough for the upload to report success.
  const itemId = tpl.template.items[0].id as string;
  const analysis = {
    documentId: 'doc-1',
    documentType: 'Commercial Invoice',
    score: 35,
    status: 'issues_to_fix',
    findings: [
      { id: 'missing-buyer', severity: 'red_flag', title: 'No buyer details visible', description: 'The document does not show a buyer name or address.', confidence: 90 },
      { id: 'date-present', severity: 'pass', title: 'Invoice date is present', description: 'A clear invoice date was found.', confidence: 95 },
    ],
    generatedAt: new Date().toISOString(),
  };
  await page.route('**/b2b/supply/*/documents', (route) => route.fulfill({
    status: 201,
    contentType: 'application/json',
    body: JSON.stringify({ document: { id: 'doc-1', itemId, fileName: 'invoice.pdf', uploadedAt: new Date().toISOString() }, stored: false, analysis, readiness: { percent: 100, complete: true } }),
  }));
  await page.route(`**/b2b/supply/${sent.token}`, (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({
      title: 'Checked Onboarding',
      requestedBy: 'Gulf Supplies LLC',
      expiresAt: sent.expiresAt,
      items: [{ id: itemId, title: 'Commercial Invoice', description: 'States the goods, quantity, price and terms of sale.', required: true }],
      readiness: { percent: 100, items: [{ itemId, status: 'needs_review', note: 'No buyer details visible', analysis }] },
    }),
  }));

  await page.goto(sent.link);
  await page.getByLabel('Upload Commercial Invoice').setInputFiles({ name: 'invoice.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 test') });

  await expect(page.getByText('Automated check')).toBeVisible();
  await expect(page.getByText('35/100')).toBeVisible();
  await expect(page.locator('.finding-row', { hasText: 'No buyer details visible' })).toBeVisible();
  await expect(page.locator('.finding-row', { hasText: 'Invoice date is present' })).toBeVisible();
  await expect(page.getByText(/not a customs or regulatory ruling/)).toBeVisible();
});

test('a bad link shows a clear message and no upload is possible', async ({ page }) => {
  await page.goto('/supply/not-a-real-link');
  await expect(page.getByRole('heading', { name: 'This link is not available' })).toBeVisible();
  await expect(page.locator('input[type="file"]')).toHaveCount(0);
});

test('the business area is separate: a personal login does not open it', async ({ page, request }) => {
  // A personal account signs in to the main app...
  const email = `personal.${Date.now()}@example.com`;
  const reg = await request.post(`${API}/auth/register`, { data: { name: 'Personal Person', email, password: 'Personal#2026x', dateOfBirth: '1990-05-14' } });
  expect(reg.status()).toBe(201);
  const personal = await reg.json();
  await page.goto('/auth');
  await page.evaluate((s) => localStorage.setItem('visaiq.session', s), JSON.stringify({ token: personal.token, user: personal.user, expiresAt: personal.expiresAt, remember: true }));
  // ...and still has no business area: it asks for a business sign-in.
  await page.goto('/business');
  await expect(page.getByRole('heading', { name: 'Business sign in' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Gulf Supplies LLC' })).toHaveCount(0);
});

test('a business account can be created through its own form and lands in the business area', async ({ page }) => {
  await page.goto('/business/register');
  await page.getByLabel('Your name').fill('Form Person');
  await page.getByLabel('Company name').fill('Form Co Ltd');
  await page.getByLabel('Work email').fill(`form.${Date.now()}@company.example.com`);
  await page.getByLabel(/Password/).fill('Form#2026x');
  await page.getByLabel(/Date of birth/).fill('1985-03-20');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL(/\/business$/, { timeout: 15_000 });
  await expect(page.getByRole('heading', { name: 'Form Co Ltd' })).toBeVisible();
});

test('a business sign-in refuses a personal account, and the message says so', async ({ page, request }) => {
  const email = `refuse.${Date.now()}@example.com`;
  await request.post(`${API}/auth/register`, { data: { name: 'Refused', email, password: 'Refused#2026x', dateOfBirth: '1990-05-14' } });
  await page.goto('/business/sign-in');
  await page.getByLabel('Work email').fill(email);
  await page.getByLabel('Password').fill('Refused#2026x');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('alert')).toContainText('This is not a business account');
});
