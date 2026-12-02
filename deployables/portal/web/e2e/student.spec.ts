import { api, expect, expectNoSidewaysScroll, pngFile, present, signIn, test } from './fixtures';

test('student submits a quote and finds it under "Von dir"', async ({ page }) => {
  await signIn(page, 'mia');
  await page.goto('/sammeln/quote');
  const text = `E2E Zitat ${Date.now()}`;
  await page.getByLabel('Zitat').fill(text);
  await page.getByLabel('Name oder Quelle').fill('Herr Testmann');
  await page.getByRole('button', { name: 'Einreichen' }).click();
  const row = page.getByRole('link', { name: new RegExp(text) });
  await expect(row).toBeVisible();
  await row.click();
  await expect(page.getByText('Eingereicht').first()).toBeVisible();
  await expectNoSidewaysScroll(page);
});

test('student uploads a photo batch, which needs a Stichwort', async ({ page }) => {
  await signIn(page, 'mia');
  await page.goto('/sammeln/photo');
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles([await pngFile(page, 'a.png'), await pngFile(page, 'b.png', 480, 640)]);
  await expect(page.getByText('2 von 10 ausgewählt')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Hochladen' })).toHaveClass(/off/);
  await page.getByLabel('Eigenes Stichwort').fill('Mottowoche');
  const created = page.waitForResponse(
    (r) => r.url().endsWith('/api/v1/submissions') && r.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Hochladen' }).click();
  const sub = await (await created).json();
  expect(sub.tag).toBe('Mottowoche');
  await expect.poll(async () => (await (await api(page, `/submissions/${sub.id}`)).json()).attachments.length).toBe(2);
});

test('student votes on the top card of the stack', async ({ page }) => {
  await signIn(page, 'mia');
  const option = page.locator('.opt').first();
  test.skip(!(await present(option)), 'no open poll left for this account');
  await option.click();
  const vote = page.waitForResponse((r) => /\/ballot$/.test(r.url()) && r.request().method() === 'PUT');
  await page.getByRole('button', { name: 'Abgeben' }).first().click();
  expect((await vote).status()).toBe(200);
});

test('student settings: reminders persist, Verwaltung stays closed', async ({ page }) => {
  await signIn(page, 'mia');
  await page.goto('/einstellungen');
  const sw = () => page.getByRole('switch', { name: 'Erinnerungen per E-Mail' });
  await expect(sw()).toBeEnabled();
  const before = (await sw().getAttribute('aria-checked')) === 'true';
  const saved = page.waitForResponse(
    (r) => r.url().endsWith('/me/email-reminders') && r.request().method() === 'PATCH',
  );
  await sw().click();
  expect((await saved).status()).toBe(200);
  await page.reload();
  await expect(sw()).toHaveAttribute('aria-checked', String(!before));
  await sw().click(); // back as it was
  await page.goto('/verwaltung/personen');
  await expect(page).toHaveURL(/\/$/);
  expect((await page.request.get('/api/v1/admin/users')).status()).toBe(403);
});
