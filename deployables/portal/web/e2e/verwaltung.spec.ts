import { PEOPLE, api, expect, expectNoSidewaysScroll, signIn, test } from './fixtures';

// The user lifecycle (from dev): prepared and blocked people have their own groups; blocking and re-enabling ask
// first. Leaves Dana blocked again, so the journey can run twice on the same database.
test('admin re-enables a blocked person and blocks them again', async ({ page }) => {
  await signIn(page, 'alex');
  await page.goto('/verwaltung/personen');
  await expect(page.getByText('Vorbereitet', { exact: true })).toBeVisible();
  await expect(page.getByText('Pat (Freigabe ausstehend)')).toBeVisible();
  await expect(page.getByText('Gesperrt', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: /Dana Gesperrt/ }).click();
  const access = page.getByRole('switch', { name: 'Zugang aktiv' });
  await expect(access).toHaveAttribute('aria-checked', 'false');
  await access.click();
  await page.getByRole('button', { name: 'Wieder freigeben' }).click();
  await expect(page.getByText('Zugang wieder freigegeben')).toBeVisible();
  await expect(access).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByText('Löschen geht erst, wenn der Zugang gesperrt ist.')).toBeVisible();
  await access.click();
  await page.getByRole('button', { name: 'Sperren' }).click();
  await expect(access).toHaveAttribute('aria-checked', 'false');
  await expectNoSidewaysScroll(page);
});

test('deleting is only offered once blocked and says what goes', async ({ page }) => {
  await signIn(page, 'alex');
  await page.goto(`/verwaltung/personen/${PEOPLE.mia}`);
  await expect(page.getByText('Löschen geht erst, wenn der Zugang gesperrt ist.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Person löschen' })).toHaveCount(0);
  await page.goto(`/verwaltung/personen/${PEOPLE.dana}`);
  await page.getByRole('button', { name: 'Person löschen' }).click();
  await expect(page.getByText(/werden gelöscht\. Stimmen anderer für diese Person bleiben erhalten/)).toBeVisible();
  await page.getByRole('button', { name: 'Abbrechen' }).click();
  const users = await (await api(page, '/admin/users')).json();
  expect(users.some((u: { id: string }) => u.id === PEOPLE.dana)).toBe(true);
});

test('a blocked person only sees how to appeal', async ({ page }) => {
  await page.goto('/auth/login');
  await page.locator(`[data-user-id="${PEOPLE.dana}"]`).click();
  await page.waitForURL((url) => url.pathname === '/');
  await expect(page.getByRole('heading', { name: 'Dein Zugang ist gesperrt.' })).toBeVisible();
  await expect(page.getByRole('link', { name: /@abizeitbetrug\.de/ })).toHaveAttribute('href', /^mailto:/);
  const blocked = await page.request.get('/api/v1/categories');
  expect(blocked.status()).toBe(403);
  await expectNoSidewaysScroll(page);
});

test('admin changes a mail limit and pauses reminders; both persist', async ({ page }) => {
  await signIn(page, 'alex');
  await page.goto('/verwaltung/email');
  const limit = page.getByLabel('Davon Erinnerungen');
  await expect(limit).toBeVisible();
  const next = (await limit.inputValue()) === '100' ? '90' : '100';
  await limit.fill(next);
  await limit.press('Enter');
  await expect(page.getByText('Gesichert')).toBeVisible();
  const pause = () => page.getByRole('switch', { name: 'Erinnerungen pausieren' });
  const was = await pause().getAttribute('aria-checked');
  await pause().click();
  await expect(pause()).not.toHaveAttribute('aria-checked', String(was));
  await page.reload();
  await expect(page.getByLabel('Davon Erinnerungen')).toHaveValue(next);
  await expect(pause()).not.toHaveAttribute('aria-checked', String(was));
  await pause().click(); // back as it was
  await expect(pause()).toHaveAttribute('aria-checked', String(was));
  await page.goto('/verwaltung/protokoll');
  await expect(page.getByText('Dateispeicher')).toBeVisible();
  await expectNoSidewaysScroll(page);
});
