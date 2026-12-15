import { expect, test } from './fixtures';

for (const width of [390, 1440])
  test(`analytics fits at ${width}px with long lists`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.route('**/api/v1/**', (route) => {
      const path = new URL(route.request().url()).pathname;
      let data: unknown = [];
      if (path.endsWith('/me'))
        data = {
          user: { id: 'a', name: 'Ada Admin', role: 'admin', status: 'active', category_ids: [] },
          consent_required: false,
          contact_email: 'test@example.org',
          csrf_token: 'x',
        };
      else if (path.endsWith('/admin/analytics'))
        data = {
          tracking_started_at: '2026-01-01T00:00:00Z',
          people: Array.from({ length: 80 }, (_, i) => ({
            user_id: `${i}`,
            name: `Person ${i} mit einem langen Nachnamen`,
            status: 'active',
            created_at: '2025-01-01T00:00:00Z',
            first_sign_in_at: null,
            last_sign_in_at: null,
            sign_in_count: 0,
          })),
          daily: Array.from({ length: 90 }, (_, i) => ({
            date: new Date(Date.UTC(2026, 8, 1 + i)).toISOString().slice(0, 10),
            sign_ins: i % 8,
            people: Math.min(i % 8, i % 5),
          })),
        };
      else if (path.endsWith('/participation'))
        data = {
          polls: Array.from({ length: 20 }, (_, i) => ({
            id: `${i}`,
            name: `Abstimmung ${i} mit einem langen Titel`,
            status: 'open',
            hidden: false,
          })),
          votes: [],
        };
      return route.fulfill({ json: data });
    });
    await page.goto('/verwaltung/statistiken');
    await expect(page.getByRole('heading', { name: 'Statistiken' })).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('overview.png'), fullPage: true });
    await page.getByRole('button', { name: 'Abstimmungen', exact: true }).click();
    if (width < 600) {
      await page.getByLabel('Person auswählen').selectOption('79');
      await expect(page.getByText('Abstimmung 19 mit einem langen Titel').first()).toBeVisible();
    } else await expect(page.getByRole('rowheader', { name: /Person 79/ })).toBeAttached();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath('matrix.png') });
  });
