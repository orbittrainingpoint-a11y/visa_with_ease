/**
 * Business document requests, end to end in a browser:
 * a company creates a checklist and sends a link; the supplier uploads a file with no account; the company's
 * page shows the readiness.
 */
import { expect, test, type APIRequestContext } from '@playwright/test';

const API = process.env.VITE_API_BASE_URL ?? 'http://localhost:3001';

async function company(request: APIRequestContext) {
  const email = `b2b.${Date.now()}.${Math.floor(Math.random() * 1e6)}@company.example.com`;
  const r = await request.post(`${API}/auth/register`, { data: { name: 'Buyer Co', email, password: 'Company#2026x', dateOfBirth: '1985-03-20' } });
  expect(r.status()).toBe(201);
  return (await r.json()).token as string;
}

test('a company sends a checklist link; the supplier uploads with no account; readiness updates', async ({ page, request }) => {
  const token = await company(request);
  const auth = { Authorization: `Bearer ${token}` };
  await request.post(`${API}/b2b/organisation`, { headers: auth, data: { name: 'Gulf Supplies LLC' } });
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

  // The company sees the same readiness on its own page.
  await page.goto('/b2b');
  await page.evaluate((t) => localStorage.setItem('visaiq.session', JSON.stringify({ token: t })), token);
  await page.goto('/b2b');
  await expect(page.getByRole('heading', { name: 'Gulf Supplies LLC' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Acme Trading/ })).toContainText('50%');
  await page.getByRole('button', { name: /Acme Trading/ }).click();
  await expect(page.getByRole('region', { name: 'Readiness' })).toContainText('50% complete');
  await expect(page.getByRole('region', { name: 'Readiness' })).toContainText('Visa With Ease does not approve or certify suppliers');
});

test('a bad link shows a clear message and no upload is possible', async ({ page }) => {
  await page.goto('/supply/not-a-real-link');
  await expect(page.getByRole('heading', { name: 'This link is not available' })).toBeVisible();
  await expect(page.locator('input[type="file"]')).toHaveCount(0);
});
