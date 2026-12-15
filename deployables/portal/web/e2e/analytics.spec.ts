import type { Locator } from '@playwright/test';
import { expect, test } from './fixtures';

const voteStates = [
  { person: '0', label: 'Abgestimmt', state: 'voted', glyph: /\blucide-check\b/ },
  { person: '1', label: 'Ausstehend', state: 'outstanding', glyph: /\blucide-clock(?:-\d+)?\b/ },
  { person: '2', label: 'Nicht verfügbar', state: 'unavailable', glyph: /\blucide-minus\b/ },
] as const;

const chartDate = (daysAgo: number) => new Date(Date.UTC(2026, 11, 15 - daysAgo)).toISOString().slice(0, 10);

async function expectVoteState(scope: Locator, { label, state, glyph }: (typeof voteStates)[number]) {
  const badge = scope.locator(`.analytics-vote-state--${state}`).first();
  await expect(badge.getByText(label, { exact: true })).toBeAttached();
  const svg = badge.locator('svg');
  await expect(svg).toBeVisible();
  await expect(svg).toHaveAttribute('aria-hidden', 'true');
  await expect(svg).toHaveClass(glyph);
  const [red, green, blue] = await svg.evaluate((icon) => {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d')!;
    context.fillStyle = getComputedStyle(icon).color;
    context.fillRect(0, 0, 1, 1);
    return Array.from(context.getImageData(0, 0, 1, 1).data);
  });
  if (state === 'voted') expect(green).toBeGreaterThan(Math.max(red, blue));
  else if (state === 'outstanding') {
    expect(red).toBeGreaterThan(green);
    expect(green).toBeGreaterThan(blue);
  } else expect(Math.max(red, green, blue) - Math.min(red, green, blue)).toBeLessThan(35);
}

async function expectUnclipped(dialog: Locator) {
  await expect(dialog).toBeVisible();
  await expect
    .poll(() =>
      dialog.evaluate((element) => {
        const { left, right, top, bottom } = element.getBoundingClientRect();
        return (
          left >= 0 &&
          top >= 0 &&
          right <= window.innerWidth &&
          bottom <= window.innerHeight &&
          [left + 14, right - 14].every((x) =>
            [top + 14, bottom - 14].every((y) => element.contains(document.elementFromPoint(x, y))),
          )
        );
      }),
    )
    .toBe(true);
}

