import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures';

test.beforeEach(async ({ page }) => {
  await page.route('https://fonts.googleapis.com/**', (route) => route.abort());
});

const longName = 'Mia ' + 'N'.repeat(100) + ' Beispiel aus der Q13';
const base = {
  allow_self_vote: false,
  my_option_id: null,
  all_people: false,
  max_choices: 1,
  my_option_ids: [],
  ballot_count: null as number | null,
  created_at: '2026-10-20T12:00:00Z',
  opened_at: null,
  version: 1,
};
const category = {
  ...base,
  id: 'memory',
  name: 'Erinnerungen an die letzte gemeinsame Abifahrt',
  description: 'Eine besonders lange Sammlungsbeschreibung, die auf schmalen Bildschirmen sauber umbrechen muss.',
  kind: 'memory',
  repeatable: true,
  status: 'open',
  options: [],
};
const submission = {
  id: 'long-story',
  category_id: category.id,
  author_id: 'person-1',
  author_name: longName,
  title:
    'Die außergewöhnlich lange Geschichte über den letzten Schultag und unsere gemeinsame Abifahrt ' + 'X'.repeat(100),
  body: 'Ein langer Beitrag. '.repeat(60) + 'Y'.repeat(100),
  context: 'Kontext '.repeat(25),
  status: 'pending',
  version: 1,
  created_at: '2026-10-23T12:00:00Z',
  updated_at: '2026-10-23T12:00:00Z',
  attachments: [],
};
const poll = {
  ...base,
  id: 'long-poll',
  name: 'Wahl ' + 'P'.repeat(100),
  description: 'Beschreibung '.repeat(20),
  kind: 'proposal',
  repeatable: false,
  status: 'open',
  opened_at: '2026-10-21T12:00:00Z',
  options: [
    { id: 'choice-1', label: 'Option ' + 'O'.repeat(100) },
    { id: 'choice-2', label: 'Zweite Option' },
  ],
};
const widths = [320, 390, 640, 650, 651, 768, 850, 851, 1024, 1150, 1151, 1440, 1920];

async function useFixtures(page: Page, role: 'student' | 'manager' | 'admin', projectManagement = false) {
  const user = {
    id: 'person-1',
    name: longName,
    role,
    status: 'active',
    category_ids: [category.id],
  };
  const ticketUser = { id: user.id, name: 'Mia Beispiel' };
  const area = { id: 'area-1', name: 'Organisation', position: 1, reviewers: [], version: 1 };
  const tickets = [
    { id: 'ticket-1', title: 'Rückblick verfassen' },
    { id: 'ticket-2', title: 'Fotos auswählen' },
    { id: 'ticket-3', title: 'Interview planen' },
  ].map((item, index) => ({
    ...item,
    approved: false,
    area_id: area.id,
    area_name: area.name,
    assignees: [ticketUser],
    body: 'Aufgabe für die Abizeitung.',
    comment_count: 0,
    created_at: `2026-10-${20 + index}T12:00:00Z`,
    created_by: ticketUser,
    est_pages: null,
    goal: 'Gemeinsam fertigstellen.',
    last_event: null,
    number: index + 1,
    reviews: [],
    round: 1,
    size: 'M',
    status: 'todo',
    status_changed_at: `2026-10-${20 + index}T12:00:00Z`,
    type: 'aufgabe',
    updated_at: `2026-10-${20 + index}T12:00:00Z`,
    version: 1,
  }));
  await page.route('**/api/v1/**', (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace('/api/v1', '');
    let data: unknown = [];
    if (path === '/me')
      data = {
        user,
        ...(projectManagement ? { project_management: true } : {}),
        consent_required: false,
        contact_email: 'test@abizeitbetrug.de',
        csrf_token: 'local-fixture-token',
      };
    else if (path === '/categories')
      data = [
        category,
        role === 'student'
          ? poll
          : {
              ...poll,
              ballot_count: 3,
              max_choices: projectManagement ? 2 : 1,
              ...(projectManagement
                ? {
                    options: [
                      { id: 'choice-1', label: 'Auswahl A' },
                      { id: 'choice-2', label: 'Auswahl B' },
                    ],
                  }
                : {}),
            },
      ];
    else if (path === '/submissions' || path.startsWith('/submissions?')) data = [submission];
    else if (path === '/tickets') data = projectManagement ? tickets : [];
    else if (path === '/areas') data = projectManagement ? [area] : [];
    else if (path === '/submissions/long-story') data = submission;
    else if (path === '/submissions/long-story/revisions')
      data = [
        {
          id: 'revision-1',
          version: 1,
          actor_name: longName,
          title: submission.title,
          body: submission.body,
          context: submission.context,
          status: 'pending',
          created_at: submission.updated_at,
        },
      ];
    else if (path === '/submissions/long-story/corrections') data = [];
    else if (path === '/categories/long-poll/results')
      data = [
        { option_id: 'choice-1', label: poll.options[0].label, count: 2 },
        { option_id: 'choice-2', label: 'Zweite Option', count: 1 },
      ];
    else if (path === '/categories/long-poll/audit') data = [];
    else if (path === '/roster') data = [];
    else if (path === '/admin/users') data = [user];
    else if (path === '/admin/status') data = { backup_last_success: null, backup_stale: false, upload_bytes: 0 };
    else if (path === '/admin/audit') data = [];
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(data) });
  });
}

