import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

const category = '10000000-0000-4000-8000-000000000005';
async function login(page: Page, fixture: number) {
  page.setDefaultTimeout(6000);
  await page.goto('/');
  await page.locator(`[data-user-id="00000000-0000-4000-8000-00000000000${fixture}"]`).click();
  await expect(page.getByRole('heading', { name: 'Jahrgang', level: 1 })).toBeAttached();
}

test('the Redaktion reveals just one suggestion and only its recipient decides', async ({ browser, page }) => {
  const author = page;
  const editor = await browser.newPage();
  const recipient = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const stamp = Date.now();
  const shared = `Fundstück vom Wandertag ${stamp}`;
  const hidden = `Überraschung für die Abizeitung ${stamp}`;
  try {
    await author.setViewportSize({ width: 320, height: 740 });
    await login(author, 3);
    await author.getByRole('link', { name: 'Für andere schreiben' }).first().click();
    await author.getByRole('button', { name: /Leon Fischer/ }).click();
    await expect(author.getByRole('heading', { name: 'Für Leon Fischer' })).toBeVisible();
    const another = author.getByRole('button', { name: 'Weitere Antworten schreiben' });
    if (await another.isVisible()) await another.click();
    const form = author.getByRole('form', { name: 'Fremdteil für Leon Fischer' });
    await expect(form.getByRole('textbox')).toHaveCount(12);
    await expect(form.getByRole('group', { name: 'Rolle in der Gruppenarbeit' })).toBeVisible();
    await form.getByLabel('Drei Worte').fill(hidden);
    await form.getByLabel('Unsere schönste Erinnerung').fill(shared);
    await expect(form).toContainText('2 Fragen beantwortet');
    expect(await author.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await form.getByRole('button', { name: 'Antworten einreichen' }).click();
    await expect(form).not.toBeVisible();
    await expect(author.getByText(shared)).toBeVisible();
    await expect(author.getByText(hidden)).toBeVisible();
    await author.getByRole('button', { name: 'Zum Jahrgang' }).click();
    await expect(author.getByRole('button', { name: /Leon Fischer/ })).toContainText('Mia Weber');
    expect(await author.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

    await login(editor, 1);
    await editor.goto(`/redaktion/sammlungen/${category}`);
    const toggle = editor.getByRole('switch', { name: 'Moderation erforderlich' });
    const wasMarked = await toggle.isChecked();
    if (!wasMarked) await editor.getByText('Moderation erforderlich', { exact: true }).click();
    await expect(editor.getByRole('link', { name: 'Zur Moderation' })).toBeVisible();
    await editor.getByRole('button', { name: /Leon Fischer/ }).click();
    const item = editor.getByRole('article').filter({ hasText: shared });
    await item.getByRole('button', { name: 'Person fragen' }).click();
    const dialog = editor.getByRole('alertdialog');
    await expect(dialog).toContainText(shared);
    await expect(dialog).not.toContainText(hidden);
    await dialog.getByRole('button', { name: 'Zur Freigabe zeigen' }).click();
    await expect(item).toContainText('Wartet auf persönliche Freigabe');
    await editor.goto('/redaktion');
    await editor.getByRole('link', { name: 'Moderation', exact: true }).first().click();
    await editor.getByRole('link', { name: /Steckbrief.*Jetzt prüfen/ }).click();
    const queue = editor.getByRole('region', { name: 'Offene Aufgaben' });
    await expect(queue).toBeVisible();
    const picker = queue.getByRole('combobox');
    if (await picker.isVisible()) await picker.selectOption({ label: 'Leon Fischer · Fremdteil' });
    const other = queue.getByRole('article').filter({ hasText: hidden });
    await expect(other).toBeVisible();
    await expect(queue).not.toContainText(shared);
    await other.getByRole('button', { name: 'Annehmen' }).click();
    await expect(other).toHaveCount(0);

    await login(recipient, 4);
    await recipient
      .getByRole('link', { name: /auf deine Freigabe/ })
      .first()
      .click();
    const decision = recipient.getByRole('article').filter({ hasText: shared });
    await expect(decision).toContainText('Mia Weber');
    await expect(recipient.getByText(hidden)).toHaveCount(0);
    await decision.getByRole('button', { name: 'Freigeben' }).click();
    await recipient.getByRole('button', { name: 'Ja, freigeben' }).click();
    await expect(decision).toHaveCount(0);
    await editor.goto(`/redaktion/sammlungen/${category}`);
    if (!wasMarked) {
      await editor.getByText('Moderation erforderlich', { exact: true }).click();
      await expect(toggle).not.toBeChecked();
    }
    await editor.getByRole('button', { name: /Leon Fischer/ }).click();
    await expect(item).toContainText('Persönlich freigegeben');
    await expect(item.getByRole('button')).toHaveCount(0);
    await expect(editor.getByRole('article').filter({ hasText: hidden })).toContainText('Angenommen');
  } finally {
    await editor.close();
    await recipient.close();
  }
});
