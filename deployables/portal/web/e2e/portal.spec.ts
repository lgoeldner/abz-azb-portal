import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

// Development identities use the same permanent UUIDs as the application roster.
async function signInAs(page: Page, role: 'Jahrgang' | 'Redaktion' | 'Administration') {
  await page.goto('/');
  await page.waitForURL((url) => url.pathname === '/auth/login');
  const id =
    role === 'Jahrgang'
      ? '00000000-0000-4000-8000-000000000003'
      : role === 'Redaktion'
        ? '00000000-0000-4000-8000-000000000002'
        : '00000000-0000-4000-8000-000000000001';
  const access = page.locator(`[data-user-id="${id}"]`);
  await expect(access, `Development login for ${role} is available (start a seeded development server)`).toBeVisible();
  await access.click();
  await page.waitForURL((url) => url.pathname === '/');
  await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toBeAttached();
}

test('student signs in, submits a contribution, and returns to the open ballots', async ({ page }) => {
  await signInAs(page, 'Jahrgang');
  await page.getByRole('region', { name: 'Wiederholbar' }).getByRole('link', { name: /Ideen/ }).click();
  await page.getByRole('link', { name: /Beitrag einreichen/ }).click();
  // One text field: its first line becomes the title.
  const title = `E2E Erinnerung ${Date.now()}`;
  await page
    .getByRole('textbox', { name: 'Dein Beitrag', exact: true })
    .fill(`${title}\nEine Geschichte aus dem Testlauf.`);
  await page.getByRole('button', { name: /Beitrag einreichen/ }).click();
  await page
    .getByRole('region', { name: 'Von dir' })
    .getByRole('link', { name: new RegExp(title) })
    .click();
  await expect(page.getByRole('heading', { name: /E2E Erinnerung/ })).toBeVisible();
  await expect(page.getByText('Eingereicht').first()).toBeVisible();
  await page.getByRole('link', { name: '← Meine Beiträge' }).click();
  await expect(page.getByRole('link', { name: /E2E Erinnerung/ }).first()).toBeVisible();
  await page.getByRole('link', { name: 'AbiZeitBetrug Startseite' }).click();
  await expect(page.getByRole('region', { name: 'Abstimmungen, die auf dich warten' })).toBeVisible();
});