async function expectAccountMenuHeader(menu: Locator) {
  const name = menu.getByRole('heading', { name: longName });
  const avatar = name.locator('[aria-hidden="true"]');
  const contributions = menu.getByRole('heading', { name: 'Deine Beiträge' });
  await expect(name).toBeInViewport();
  await expect(avatar).toBeInViewport();
  await expect(contributions).toBeInViewport();

  const pillAvatar = menu.page().locator('button[aria-label^="Konto öffnen:"] > span[aria-hidden="true"]').first();
  for (const property of ['font-family', 'font-size', 'font-weight', 'letter-spacing']) {
    const pillValue = await pillAvatar.evaluate(
      (element, css) => getComputedStyle(element).getPropertyValue(css),
      property,
    );
    await expect(avatar).toHaveCSS(property, pillValue);
  }

  const menuBox = (await menu.boundingBox())!;
  const avatarBox = (await avatar.boundingBox())!;
  const contributionsBox = (await contributions.boundingBox())!;
  const menuRadius = await menu.evaluate((panel) => parseFloat(getComputedStyle(panel).borderTopLeftRadius));
  const avatarRadius = avatarBox.width / 2;
  expect(avatarBox.height).toBeCloseTo(avatarBox.width, 0);
  expect(avatarBox.x + avatarRadius).toBeCloseTo(menuBox.x + menuRadius, 0);
  expect(avatarBox.y + avatarRadius).toBeCloseTo(menuBox.y + menuRadius, 0);
  expect(avatarBox.x - menuBox.x).toBeGreaterThanOrEqual(16);
  expect(avatarBox.y - menuBox.y).toBeGreaterThanOrEqual(16);
  expect(avatarBox.y + avatarBox.height).toBeLessThan(contributionsBox.y);

  for (const action of [
    menu.getByRole('link', { name: 'Einstellungen' }),
    menu.getByRole('button', { name: 'Abmelden' }),
  ]) {
    await expect(action).toBeInViewport({ ratio: 1 });
    await expect(action).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    const box = (await action.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(56);
    expect(box.height).toBeGreaterThanOrEqual(56);
    expect(box.width).toBeCloseTo(avatarBox.width, 0);
    expect(box.height).toBeCloseTo(avatarBox.height, 0);
    expect(box.y + box.height).toBeLessThanOrEqual(contributionsBox.y);
  }
}

async function expectMenuOutline(action: Locator, thickness: number, focused = false) {
  if (focused) await expect(action).toBeFocused();
  const outline = await action.evaluate((item) => {
    const surface = getComputedStyle(item);
    const ring = getComputedStyle(item, '::after');
    return {
      focusVisible: item.matches(':focus-visible'),
      nativeOutline: surface.outlineStyle,
      content: ring.content,
      borderWidth: ring.borderWidth,
      borderStyle: ring.borderStyle,
      radius: parseFloat(surface.borderTopLeftRadius),
      ringRadius: parseFloat(ring.borderTopLeftRadius),
      edges: [
        [ring.top, surface.borderTopWidth],
        [ring.right, surface.borderRightWidth],
        [ring.bottom, surface.borderBottomWidth],
        [ring.left, surface.borderLeftWidth],
      ].map(([offset, border]) => parseFloat(offset) + parseFloat(border)),
    };
  });
  if (focused) expect(outline.focusVisible).toBe(true);
  expect(outline.nativeOutline).toBe('none');
  expect(outline.content).toBe('""');
  expect(outline.borderWidth).toBe(`${thickness}px`);
  expect(outline.borderStyle).toBe('solid');
  expect(outline.edges).toEqual(Array(4).fill(-thickness));
  expect(outline.ringRadius).toBe(outline.radius + thickness);
  return outline.radius;
}

test('editor header shows the full-size wordmark when it fits', async ({ page }) => {
  await useFixtures(page, 'manager', true);

  for (const width of [320, 407, 408, 412, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    const logo = page.getByRole('link', { name: 'AbiZeitBetrug Startseite' });
    const modeSwitch = page.getByRole('navigation', { name: 'Bereich wechseln' });
    const wordmark = logo.getByText('abizeitbetrug.de');
    if (width < 408) {
      await expect(wordmark).toBeHidden();
    } else {
      await expect(wordmark).toBeVisible();
      await expect(wordmark).toHaveCSS('font-size', '25.2px');
    }
    const logoBox = await logo.boundingBox();
    const switchBox = await modeSwitch.boundingBox();
    expect(logoBox!.x + logoBox!.width).toBeLessThanOrEqual(switchBox!.x);
    expect(switchBox!.x + switchBox!.width).toBeLessThanOrEqual(width - 24);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
});

test('editor home keeps its switch aligned and its ticket carousel usable', async ({ page }) => {
  await useFixtures(page, 'manager', true);

  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    const main = page.getByRole('main');
    const modeSwitch = page.getByRole('navigation', { name: 'Bereich wechseln' });
    const logo = page.getByRole('link', { name: 'AbiZeitBetrug Startseite' });
    const stack = main.getByRole('region', { name: 'Abstimmungen, die auf dich warten' });
    const repeatable = main.getByRole('region', { name: 'Wiederholbar' });
    await expect(stack).toBeVisible();
    await expect(repeatable).toBeVisible();
    await expect
      .poll(() =>
        stack.evaluate((node) =>
          Boolean(
            node.compareDocumentPosition(document.getElementById('home-wiederholbar')!) &
            Node.DOCUMENT_POSITION_FOLLOWING,
          ),
        ),
      )
      .toBe(true);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);

    const headerBefore = {
      logo: await logo.boundingBox(),
      switch: await modeSwitch.boundingBox(),
    };
    const switchSurface = modeSwitch.locator('div').first();
    const surfaceStyles = () =>
      switchSurface.evaluate((element) => {
        const { backgroundColor, borderColor, borderRadius } = getComputedStyle(element);
        return { backgroundColor, borderColor, borderRadius };
      });
    const surfaceBefore = await surfaceStyles();
    expect(Number.parseFloat(surfaceBefore.borderRadius)).toBeGreaterThan(headerBefore.switch!.height / 2);
    const contentRight = await main.evaluate(
      (element) => element.getBoundingClientRect().right - Number.parseFloat(getComputedStyle(element).paddingRight),
    );
    expect(headerBefore.switch!.x + headerBefore.switch!.width).toBeCloseTo(contentRight);
    await modeSwitch.getByRole('link', { name: 'Redaktion' }).click();
    await expect(page).toHaveURL(/\/redaktion$/);
    const headerAfter = {
      logo: await logo.boundingBox(),
      switch: await modeSwitch.boundingBox(),
    };
    expect(headerAfter).toEqual(headerBefore);
    expect(await surfaceStyles()).toEqual(surfaceBefore);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);

    // The switch belongs to every page of an editor and keeps the header where it was.
    await page.goto('/einstellungen');
    await expect(modeSwitch.getByRole('link', { name: 'Jahrgang' })).toHaveAttribute('aria-current', 'page');
    expect({ logo: await logo.boundingBox(), switch: await modeSwitch.boundingBox() }).toEqual(headerBefore);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.goto('/redaktion');

    const ticketsSection = page.getByRole('region', { name: 'Meine Aufgaben' });
    const ticketHeading = ticketsSection.getByRole('heading', { name: 'Meine Aufgaben' });
    const newTicket = ticketsSection.getByRole('link', { name: 'Neue Aufgabe' });
    await expect(ticketHeading).toBeVisible();
    await expect(newTicket).toBeVisible();
    await expect(newTicket).toHaveCSS('border-top-style', 'solid');
    await expect(newTicket).toHaveCSS('border-top-width', '1px');
    expect((await newTicket.innerText()).trim()).toBe('');
    const headingBox = (await ticketHeading.boundingBox())!;
    const newTicketBox = (await newTicket.boundingBox())!;
    expect(newTicketBox.y + newTicketBox.height / 2).toBeCloseTo(headingBox.y + headingBox.height / 2);
    expect(newTicketBox.x).toBeGreaterThanOrEqual(headingBox.x + headingBox.width);

    const ticketLinks = ticketsSection.getByRole('link', {
      name: /Rückblick verfassen|Fotos auswählen|Interview planen/,
    });
    await expect(ticketLinks).toHaveCount(3);
    const slidePosition = ticketsSection.getByRole('status');
    await expect(slidePosition.getByText('Aufgabe 1 von 3')).toBeAttached();
    await expect(slidePosition.getByText('1 / 3')).toBeVisible();
    await ticketsSection.getByRole('button', { name: 'Nächste Aufgabe' }).click();
    await expect(slidePosition.getByText('Aufgabe 2 von 3')).toBeAttached();
    await expect(slidePosition.getByText('2 / 3')).toBeVisible();
    await ticketsSection.getByRole('button', { name: 'Nächste Aufgabe' }).click();
    await expect(slidePosition.getByText('3 / 3')).toBeVisible();
    await expect(ticketsSection.getByRole('button', { name: 'Nächste Aufgabe' })).toBeDisabled();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
});

test('people ballot uses the space above save and skips a short prompt in the tab order', async ({ page }) => {
  await useFixtures(page, 'student');
  await page.route('**/api/v1/categories', (route) =>
    route.fulfill({
      json: [
        {
          ...poll,
          name: 'Bestes Duo',
          closes_at: null,
          description: '',
          kind: 'person',
          options: Array.from({ length: 20 }, (_, index) => ({
            id: `person-option-${index}`,
            label: `Person ${index + 1}`,
          })),
        },
      ],
    }),
  );

  const card = page.getByRole('region', { name: 'Abstimmungen, die auf dich warten' }).getByRole('article');
  const prompt = card.getByRole('group', { name: 'Text der Abstimmung' });
  const choices = card.locator('.ballot-choice-list');
  const pickerAvatar = choices.getByRole('button', { name: 'Person 1', exact: true }).locator('[aria-hidden="true"]');
  const save = card.getByRole('button', { name: '0 von 1' });
  const gapAboveSave = async () => {
    const [listBox, saveBox] = await Promise.all([choices.boundingBox(), save.boundingBox()]);
    return saveBox!.y - listBox!.y - listBox!.height;
  };
  for (const width of [1280, 768, 384, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    await expect(prompt).toBeVisible();
    expect(await prompt.getAttribute('tabindex')).toBeNull();
    await expect(pickerAvatar).toHaveCSS('font-family', /Figtree Variable/);
    await expect(pickerAvatar).toHaveCSS('font-weight', '700');
    await expect(pickerAvatar).toHaveCSS('letter-spacing', 'normal');
    await expect(save).toBeVisible();
    await expect.poll(gapAboveSave).toBeGreaterThanOrEqual(0);
    await expect.poll(gapAboveSave).toBeLessThan(12);
    await expect.poll(() => choices.evaluate((list) => list.scrollHeight - list.clientHeight)).toBeGreaterThan(0);
  }
});

test('student home loads the complete poll queue before rendering cards', async ({ page }) => {
  await useFixtures(page, 'student');
  let releaseCategories!: () => void;
  let releaseSubmissions!: () => void;
  const categoriesReady = new Promise<void>((resolve) => {
    releaseCategories = resolve;
  });
  const submissionsReady = new Promise<void>((resolve) => {
    releaseSubmissions = resolve;
  });
  const oneOff = { ...category, id: 'one-off', name: 'Dein Rückblick', repeatable: false };
  await page.route('**/api/v1/categories', async (route) => {
    await categoriesReady;
    await route.fulfill({ json: [category, poll, oneOff] });
  });
  await page.route('**/api/v1/submissions', async (route) => {
    await submissionsReady;
    await route.fulfill({ json: [submission] });
  });

  const categoriesRequest = page.waitForRequest((request) => request.url().endsWith('/api/v1/categories'));
  const submissionsRequest = page.waitForRequest((request) => request.url().endsWith('/api/v1/submissions'));
  const stack = page.getByRole('region', { name: 'Abstimmungen, die auf dich warten' });
  const repeatableSection = page.getByRole('region', { name: 'Wiederholbar' });
  const done = page.getByText('Alles erledigt. Danke fürs Mitmachen!');
  try {
    await page.goto('/');
    await Promise.all([categoriesRequest, submissionsRequest]);
    await expect(repeatableSection).toBeVisible();
    await expect(page.getByRole('region', { name: 'Konto' })).toBeVisible();
    await expect(stack).toHaveCount(0);
    await expect(done).toHaveCount(0);

    releaseCategories();
    await expect(page.getByRole('link', { name: new RegExp(category.name) })).toBeVisible();
    await expect(stack).toHaveCount(0);
    await expect(done).toHaveCount(0);

    releaseSubmissions();
    await expect(stack).toBeVisible();
    await expect(page.getByRole('heading', { name: poll.name })).toBeVisible();
    await expect(page.locator('.poll-stack__card.is-behind h3')).toContainText(oneOff.name);
    await expect(page.getByText('Abstimmungen werden geladen')).toHaveCount(0);
    await expect(done).toHaveCount(0);
  } finally {
    releaseCategories();
    releaseSubmissions();
  }
});

test.describe('student voting on a tablet', () => {
  test.use({ viewport: { width: 768, height: 768 }, hasTouch: true });

  const secondPoll = {
    ...poll,
    id: 'second-poll',
    name: 'Zweite Abstimmung',
    description: 'Beschreibung '.repeat(60),
    opened_at: '2026-10-20T12:00:00Z',
  };

  test.beforeEach(async ({ page }) => {
    await useFixtures(page, 'student');
    await page.route('**/api/v1/categories', (route) => route.fulfill({ json: [category, poll, secondPoll] }));
  });

  async function touchSwipe(page: Page) {
    const touch = await page.context().newCDPSession(page);
    return async (target: Locator, xOffset: number, offsets: [number, number][]) => {
      const { x, y, height } = (await target.boundingBox())!;
      const origin = { x: Math.round(x + xOffset), y: Math.round(y + height / 2) };
      await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [origin] });
      for (const [dx, dy] of offsets) {
        await touch.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [{ x: origin.x + dx, y: origin.y + dy }],
        });
      }
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };
  }

  test('swipes from the empty selection space above the ballot choices', async ({ page }) => {
    await page.goto('/');
    const card = page.getByRole('region', { name: 'Abstimmungen, die auf dich warten' }).getByRole('article');
    await expect(card.getByRole('heading', { name: poll.name })).toBeVisible();
    const emptySelection = card.locator('.ballot-selected-chips:empty');
    await expect(emptySelection).toBeVisible();
    const swipe = await touchSwipe(page);
    await swipe(emptySelection, 200, [
      [-18, -19],
      [-70, -35],
      [-140, -45],
    ]);
    await expect(card.getByRole('heading', { name: secondPoll.name })).toBeVisible();
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  });

  test('rapid alternating swipes keep the viewport fixed while the poll stack animates', async ({ page }) => {
    await page.goto('/');
    const stack = page.getByRole('region', { name: 'Abstimmungen, die auf dich warten' });
    const card = stack.getByRole('article');
    const prompt = card.getByRole('group', { name: 'Text der Abstimmung' });
    await expect(card.getByRole('heading', { name: poll.name })).toBeVisible();

    const viewport = await page.evaluateHandle(() => {
      const state = { overflow: 0, scrollX: 0, frame: 0 };
      const sample = () => {
        state.overflow = Math.max(state.overflow, document.documentElement.scrollWidth - window.innerWidth);
        state.scrollX = Math.max(state.scrollX, Math.abs(window.scrollX));
        state.frame = requestAnimationFrame(sample);
      };
      sample();
      return state;
    });
    const swipe = await touchSwipe(page);
    for (const [direction, name] of [
      [-1, secondPoll.name],
      [1, poll.name],
      [-1, secondPoll.name],
    ] as const) {
      await swipe(prompt, 200, [
        [direction * 20, 0],
        [direction * 70, 0],
        [direction * 140, 0],
      ]);
      await expect(card.getByRole('heading', { name })).toBeVisible();
    }

    expect(
      await viewport.evaluate(({ frame, overflow, scrollX }) => {
        cancelAnimationFrame(frame);
        return { overflow, scrollX };
      }),
    ).toEqual({ overflow: 0, scrollX: 0 });
  });

  test('swipes the prompt sideways while preserving vertical scroll and pull-to-submit', async ({ page }) => {
    await page.route('**/api/v1/categories/second-poll/ballot', (route) =>
      route.fulfill({ json: { option_ids: ['choice-2'], option_id: 'choice-2' } }),
    );
    await page.goto('/');
    await page.addStyleTag({ content: 'body { min-height: 200vh; }' });
    const stack = page.getByRole('region', { name: 'Abstimmungen, die auf dich warten' });
    const card = stack.getByRole('article');
    const prompt = card.getByRole('group', { name: 'Text der Abstimmung' });
    const swipe = await touchSwipe(page);

    await expect(card.getByRole('heading', { name: poll.name })).toBeVisible();
    await expect(stack.getByRole('button', { name: /Vorherige Abstimmung|Nächste Abstimmung/ })).toHaveCount(0);

    await swipe(prompt, 200, [
      [-18, -19],
      [-70, -35],
      [-140, -45],
    ]);
    await expect(card.getByRole('heading', { name: secondPoll.name })).toBeVisible();
    expect(await page.evaluate(() => window.scrollY)).toBe(0);

    await swipe(prompt, 200, [
      [2, -18],
      [8, -50],
      [12, -90],
    ]);
    await expect.poll(() => prompt.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await expect(card.getByRole('heading', { name: secondPoll.name })).toBeAttached();

    await swipe(card, 12, [
      [2, -18],
      [8, -50],
      [12, -90],
    ]);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    await expect(card.getByRole('heading', { name: secondPoll.name })).toBeVisible();
    await card.getByRole('button', { name: 'Zweite Option' }).tap();
    await expect(card.getByRole('button', { name: 'Stimme speichern' })).toBeEnabled();

    const vote = page.waitForRequest(
      (request) => request.url().endsWith('/categories/second-poll/ballot') && request.method() === 'PUT',
    );
    await swipe(card, 12, [
      [2, 18],
      [4, 65],
      [6, 125],
    ]);
    expect((await vote).postDataJSON()).toEqual({ option_ids: ['choice-2'] });
    await expect(card.getByRole('heading', { name: poll.name })).toBeVisible();
  });

  for (const [label, targetSelector, xOffset] of [
    ['question text', (card: Locator) => card.getByRole('group', { name: 'Text der Abstimmung' }), 200],
    ['selected chip', (card: Locator) => card.getByRole('button', { name: /entfernen/ }), 12],
    ['choice row', (card: Locator) => card.getByRole('button', { name: 'Zweite Option', exact: true }), 12],
  ] as const) {
    test(`pulls to submit from the ${label}`, async ({ page }) => {
      let voteCount = 0;
      await page.route('**/api/v1/categories/long-poll/ballot', (route) => {
        voteCount += 1;
        return route.fulfill({ json: { option_ids: ['choice-2'], option_id: 'choice-2' } });
      });
      await page.goto('/');
      const card = page.getByRole('region', { name: 'Abstimmungen, die auf dich warten' }).getByRole('article');
      await expect(card.getByRole('heading', { name: poll.name })).toBeVisible();
      await card.getByRole('button', { name: 'Zweite Option' }).tap();
      await expect(card.getByRole('button', { name: 'Stimme speichern' })).toBeEnabled();

      const target = targetSelector(card);
      await expect(target).toBeVisible();
      const vote = page.waitForRequest(
        (request) => request.url().endsWith('/categories/long-poll/ballot') && request.method() === 'PUT',
      );
      const swipe = await touchSwipe(page);
      await swipe(target, xOffset, [
        [2, 18],
        [4, 65],
        [6, 125],
      ]);

      expect((await vote).postDataJSON()).toEqual({ option_ids: ['choice-2'] });
      await expect(card.getByRole('heading', { name: secondPoll.name })).toBeVisible();
      expect(voteCount).toBe(1);
      await expect(page.getByRole('button', { name: /Option entfernen/ })).toHaveCount(0);
    });
  }

  test('downward swipe from a scrolled ready prompt scrolls without submitting', async ({ page }) => {
    let voteCount = 0;
    await page.route('**/api/v1/categories/long-poll/ballot', (route) => {
      voteCount += 1;
      return route.fulfill({ json: { option_ids: ['choice-2'], option_id: 'choice-2' } });
    });
    await page.goto('/');
    const card = page.getByRole('region', { name: 'Abstimmungen, die auf dich warten' }).getByRole('article');
    const prompt = card.getByRole('group', { name: 'Text der Abstimmung' });
    await card.getByRole('button', { name: 'Zweite Option', exact: true }).tap();
    await expect(card.getByRole('button', { name: 'Stimme speichern' })).toBeEnabled();
    const swipe = await touchSwipe(page);
    await swipe(prompt, 200, [
      [2, -18],
      [8, -50],
      [12, -90],
    ]);
    const scrolledBefore = await prompt.evaluate((element) => element.scrollTop);
    expect(scrolledBefore).toBeGreaterThan(0);

    await swipe(prompt, 200, [
      [2, 18],
      [4, 65],
      [6, 125],
    ]);

    await expect.poll(() => prompt.evaluate((element) => element.scrollTop)).toBeLessThan(scrolledBefore);
    expect(voteCount).toBe(0);
    await expect(card.getByRole('heading', { name: poll.name })).toBeVisible();
    await expect(card.getByRole('button', { name: 'Stimme speichern' })).toBeEnabled();
  });
});

