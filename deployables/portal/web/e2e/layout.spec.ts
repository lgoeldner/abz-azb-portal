import { expect, expectNoSidewaysScroll, signIn, test } from './fixtures';

const pages = {
  mia: ['/', '/sammeln/quote', '/sammeln/photo', '/sammeln/idea', '/steckbrief', '/einstellungen'],
  sam: ['/?modus=redaktion', '/entwuerfe', '/beitraege/idea', '/beitraege/photo'],
  alex: ['/verwaltung/personen', '/verwaltung/email', '/verwaltung/protokoll', '/einstellungen/einwilligung'],
} as const;

for (const [who, paths] of Object.entries(pages) as [keyof typeof pages, readonly string[]][]) {
  test(`${who}: pages fit phone and desktop widths`, async ({ page }) => {
    test.setTimeout(90_000);
    await signIn(page, who);
    for (const width of [390, 1280]) {
      await page.setViewportSize({ width, height: width < 700 ? 844 : 800 });
      for (const path of paths) {
        await page.goto(path);
        await expect(page.locator('main').first()).toBeVisible();
        await page.waitForTimeout(400); // data arrives and the layout settles
        await expectNoSidewaysScroll(page);
      }
    }
  });
}

test('sign-in pages: picker, expired link, narrow screen', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/auth/login');
  await expect(page.getByRole('heading', { name: /Entwicklungs/ })).toBeVisible();
  await expectNoSidewaysScroll(page);
  await page.goto('/auth/magic-link');
  await expect(page.getByRole('heading', { name: 'Dieser Link gilt nicht mehr.' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Neuen Link anfordern' })).toHaveAttribute('href', '/auth/login');
});
