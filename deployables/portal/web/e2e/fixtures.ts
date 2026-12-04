import { expect, test as base, type Locator, type Page } from '@playwright/test';

// Any uncaught page exception fails the test: a crashed React tree renders a blank page.
export const test = base.extend<{ pageErrors: void }>({
  pageErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(String(error)));
      await use();
      expect(errors, 'uncaught page exceptions').toEqual([]);
    },
    { auto: true },
  ],
});
export { expect };

// Development identities: the seeded accounts and their permanent UUIDs
export const PEOPLE = {
  alex: '00000000-0000-4000-8000-000000000001', // Administration
  sam: '00000000-0000-4000-8000-000000000002', // Redaktion
  mia: '00000000-0000-4000-8000-000000000003', // Jahrgang
  leon: '00000000-0000-4000-8000-000000000004', // Jahrgang
  pat: '00000000-0000-4000-8000-000000000006', // prepared (commissioned): cannot sign in yet
  dana: '00000000-0000-4000-8000-000000000007', // disabled: signs in to the appeal screen only
} as const;

// Signs in through the development picker of the authentication service and waits for the home screen
export async function signIn(page: Page, who: keyof typeof PEOPLE) {
  await page.goto('/auth/login');
  const account = page.locator(`[data-user-id="${PEOPLE[who]}"]`);
  await expect(account, 'development sign-in is available (seeded development server)').toBeVisible();
  await account.click();
  await page.waitForURL((url) => url.pathname === '/');
  await expect(page.locator('.brand').first()).toBeVisible();
}

// The API as the signed-in browser (the CSRF token comes from /me)
export async function api(page: Page, path: string, method = 'GET', body?: unknown) {
  const me = await (await page.request.get('/api/v1/me')).json();
  return page.request.fetch(`/api/v1${path}`, {
    method,
    headers: { 'X-CSRF-Token': me.csrf_token },
    ...(body === undefined ? {} : { data: body }),
  });
}

// A real image, drawn by the browser, for uploads
export async function pngFile(page: Page, name: string, w = 640, h = 480) {
  const data = await page.evaluate(
    ([w, h]) => {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const g = c.getContext('2d')!;
      g.fillStyle = '#3a7bd5';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#f5d76e';
      g.fillRect(w / 4, h / 4, w / 2, h / 2);
      return c.toDataURL('image/png').split(',')[1];
    },
    [w, h],
  );
  return { name, mimeType: 'image/png', buffer: Buffer.from(data, 'base64') };
}

// Nothing may stick out sideways
export async function expectNoSidewaysScroll(page: Page) {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(over, `horizontal overflow on ${page.url()}`).toBeLessThanOrEqual(1);
}

// Whether something shows up within a few seconds (for journeys that depend on what the data offers)
export const present = (l: Locator) =>
  l
    .waitFor({ state: 'visible', timeout: 6000 })
    .then(() => true)
    .catch(() => false);