test('choice progress fills the button without moving the card on a narrow phone', async ({ page }) => {
  await useFixtures(page, 'manager', true);
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto('/');
  const ballot = page.getByRole('region', { name: 'Abstimmungen, die auf dich warten' }).getByRole('article');
  const empty = ballot.getByRole('button', { name: '0 von 2' });
  await expect(empty).toBeDisabled();
  const startHeight = (await ballot.boundingBox())!.height;
  await ballot.getByRole('button', { name: 'Auswahl A' }).click();
  const halfway = ballot.getByRole('button', { name: '1 von 2' });
  await expect(halfway).toBeDisabled();
  await expect(halfway).toHaveCSS('--ballot-progress', '50%');
  expect((await ballot.boundingBox())!.height).toBe(startHeight);
  await ballot.getByRole('button', { name: 'Auswahl B' }).click();
  const save = ballot.getByRole('button', { name: 'Stimme speichern' });
  await expect(save).toBeEnabled();
  await expect(save).toHaveCSS('--ballot-progress', '100%');
  expect((await ballot.boundingBox())!.height).toBe(startHeight);
});

for (const role of ['student', 'manager', 'admin'] as const) {
  test(`${role} pages fit the supported viewport widths and navigation remains usable`, async ({ page }) => {
    await useFixtures(page, role);
    const path =
      role === 'student' ? '/beitraege' : role === 'manager' ? '/redaktion/beitraege' : '/verwaltung/personen';

    for (const width of widths) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(path);
      await expect(page.locator('h1')).toBeVisible();
      if (role === 'admin') await expect(page.locator('main li').first()).toBeVisible();
      else await expect(page.getByRole('link', { name: /Die außergewöhnlich lange Geschichte/ }).first()).toBeVisible();
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      const layout = await page.evaluate(() => ({
        viewport: window.innerWidth,
        document: document.documentElement.scrollWidth,
        offenders: [...document.querySelectorAll<HTMLElement>('body *')]
          .filter((element) => element.getBoundingClientRect().right > window.innerWidth + 1)
          .slice(0, 5)
          .map((element) => ({
            tag: element.tagName,
            className: element.className,
            text: element.innerText.slice(0, 40),
            right: Math.round(element.getBoundingClientRect().right),
          })),
      }));
      expect(layout.document, `document overflow: ${JSON.stringify(layout.offenders)}`).toBeLessThanOrEqual(width);
      const account = page.getByRole('region', { name: 'Konto' });
      await expect(
        account.getByRole('button', { name: /^Konto öffnen: (.* erledigt|Gerade nichts offen)$/ }),
      ).toBeInViewport();
      await expect(page.getByRole('button', { name: 'Redaktionsmenü' })).toBeVisible({ visible: role !== 'student' });
    }

    await page.setViewportSize({ width: 640, height: 360 });
    await page.goto(path);
    await expect(
      page.getByRole('region', { name: 'Konto' }).getByRole('button', { name: /^Konto öffnen:/ }),
    ).toBeInViewport();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
}

test('the Redaktion menu aligns its home tiles and section links across four columns', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await useFixtures(page, 'admin', true);

  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/redaktion');
    await page.getByRole('button', { name: 'Redaktionsmenü' }).click();
    const menu = page.getByRole('navigation', { name: 'Redaktionsmenü' });
    await expect(menu.getByRole('link', { name: 'Moderation' })).toBeVisible();
    const links = menu.locator('a.navigation-tile');
    await expect(links).toHaveCount(11);
    await expect(links.and(menu.locator('[aria-current="page"]'))).toHaveCount(1);
    const currentTile = menu.getByRole('link', { name: 'Redaktion Überblick', exact: true });
    await expect(currentTile).toHaveAttribute('aria-current', 'page');
    const currentRadius = await expectMenuOutline(currentTile, 2);
    const menuBox = (await menu.boundingBox())!;
    const currentBox = (await currentTile.boundingBox())!;
    expect(currentBox.y - 2).toBeGreaterThanOrEqual(menuBox.y);
    const home = menu.getByRole('link', { name: 'Jahrgang Startseite', exact: true });
    await page.keyboard.press('Tab');
    await home.focus();
    await expectMenuOutline(home, 3, true);
    const regularRadius = await menu
      .getByRole('link', { name: 'Aufgaben', exact: true })
      .evaluate((tile) => parseFloat(getComputedStyle(tile).borderRadius));
    const homeRadius = `${regularRadius * 2}px`;
    expect(`${currentRadius}px`).toBe(homeRadius);
    await expect(menu.getByRole('link', { name: 'Jahrgang Startseite', exact: true })).toHaveCSS(
      'border-radius',
      homeRadius,
    );
    // Recent documents and tasks can fill the scrollable area above the tile grid.
    await links.first().evaluate((tile) => tile.parentElement!.scrollIntoView({ block: 'center' }));
    const boxes = await Promise.all(
      (await links.all()).map(async (link) => {
        await expect(link).toBeInViewport({ ratio: 1 });
        return (await link.boundingBox())!;
      }),
    );
    const [studentHome, editorialHome, ...smallTiles] = boxes;
    const firstRow = smallTiles.slice(0, 4);
    const adminRow = smallTiles.slice(4);
    const rightEdge = (box: (typeof boxes)[number]) => box.x + box.width;

    expect(studentHome.y).toBeCloseTo(editorialHome.y, 0);
    expect(studentHome.height).toBeCloseTo(editorialHome.height, 0);
    expect(studentHome.height).toBeCloseTo(studentHome.width, 0);
    expect(editorialHome.height).toBeCloseTo(editorialHome.width, 0);
    expect(studentHome.x).toBeCloseTo(firstRow[0].x, 0);
    expect(rightEdge(studentHome)).toBeCloseTo(rightEdge(firstRow[1]), 0);
    expect(editorialHome.x).toBeCloseTo(firstRow[2].x, 0);
    expect(rightEdge(editorialHome)).toBeCloseTo(rightEdge(firstRow[3]), 0);
    expect(studentHome.y + studentHome.height).toBeLessThan(firstRow[0].y);
    expect(firstRow[0].y + firstRow[0].height).toBeLessThan(adminRow[0].y);
    for (const [column, tile] of firstRow.entries()) {
      const adminTile = adminRow[column];
      expect(tile.y).toBeCloseTo(firstRow[0].y, 0);
      expect(adminTile.y).toBeCloseTo(adminRow[0].y, 0);
      expect(adminTile.x).toBeCloseTo(tile.x, 0);
      expect(adminTile.width).toBeCloseTo(tile.width, 0);
      expect(adminTile.height).toBeCloseTo(tile.height, 0);
      expect(tile.height).toBeCloseTo(tile.width, 0);
    }
  }
});