test('each page has its own style, and the settings look the same for everyone', async ({ page }) => {
  await signInAs(page, 'Redaktion');
  const editorialStyle = page.locator('[data-workspace="redaktion"]');
  await expect(editorialStyle).toHaveCount(0);
  const modeSwitch = page.getByRole('navigation', { name: 'Bereich wechseln' });
  await expect(modeSwitch.getByRole('link', { name: 'Jahrgang' })).toHaveAttribute('aria-current', 'page');
  await modeSwitch.getByRole('link', { name: 'Redaktion' }).click();
  await expect(page).toHaveURL(/\/redaktion$/);
  await expect(modeSwitch.getByRole('link', { name: 'Redaktion' })).toHaveAttribute('aria-current', 'page');
  await expect(editorialStyle).toHaveCount(1);
  await page.getByRole('region', { name: 'Konto' }).getByRole('button', { name: 'Konto öffnen' }).click();
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Abmelden' })).toBeVisible();
  await page.getByRole('dialog').getByRole('link', { name: 'Einstellungen' }).click();
  await expect(page).toHaveURL(/\/einstellungen$/);
  await expect(editorialStyle).toHaveCount(0);
  await page.goBack();
  await expect(editorialStyle).toHaveCount(1);
  await page.getByRole('button', { name: 'Redaktionsmenü' }).click();
  await page.getByRole('navigation', { name: 'Redaktionsmenü' }).getByRole('link', { name: 'Startseite' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Jahrgang' })).toBeAttached();
  await expect(editorialStyle).toHaveCount(0);
});

test('student casts a ballot in the seeded open poll', async ({ page }) => {
  await signInAs(page, 'Jahrgang');
  await page.goto('/sammlungen/30000000-0000-4000-8000-000000000001'); // seeded open proposal Abstimmung
  const option = page
    .getByRole('main')
    .locator('ul')
    .filter({ has: page.locator('button[aria-pressed]') })
    .locator('button[aria-pressed="false"]:not(:disabled)')
    .first();
  await expect(option, 'the seeded Abstimmung has an eligible option').toBeVisible();
  await option.click();
  await page.getByRole('button', { name: /Stimme speichern|Stimme ändern/ }).click();
  await expect(page.getByText('Deine Stimme wurde gespeichert.')).toBeVisible();
});

test('editor reads and annotates an original, exports without approval, and sees ballot results', async ({ page }) => {
  await signInAs(page, 'Jahrgang');
  const title = `E2E Redaktion ${Date.now()}`;
  await page.getByRole('region', { name: 'Wiederholbar' }).getByRole('link', { name: /Ideen/ }).click();
  await page.getByRole('link', { name: /Beitrag einreichen/ }).click();
  await page
    .getByRole('textbox', { name: 'Dein Beitrag', exact: true })
    .fill(`${title}\nEin Original für die spätere Moderation.`);
  await page.getByRole('button', { name: /Beitrag einreichen/ }).click();
  await expect(
    page.getByRole('region', { name: 'Von dir' }).getByRole('link', { name: new RegExp(title) }),
  ).toBeVisible();

  await page.context().clearCookies();
  await signInAs(page, 'Redaktion');
  await page.getByRole('navigation', { name: 'Bereich wechseln' }).getByRole('link', { name: 'Redaktion' }).click();
  await page.getByRole('button', { name: 'Redaktionsmenü' }).click();
  await page.getByRole('navigation', { name: 'Redaktionsmenü' }).getByRole('link', { name: 'Alle Beiträge' }).click();
  await expect(page).toHaveURL(/\/redaktion\/beitraege$/);
  await page.getByPlaceholder('Titel, Text, Name …').fill(title);
  const review = page.getByRole('link', { name: new RegExp(title) });
  await expect(review, 'the submitted contribution is visible to the editor').toBeVisible();
  await review.click();
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await expect(page).toHaveURL(/\/redaktion\/beitraege\/[^/]+$/);
  await expect(page.getByText('Eingereicht').first()).toBeVisible();
  await expect(page.getByRole('button', { name: /^Bearbeiten/ })).toHaveCount(0);
  await expect(page.locator('input[type=file]')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /annehmen|Ablehnen|Prüfung öffnen/ })).toHaveCount(0);
  await page.getByLabel('Anmerkung').fill('Nach der Abstimmung im Team besprechen.');
  await page.getByRole('button', { name: 'Anmerkung speichern' }).click();
  await expect(page.getByText('Nach der Abstimmung im Team besprechen.')).toBeVisible();
  await page.goBack();
  await page.getByRole('combobox', { name: 'Abstimmung' }).last().selectOption('10000000-0000-4000-8000-000000000001'); // export picker, seeded "Ideen"
  await expect(page.getByRole('link', { name: /ZIP herunterladen/ })).toHaveAttribute('href', /status=all/);
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('link', { name: /ZIP herunterladen/ }).click();
  await expect(downloadPromise).resolves.toBeTruthy();

  await page.getByRole('link', { name: 'AbiZeitBetrug Startseite' }).click();
  await page
    .getByRole('region', { name: 'Meine Abstimmungen' })
    .getByRole('link', { name: /Unser Abimotto/ })
    .click();
  await expect(page.getByRole('heading', { name: /Unser Abimotto/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Gesamtergebnisse' })).toBeVisible();
  await expect(page.getByRole('radio')).toHaveCount(0);
  await expect(page.getByText(/Nur für die Redaktion\W+\d+ abgegebene Stimme/)).toBeVisible();
});
