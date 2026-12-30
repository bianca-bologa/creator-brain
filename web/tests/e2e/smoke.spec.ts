/* Public pages only: no Supabase project is needed (placeholder env, see playwright.config.ts). */
import { expect, test } from '@playwright/test';

const DIACRITICS = /[ăâîșşțţĂÂÎȘŞȚŢ]/;

test('unauthenticated visitors are sent to /login', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/login$/);
  await page.goto('/settings');
  await expect(page).toHaveURL(/\/login\?next=%2Fsettings$/);
});

test('login renders in Romanian by default, without diacritics', async ({ page }) => {
  await page.goto('/login');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ro');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Intra in Creator Brain');
  await expect(page.getByLabel('Adresa de email')).toBeVisible();
  expect(DIACRITICS.test(await page.locator('body').innerText())).toBe(false);
});

test('switching to English re-renders the page', async ({ page }) => {
  await page.goto('/login');
  await page.locator('#lang-login').selectOption('en');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sign in to Creator Brain');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
});

test('an invalid email shows a friendly error', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Adresa de email').fill('nu-e-email');
  await page.getByRole('button', { name: 'Trimite-mi linkul de conectare' }).click();
  await expect(page.locator('#email-err')).toContainText('adresa de email valida');
  await expect(page.getByLabel('Adresa de email')).toHaveAttribute('aria-invalid', 'true');
});

test('security headers and the manifest are served', async ({ request }) => {
  const res = await request.get('/login');
  const csp = res.headers()['content-security-policy'] ?? '';
  expect(csp).toContain("frame-ancestors 'none'");
  expect(csp).toMatch(/script-src 'self' 'nonce-[^']+' 'strict-dynamic'/);
  expect(res.headers()['x-frame-options']).toBe('DENY');
  expect(res.headers()['referrer-policy']).toBe('strict-origin-when-cross-origin');
  const manifest = await request.get('/manifest.webmanifest');
  expect((await manifest.json()).start_url).toBe('/');
});

test('the API refuses anonymous callers with JSON', async ({ request }) => {
  const res = await request.get('/api/v1/projects');
  expect(res.status()).toBe(401);
  expect(await res.json()).toEqual({ error: 'unauthenticated' });
});
