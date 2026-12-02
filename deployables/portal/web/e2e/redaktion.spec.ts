import { expect, expectNoSidewaysScroll, present, signIn, test } from './fixtures';

test('Redaktion opens the results of a poll and a kind of contributions', async ({ page }) => {
  await signIn(page, 'sam');
  await page.goto('/?modus=redaktion');
  await expect(page.locator('html')).toHaveClass(/mode-redaktion/);
  const poll = page.locator('a[href^="/umfragen/"]').first();
  await expect(poll).toBeVisible();
  await poll.click();
  await expect(page).toHaveURL(/\/umfragen\//);
  await expectNoSidewaysScroll(page);
  await page.goto('/beitraege/idea');
  await expect(page.locator('h1.large-title').first()).toBeVisible();
  await expectNoSidewaysScroll(page);
});

test('annotations: admins write them, Redaktion members only where they manage the Sammlung', async ({ page }) => {
  // Sam manages Ideen and Fotos, not the quotes (seeded grants): he reads them, but cannot annotate
  await signIn(page, 'sam');
  await page.goto('/beitraege/quote');
  const first = page.locator('a.irow[href*="/beitraege/quote/"]').first();
  test.skip(!(await present(first)), 'no quote to read yet');
  await first.click();
  await expect(page.getByText('Eingegangen')).toBeVisible();
  await expect(page.getByLabel('Anmerkung schreiben')).toHaveCount(0);
  // An admin can
  await signIn(page, 'alex');
  await page.goto('/beitraege/quote');
  await page.locator('a.irow[href*="/beitraege/quote/"]').first().click();
  const note = `E2E Anmerkung ${Date.now()}`;
  await page.getByLabel('Anmerkung schreiben').fill(note);
  await page.getByRole('button', { name: 'Senden' }).click();
  await expect(page.getByText(note)).toBeVisible();
});