for (const width of [390, 1440])
  test(`analytics fits at ${width}px with long lists`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.route('**/api/v1/**', (route) => {
      const { pathname: path, searchParams } = new URL(route.request().url());
      let data: unknown = [];
      if (path.endsWith('/me'))
        data = {
          user: { id: 'a', name: 'Ada Admin', role: 'admin', status: 'active', category_ids: [] },
          consent_required: false,
          contact_email: 'test@example.org',
          csrf_token: 'x',
        };
      else if (path.endsWith('/admin/analytics')) {
        const days = Number(searchParams.get('days') ?? 30);
        data = {
          tracking_started_at: '2026-01-01T00:00:00Z',
          people: Array.from({ length: 80 }, (_, i) => ({
            user_id: `${i}`,
            name: `Person ${i} mit einem langen Nachnamen`,
            status: i === 2 ? 'disabled' : 'active',
            created_at: '2025-01-01T00:00:00Z',
            first_sign_in_at: i === 0 ? '2026-01-01T00:00:00Z' : null,
            last_sign_in_at: i === 0 ? '2026-01-01T00:00:00Z' : null,
            sign_in_count: i === 0 ? 1 : 0,
          })),
          daily: Array.from({ length: days }, (_, i) => {
            const daysAgo = days - 1 - i;
            return { date: chartDate(daysAgo), sign_ins: daysAgo % 8, people: Math.min(daysAgo % 8, daysAgo % 5) };
          }),
        };
      } else if (path.endsWith('/participation'))
        data = {
          polls: Array.from({ length: 20 }, (_, i) => ({
            id: `${i}`,
            name: `Abstimmung ${i} mit einem langen Titel`,
            status: 'open',
            hidden: false,
          })),
          votes: [{ user_id: '0', poll_id: '0', last_voted_at: '2026-01-01T00:00:00Z' }],
        };
      return route.fulfill({ json: data });
    });
    await page.goto('/verwaltung/statistiken');
    await expect(page.getByRole('heading', { name: 'Statistiken' })).toBeVisible();
    const range = page.getByRole('combobox', { name: 'Zeitraum', exact: true });
    const chartScroll = page.locator('.analytics-chart-scroll');
    const chart = chartScroll.getByRole('img', { name: 'Tägliche Anmeldungen und verschiedene Personen' });
    const latestDay = chart.getByTitle(new RegExp(`^${chartDate(0)}:`));
    const scrollExtent = () => chartScroll.evaluate((element) => element.scrollWidth - element.clientWidth);
    const distanceFromNewest = () =>
      chartScroll.evaluate((element) => element.scrollWidth - element.clientWidth - element.scrollLeft);
    for (const days of [30, 7, 90, 30]) {
      await range.selectOption(String(days));
      await expect(chart.locator('[title]')).toHaveCount(days);
      await chartScroll.scrollIntoViewIfNeeded();
      const oldestDay = chart.getByTitle(new RegExp(`^${chartDate(days - 1)}:`));
      await expect(latestDay).toBeInViewport();
      if (width < 600 && days > 7) {
        await expect.poll(scrollExtent).toBeGreaterThan(0);
        await expect.poll(distanceFromNewest).toBeLessThan(2);
        await expect(oldestDay).not.toBeInViewport();
        await chartScroll.hover();
        await page.mouse.wheel(-2_000, 0);
        await expect.poll(() => chartScroll.evaluate((element) => element.scrollLeft)).toBeLessThan(2);
        await expect(oldestDay).toBeInViewport();
      } else {
        await expect.poll(scrollExtent).toBeLessThan(2);
        await expect(oldestDay).toBeInViewport();
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    }
    await expect(page.getByText(/^Anmeldungen werden seit/)).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Beteiligung an Abstimmungen' })).toHaveCount(0);
    await page.screenshot({ path: testInfo.outputPath('overview.png'), fullPage: true });

    await page.getByRole('button', { name: 'Anmeldungen', exact: true }).click();
    const person = page.getByRole('button', { name: 'Person filtern', exact: true });
    await expect(person).toBeVisible();
    await expect(page.getByText(/^Anmeldungen werden seit/)).toHaveCount(0);
    await person.focus();
    await page.keyboard.press('Enter');
    const personDialog = page.getByRole('dialog', { name: 'Person filtern', exact: true });
    await expectUnclipped(personDialog);
    await page.keyboard.press('Escape');
    await expect(personDialog).toBeHidden();
    await expect(person).toBeFocused();

    const scroller = page.locator('.analytics-scroll').filter({ has: person });
    await scroller.evaluate((element) => {
      element.scrollTop = 320;
    });
    const latest = page.getByRole('button', { name: 'Letzte erfasste Anmeldung filtern', exact: true });
    await latest.click();
    const dateDialog = page.getByRole('dialog', { name: 'Letzte erfasste Anmeldung filtern', exact: true });
    await expectUnclipped(dateDialog);
    await expect(dateDialog.getByLabel('Von', { exact: true })).toBeVisible();
    await expect(dateDialog.getByLabel('Bis', { exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dateDialog).toBeHidden();
    await expect(latest).toBeFocused();

    const history = page.getByRole('button', { name: 'Verlauf filtern', exact: true });
    await history.click();
    if (width < 600) expect(await scroller.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
    const historyDialog = page.getByRole('dialog', { name: 'Verlauf filtern', exact: true });
    await expectUnclipped(historyDialog);
    await historyDialog
      .getByRole('combobox', { name: 'Anmeldungen im Zeitraum' })
      .selectOption({ label: 'Mit Anmeldungen' });
    await expect(page.getByRole('rowheader')).toHaveCount(1);
    await expect(page.getByRole('rowheader', { name: /Person 0 mit/ })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(historyDialog).toBeHidden();
    await expect(history).toBeFocused();
    await page.getByRole('button', { name: 'Alle Filter zurücksetzen', exact: true }).click();
    await expect(page.getByRole('rowheader')).toHaveCount(80);

    await page.getByRole('button', { name: 'Abstimmungen', exact: true }).click();
    if (width < 600) {
      const personSelect = page.getByLabel('Person auswählen');
      for (const state of voteStates) {
        await personSelect.selectOption(state.person);
        await expectVoteState(page.locator('.analytics-mobile-person'), state);
      }
      await personSelect.selectOption('79');
      await expect(page.getByText('Abstimmung 19 mit einem langen Titel').first()).toBeVisible();
    } else {
      for (const state of voteStates) {
        const row = page
          .getByRole('row')
          .filter({ has: page.getByRole('rowheader', { name: new RegExp(`Person ${state.person} mit`) }) });
        await expectVoteState(row, state);
      }
      await expect(page.getByRole('rowheader', { name: /Person 79/ })).toBeAttached();
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath('matrix.png') });
  });
