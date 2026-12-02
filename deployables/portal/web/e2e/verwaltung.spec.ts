import { PEOPLE, api, expect, expectNoSidewaysScroll, signIn, test } from './fixtures';

test('admin approves a waiting account and takes it back', async ({ page }) => {
  await signIn(page, 'alex');
  const users = await (await api(page, '/admin/users')).json();
  const pat = users.find((u: { id: string }) => u.id === PEOPLE.pat);
  if (pat.admitted) await api(page, `/admin/users/${PEOPLE.pat}`, 'PATCH', { ...pat, admitted: false });
  await page.goto('/verwaltung/personen');
  await expect(page.getByText('Warten auf Freigabe')).toBeVisible();
  await page.getByRole('button', { name: 'Freigeben' }).first().click();
  await expect(page.getByText(/ist freigegeben/)).toBeVisible();
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(page.getByText('Warten auf Freigabe')).toBeVisible();
  await expectNoSidewaysScroll(page);
});

test('someone with contributions cannot be deleted; the person page explains it', async ({ page }) => {
  await signIn(page, 'alex');
  await page.goto(`/verwaltung/personen/${PEOPLE.mia}`);
  await page.getByRole('button', { name: 'Person löschen' }).click();
  await page.getByRole('button', { name: 'Löschen', exact: true }).click();
  await expect(page.getByText('Löschen geht hier nicht')).toBeVisible();
  const users = await (await api(page, '/admin/users')).json();
  expect(users.some((u: { id: string }) => u.id === PEOPLE.mia)).toBe(true);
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