test('desktop dock triggers switch directly between account and navigation', async ({ page }) => {
  await page.setViewportSize({ width: 651, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await useFixtures(page, 'admin', true);
  await page.goto('/redaktion');

  const account = page.getByRole('button', { name: /^Konto öffnen/ });
  const navigation = page.getByRole('button', { name: 'Redaktionsmenü' });

  await account.click();
  await expect(account).toHaveAttribute('aria-expanded', 'true');
  await navigation.click();
  await expect(navigation).toHaveAttribute('aria-expanded', 'true');
  await expect(account).toHaveAttribute('aria-expanded', 'false');
  await account.click();
  await expect(account).toHaveAttribute('aria-expanded', 'true');
  await expect(navigation).toHaveAttribute('aria-expanded', 'false');
  await page.keyboard.press('Escape');
  await expect(account).toHaveAttribute('aria-expanded', 'false');
  await expect(account).toBeFocused();
});

test('the account pill opens a nonmodal popover above the dock from 651px', async ({ page }) => {
  await page.setViewportSize({ width: 651, height: 360 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await useFixtures(page, 'student');
  await page.goto('/beitraege');

  const dock = page.getByRole('region', { name: 'Konto' });
  const trigger = dock.getByRole('button', { name: 'Konto öffnen: 0 von 1 erledigt' });
  const menu = page.getByRole('dialog', { name: longName });
  await trigger.click();
  await expect(menu).toBeVisible();

  const dockBox = (await dock.boundingBox())!;
  await expect
    .poll(async () => {
      const box = (await menu.boundingBox())!;
      return box.y + box.height;
    })
    .toBeLessThan(dockBox.y);
  expect((await menu.boundingBox())!.x).toBeCloseTo(dockBox.x, 0);

  await expectAccountMenuHeader(menu);

  const contributions = menu.getByRole('link', { name: 'Meine Beiträge', exact: true });
  await expect(contributions).toBeInViewport({ ratio: 1 });
  await expect(contributions).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  const menuBox = (await menu.boundingBox())!;
  const linkBox = (await contributions.boundingBox())!;
  const menuRadius = await menu.evaluate((panel) => parseFloat(getComputedStyle(panel).borderBottomLeftRadius));
  const linkRadius = await contributions.evaluate((link) => parseFloat(getComputedStyle(link).borderBottomLeftRadius));
  const menuBottom = menuBox.y + menuBox.height;
  const linkBottom = linkBox.y + linkBox.height;
  expect(linkBox.height).toBeCloseTo(56, 0);
  expect(linkRadius).toBe(28);
  expect(linkBox.x - menuBox.x).toBeCloseTo(16, 0);
  expect(menuBox.x + menuBox.width - (linkBox.x + linkBox.width)).toBeCloseTo(16, 0);
  expect(menuBottom - linkBottom).toBeCloseTo(16, 0);
  expect(linkBox.x + linkRadius).toBeCloseTo(menuBox.x + menuRadius, 0);
  expect(linkBottom - linkRadius).toBeCloseTo(menuBottom - menuRadius, 0);

  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(trigger).toBeFocused();

  await trigger.press('Enter');
  await expect(menu).toBeVisible();
  await expectMenuOutline(menu.getByRole('link', { name: 'Einstellungen' }), 2, true);
  await page.keyboard.press('Tab');
  await expectMenuOutline(menu.getByRole('button', { name: 'Abmelden' }), 2, true);
  await page.keyboard.press('Tab');
  await expect(menu.getByRole('link', { name: new RegExp(category.name) })).toBeFocused();
  await page.keyboard.press('Tab');
  await expectMenuOutline(contributions, 2, true);
  await page.getByRole('link', { name: 'AbiZeitBetrug Startseite' }).click({ position: { x: 8, y: 8 } });
  await expect(page).toHaveURL(/\/$/);
  await expect(menu).toBeHidden();
});

test('the account pill opens a bottom sheet below 651px and closes when navigating from it', async ({ page }) => {
  await page.setViewportSize({ width: 650, height: 360 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await useFixtures(page, 'student');
  await page.goto('/');

  await page.getByRole('button', { name: 'Konto öffnen: 0 von 1 erledigt' }).click();
  const menu = page.getByRole('dialog', { name: longName });
  await expect(menu).toBeVisible();
  await expect
    .poll(async () => {
      const box = (await menu.boundingBox())!;
      return box.y + box.height;
    })
    .toBeCloseTo(360, 0);
  const box = (await menu.boundingBox())!;
  expect(box.x).toBe(0);
  expect(box.width).toBe(650);

  await page.setViewportSize({ width: 320, height: 360 });
  await expect.poll(async () => (await menu.boundingBox())!.width).toBe(320);
  await expectAccountMenuHeader(menu);

  await expect(menu.getByRole('link', { name: new RegExp(category.name) })).toHaveAttribute(
    'href',
    `/sammlungen/${category.id}`,
  );
  await menu.getByRole('link', { name: 'Meine Beiträge' }).click();
  await expect(page).toHaveURL(/\/beitraege$/);
  await expect(menu).toBeHidden();
});
