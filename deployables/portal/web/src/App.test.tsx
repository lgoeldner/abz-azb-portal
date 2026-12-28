import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { App } from './App';
import type { Document } from './api';
import { kindLabel } from './ui';

const user = {
  id: 'student-1',
  name: 'Mia Beispiel',
  role: 'student',
  status: 'active' as const,
  category_ids: [],
};
const repeatable = ['idea', 'quote', 'memory', 'photo'];
const klassen = (group: HTMLElement) =>
  within(group)
    .getAllByRole('radio')
    .map((radio) => radio.closest('label')!.textContent);
// A complete Abstimmung as the API returns it; extra properties can override defaults independently by kind.
const sammlung = (id: string, name: string, kind: string, extra: Record<string, unknown> = {}) => ({
  id,
  name,
  description: '',
  kind,
  repeatable: repeatable.includes(kind),
  ongoing: true,
  closes_at: null,
  status: 'open',
  hidden: false,
  allow_self_vote: false,
  allow_phrases: false,
  options: [],
  my_option_id: null,
  my_option_ids: [],
  all_people: false,
  max_choices: 1,
  version: 1,
  created_at: '2026-10-01T00:00:00Z',
  opened_at: null,
  ballot_count: null,
  participation: null,
  ...extra,
});
const category = sammlung('memory', 'Erinnerungen', 'memory', { description: 'Was bleibt' });

it('starts provider login without fetching identities from the portal', async () => {
  const fetchMock = vi.fn(async (_input: RequestInfo | URL) =>
    Response.json({ error: { code: 'unauthorized', message: 'Bitte anmelden.' } }, { status: 401 }),
  );
  vi.stubGlobal('fetch', fetchMock);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );

  expect(await screen.findByRole('link', { name: /^Anmelden$/ })).toHaveAttribute('href', '/auth/login');
  expect(fetchMock.mock.calls.every((call) => String(call[0]) === '/api/v1/me')).toBe(true);
});

describe('disabled account', () => {
  it('shows only the appeal screen with the contact address and no app navigation', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        if (String(input).endsWith('/api/v1/me'))
          return Response.json({
            user: { ...user, status: 'disabled' },
            consent_required: false,
            contact_email: 'info@abizeitbetrug.de',
            csrf_token: 'csrf',
          });
        return Response.json({ error: { code: 'forbidden', message: 'Zugang gesperrt.' } }, { status: 403 });
      }),
    );
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/']}>
          <App />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(await screen.findByRole('heading', { level: 1, name: 'Dein Zugang ist gesperrt.' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'info@abizeitbetrug.de' })).toHaveAttribute(
      'href',
      'mailto:info@abizeitbetrug.de',
    );
    expect(screen.getByRole('button', { name: /Abmelden/ })).toBeInTheDocument();
    expect(screen.queryByRole('navigation')).toBeNull();
    expect(screen.queryByRole('link', { name: 'AbiZeitBetrug Startseite' })).toBeNull();
  });
});

describe('contribution submission', () => {
  it('keeps entered fields visible when the server rejects a stale submission', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/api/v1/me'))
        return Response.json({
          user,
          consent_required: false,
          contact_email: 'test@abizeitbetrug.de',
          csrf_token: 'csrf',
        });
      if (url.endsWith('/api/v1/categories')) return Response.json([category]);
      if (url === '/api/v1/submissions' && init?.method === 'POST')
        return Response.json({ error: { code: 'stale_version', message: 'Bitte erneut prüfen.' } }, { status: 409 });
      return Response.json([]);
    });
    vi.stubGlobal('fetch', fetchMock);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/beitraege/neu?kategorie=memory']}>
          <App />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    const text = await screen.findByLabelText('Dein Beitrag');
    fireEvent.change(text, { target: { value: 'Die letzte Freistunde\nWir waren alle dabei.' } });
    fireEvent.click(screen.getByRole('button', { name: /Beitrag einreichen/i }));

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Eine neuere Version liegt vor.'));
    expect(text).toHaveValue('Die letzte Freistunde\nWir waren alle dabei.');
  });

  it('blocks new contributions for a closed collection', async () => {
    const closed = sammlung('closed-photo', 'Fotos', 'photo', { repeatable: false, status: 'closed' });
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/api/v1/me'))
        return Response.json({
          user,
          consent_required: false,
          contact_email: 'test@abizeitbetrug.de',
          csrf_token: 'csrf',
        });
      if (url.endsWith('/api/v1/categories')) return Response.json([closed]);
      if (url === '/api/v1/submissions' && init?.method === 'POST') return Response.json({});
      return Response.json([]);
    });
    vi.stubGlobal('fetch', fetchMock);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/beitraege/neu?kategorie=closed-photo']}>
          <App />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(
      await screen.findByText('Neue Beiträge können nur in offenen Abstimmungen eingereicht werden.'),
    ).toBeInTheDocument();
    expect(screen.queryByPlaceholderText('Gib deinem Beitrag einen Namen')).toBeNull();
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false);
  });

  it('rejects an unsupported photo before creating a contribution', async () => {
    const photos = sammlung('photos', 'Fotos', 'photo');
    const fetchMock = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/api/v1/me'))
        return Response.json({
          user,
          consent_required: false,
          contact_email: 'test@abizeitbetrug.de',
          csrf_token: 'csrf',
        });
      if (url.endsWith('/api/v1/categories')) return Response.json([photos]);
      return Response.json([]);
    });
    vi.stubGlobal('fetch', fetchMock);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/beitraege/neu?kategorie=photos']}>
          <App />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    fireEvent.change(await screen.findByLabelText(/Mindestens ein Foto/), {
      target: { files: [new File(['PDF test'], 'notizen.pdf', { type: 'application/pdf' })] },
    });
    fireEvent.click(screen.getByRole('button', { name: /Fotos einreichen/i }));
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent('Bitte wähle nur JPEG-, PNG- oder WebP-Bilder aus.'),
    );
    expect(
      fetchMock.mock.calls.some(([url, init]) => String(url) === '/api/v1/submissions' && init?.method === 'POST'),
    ).toBe(false);
  });

  it('lets a student replace a rejected first photo without creating a duplicate contribution', async () => {
    const submission = {
      id: 'new-submission',
      category_id: 'photo',
      author_id: user.id,
      author_name: user.name,
      title: 'Das letzte Schulfest',
      body: 'Wir waren alle dabei.',
      context: '',
      status: 'pending',
      version: 1,
      created_at: '2026-10-23T12:00:00Z',
      updated_at: '2026-10-23T12:00:00Z',
      attachments: [],
    };
    const photoCategory = sammlung('photo', 'Fotos', 'photo', {
      repeatable: false,
      ongoing: false,
      closes_at: '2027-01-01T00:00:00Z',
    });
    let created = false;
    let successfulCreations = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/api/v1/me'))
        return Response.json({
          user,
          consent_required: false,
          contact_email: 'test@abizeitbetrug.de',
          csrf_token: 'csrf',
        });
      if (url.endsWith('/api/v1/categories')) return Response.json([photoCategory]);
      if (url === '/api/v1/submissions' && init?.method === 'POST') {
        const form = init.body as FormData;
        if (!created) {
          created = true;
          return Response.json(
            { error: { code: 'invalid_image', message: 'Das Foto ist ungültig.' } },
            { status: 400 },
          );
        }
        successfulCreations += 1;
        return Response.json(
          {
            ...submission,
            title: (form.get('file') as File).name,
            attachments: [
              {
                id: 'photo-1',
                filename: (form.get('file') as File).name,
                caption: '',
                mime_type: 'image/jpeg',
                size_bytes: 10,
                url: '/api/v1/attachments/photo-1',
                preview_url: '/api/v1/attachments/photo-1/preview',
              },
            ],
          },
          { status: 201 },
        );
      }
      if (url === '/api/v1/submissions') return Response.json(created ? [{ ...submission, attachments: [] }] : []);
      if (url === '/api/v1/submissions/new-submission') return Response.json({ ...submission, version: 2 });
      if (url.endsWith('/revisions') || url.endsWith('/corrections')) return Response.json([]);
      return Response.json([]);
    });
    vi.stubGlobal('fetch', fetchMock);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/beitraege/neu?kategorie=photo']}>
          <App />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    const photoPicker = await screen.findByLabelText(/Mindestens ein Foto/);
    fireEvent.change(photoPicker, { target: { files: [new File(['bad'], 'bad.jpg', { type: 'image/jpeg' })] } });
    fireEvent.click(screen.getByRole('button', { name: /Fotos einreichen/i }));

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Das Foto ist ungültig.'));
    expect(photoPicker).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Entfernen' }));
    fireEvent.change(photoPicker, {
      target: { files: [new File(['replacement'], 'replacement.jpg', { type: 'image/jpeg' })] },
    });
    fireEvent.click(screen.getByRole('button', { name: /Fotos einreichen/ }));

    await waitFor(() => expect(successfulCreations).toBe(1));
    const createCalls = fetchMock.mock.calls.filter(
      ([url, init]) => String(url) === '/api/v1/submissions' && init?.method === 'POST',
    );
    expect(createCalls).toHaveLength(2);
    expect((createCalls[0][1]?.body as FormData).get('idempotency_key')).toBe(
      (createCalls[1][1]?.body as FormData).get('idempotency_key'),
    );
    expect(
      fetchMock.mock.calls.filter(([url, init]) => String(url).endsWith('/attachments') && init?.method === 'POST'),
    ).toHaveLength(0);
  });
});

describe('verwaltung', () => {
  const admin = {
    id: 'admin-1',
    name: 'Test Admin',
    role: 'admin',
    status: 'active' as const,
    category_ids: [],
  };
  const student = {
    id: 'jana-1',
    name: 'Jana Jahrgang',
    role: 'student',
    status: 'active' as const,
    category_ids: [],
  };
  const waiting = {
    id: 'wait-1',
    name: 'Warte Willi',
    role: 'student',
    status: 'commissioned' as const,
    category_ids: [],
  };
  const editor = {
    id: 'mgr-1',
    name: 'Sam Redaktion',
    role: 'manager',
    status: 'active' as const,
    category_ids: ['memory'],
  };
  const everyone = [admin, student, waiting, editor];
  type Call = { url: string; method: string; body: Record<string, unknown> | undefined };
  function mount(
    path: string,
    me: Record<string, unknown> = admin,
    onWrite: (c: Call) => Response | undefined = () => undefined,
    people: () => unknown[] = () => everyone,
    categories: unknown[] = [category],
    projectManagement = false,
    projects: { areas: unknown[]; tickets: unknown[]; documents?: Document[] } = { areas: [], tickets: [] },
  ) {
    const calls: Call[] = [];
    let documents = projects.documents ?? [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input).replace('/api/v1', '');
        const method = init?.method ?? 'GET';
        if (url === '/me')
          return Response.json({
            user: me,
            project_management: projectManagement,
            consent_required: false,
            contact_email: 'test@abizeitbetrug.de',
            csrf_token: 'csrf',
          });
        if (method !== 'GET') {
          const c = { url, method, body: init?.body ? JSON.parse(String(init.body)) : undefined };
          calls.push(c);
          return onWrite(c) ?? Response.json({ id: 'new-cat' });
        }
        if (url === '/admin/users') return Response.json(people());
        if (url.endsWith('/deletion')) return Response.json({ submissions: 2, files: 4, ballots: 1 });
        if (url === '/categories') return Response.json(categories);
        if (url === '/areas') return Response.json(projects.areas);
        if (url === '/tickets') return Response.json(projects.tickets);
        if (url === '/documents') return Response.json(documents);
        if (url.startsWith('/documents/')) {
          documents = documents.map((doc) =>
            url === `/documents/${doc.id}` ? { ...doc, unseen: false, unread: false } : doc,
          );
          return Response.json(documents.find((doc) => url === `/documents/${doc.id}`));
        }
        if (url === '/admin/status')
          return Response.json({ backup_last_success: null, backup_stale: false, upload_bytes: 0 });
        return Response.json([]);
      }),
    );
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={[path]}>
          <App />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    return calls;
  }
  const openMenu = async (name: string) =>
    fireEvent.click(await screen.findByRole('button', { name: `Aktionen für ${name}` }));

  it('marks both Redaktion controls and groups their actionable links by Bereich', async () => {
    const colleague = { id: admin.id, name: admin.name };
    const reviewer = { id: editor.id, name: editor.name };
    const review = { id: 'review', title: 'Satzspiegel', status: 'review', approved: false, reviews: [] };
    mount('/beitraege', editor, undefined, undefined, undefined, true, {
      areas: [
        { id: 'layout', name: 'Layout', reviewers: [reviewer] },
        { id: 'fotos', name: 'Fotos', reviewers: [colleague] },
        { id: 'finanzen', name: 'Finanzen', reviewers: [] },
      ],
      tickets: [
        { ...review, area_id: 'layout', assignees: [colleague] },
        {
          ...review,
          id: 'photos',
          title: 'Klassenfotos',
          area_id: 'fotos',
          assignees: [reviewer],
          reviews: [{ user: colleague, verdict: 'changes', binding: true }],
        },
        {
          ...review,
          id: 'stale',
          title: 'Rückblick',
          area_id: 'layout',
          assignees: [reviewer],
          status: 'in_progress',
          updated_at: new Date(Date.now() - 8 * 86_400_000).toISOString(),
        },
        { ...review, id: 'budget', title: 'Druckkosten', area_id: 'finanzen', assignees: [colleague] },
      ],
    });

    const description = 'Neues für dich in der Redaktion';
    const switcher = within(await screen.findByRole('navigation', { name: 'Bereich wechseln' }));
    await waitFor(() =>
      expect(switcher.getByRole('link', { name: 'Redaktion' })).toHaveAccessibleDescription(description),
    );
    const grip = screen.getByRole('button', { name: 'Redaktionsmenü' });
    expect(grip).toHaveAccessibleDescription(description);
    fireEvent.click(grip);

    const queue = within(await screen.findByRole('region', { name: 'Deine nächsten Schritte' }));
    expect(
      within(queue.getByRole('region', { name: 'Layout' })).getByRole('link', { name: /Satzspiegel/ }),
    ).toHaveAttribute('href', '/tickets/review#review-heading');
    expect(
      within(queue.getByRole('region', { name: 'Layout' })).getByRole('link', { name: /Rückblick.*7 Tagen/ }),
    ).toHaveAttribute('href', '/tickets/stale');
    expect(
      within(queue.getByRole('region', { name: 'Fotos' })).getByRole('link', { name: /Änderungen gewünscht/ }),
    ).toHaveAttribute('href', '/tickets/photos#review-heading');
    expect(queue.queryByRole('region', { name: 'Finanzen' })).toBeNull();
  });

  it('reminds about first-time Protokolle and clears both dots when the last one is opened', async () => {
    const colleague = { id: admin.id, name: admin.name };
    const minutes: Document = {
      id: 'minutes',
      title: 'Protokoll der Redaktionssitzung',
      kind: 'meeting',
      body: '',
      created_by: colleague,
      updated_by: colleague,
      created_at: '2026-10-01T10:00:00Z',
      updated_at: '2026-10-02T10:00:00Z',
      version: 2,
      unread: true,
      unseen: true,
    };
    mount('/beitraege', editor, undefined, undefined, undefined, true, {
      areas: [],
      tickets: [],
      documents: [
        minutes,
        { ...minutes, id: 'edited', title: 'Altes Protokoll', unseen: false },
        { ...minutes, id: 'note', title: 'Neue Notiz', kind: 'note' },
      ],
    });

    const grip = await screen.findByRole('button', { name: 'Redaktionsmenü' });
    const mode = screen.getByRole('link', { name: 'Redaktion' });
    await waitFor(() => expect(grip).toHaveAccessibleDescription('Neues für dich in der Redaktion'));
    expect(mode).toHaveAccessibleDescription('Neues für dich in der Redaktion');
    fireEvent.click(grip);
    const protocols = within(await screen.findByRole('region', { name: 'Neue Protokolle' }));
    expect(protocols.getAllByRole('link')).toHaveLength(1);
    fireEvent.click(protocols.getByRole('link', { name: minutes.title }));
    await waitFor(() => expect(grip).not.toHaveAttribute('aria-describedby'));
    expect(mode).not.toHaveAttribute('aria-describedby');
  });

  it.each([
    ['admin', true, admin],
    ['admin', false, admin],
    ['manager', true, editor],
    ['manager', false, editor],
  ])('orders the Redaktion menu by section (%s, projects enabled: %s)', async (_role, projects, me) => {
    localStorage.clear();
    mount('/redaktion', me, undefined, undefined, undefined, projects);
    fireEvent.click(await screen.findByRole('button', { name: 'Redaktionsmenü' }));
    const menu = within(await screen.findByRole('navigation', { name: 'Redaktionsmenü' }));
    const studentHome = menu.getByRole('link', { name: /Startseite$/ });
    const editorialHome = menu.getByRole('link', { name: /Überblick$/ });
    expect(studentHome).toHaveAttribute('href', '/');
    expect(editorialHome).toHaveAttribute('href', '/redaktion');
    expect(editorialHome).toHaveAttribute('aria-current', 'page');

    const projectGroup = menu.queryByRole('group', { name: 'Projekte' });
    expect(projectGroup !== null).toBe(projects);
    const projectLinks = projectGroup ? within(projectGroup).getAllByRole('link') : [];
    expect(projectLinks.map((link) => link.getAttribute('href'))).toEqual(projects ? ['/tickets', '/dokumente'] : []);

    const content = within(menu.getByRole('group', { name: 'Inhalte' }));
    const polls = content.getByRole('link', { name: 'Alle Abstimmungen' });
    const contributions = content.getByRole('link', { name: 'Alle Beiträge' });
    expect(polls).toHaveAttribute('href', '/sammlungen');
    expect(contributions).toHaveAttribute('href', '/redaktion/beitraege');

    const adminGroup = menu.queryByRole('group', { name: 'Verwaltung' });
    expect(adminGroup !== null).toBe(me.role === 'admin');
    const adminLinks = adminGroup ? within(adminGroup).getAllByRole('link') : [];
    const adminPaths = [
      '/verwaltung/statistiken',
      '/verwaltung/personen',
      '/verwaltung/protokoll',
      ...(projects ? ['/verwaltung/bereiche'] : []),
      '/verwaltung/email',
    ];
    expect(adminLinks.map((link) => link.getAttribute('href'))).toEqual(me.role === 'admin' ? adminPaths : []);
    if (adminGroup) expect(within(adminGroup).getByRole('link', { name: 'Aktivitätsprotokoll' })).toBeVisible();
    const moderation = menu.getByRole('link', { name: 'Moderation' });
    expect(moderation).toHaveAttribute('href', '/redaktion/moderation');
    expect(menu.getAllByRole('link')).toEqual([
      studentHome,
      editorialHome,
      ...projectLinks,
      polls,
      contributions,
      ...adminLinks,
      moderation,
    ]);
    fireEvent.click(polls);
    await waitFor(() => expect(screen.queryByRole('navigation', { name: 'Redaktionsmenü' })).toBeNull());
    expect(await screen.findByRole('button', { name: 'Neue Abstimmung' })).toBeVisible();
  });

  it('points to the settings after an email login until the hint is closed', async () => {
    localStorage.clear();
    localStorage.setItem('abizeit-settings-hint', '1');
    mount('/', student);
    const konto = await screen.findByRole('region', { name: 'Konto' });
    expect(within(konto).getByRole('heading', { name: 'Schneller anmelden' })).toBeVisible();
    expect(within(konto).getByRole('status')).toHaveTextContent('Mit Fingerabdruck oder Face ID anmelden.');
    fireEvent.click(within(konto).getByRole('button', { name: 'Hinweis schließen' }));
    expect(within(konto).queryByRole('status')).toBeNull();
    expect(localStorage.getItem('abizeit-settings-hint')).toBeNull();
    cleanup();
    localStorage.setItem('abizeit-settings-hint', '1');
    mount('/', student);
    const accountDock = await screen.findByRole('region', { name: 'Konto' });
    fireEvent.click(within(accountDock).getByRole('button', { name: /^Konto öffnen:/ }));
    const accountSheet = await screen.findByRole('dialog', { name: student.name });
    expect(accountDock.querySelector('[role="status"]')).toBeInTheDocument();
    fireEvent.click(within(accountSheet).getByRole('link', { name: 'Einstellungen' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Einstellungen' })).toBeInTheDocument();
    expect(localStorage.getItem('abizeit-settings-hint')).toBeNull();
  });

  it('opens settings directly from the login hint and dismisses it', async () => {
    localStorage.setItem('abizeit-settings-hint', '1');
    mount('/', student);
    const konto = await screen.findByRole('region', { name: 'Konto' });
    fireEvent.click(within(konto).getByRole('link', { name: 'Zu den Einstellungen' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Einstellungen' })).toBeVisible();
    expect(within(konto).queryByRole('status')).toBeNull();
    expect(localStorage.getItem('abizeit-settings-hint')).toBeNull();
  });

  it('opens one account sheet with settings, logout and own contributions while counting only open one-off work', async () => {
    mount('/', student, undefined, undefined, [
      sammlung('voted', 'Wer wird Lehrer?', 'person', { my_option_id: 'x' }),
      sammlung('todo', 'Wer kommt zu spät?', 'person'),
      sammlung('again', 'Lieblingswort', 'words', { repeatable: true }),
      sammlung('gone', 'Alte Wahl', 'person', { status: 'closed' }),
      category,
    ]);
    const konto = await screen.findByRole('region', { name: 'Konto' });
    const trigger = await within(konto).findByRole('button', { name: 'Konto öffnen: 1 von 2 erledigt' });
    expect(within(konto).getAllByRole('button')).toEqual([trigger]);
    fireEvent.click(trigger);
    const sheet = await screen.findByRole('dialog', { name: student.name });
    expect(within(sheet).getByRole('link', { name: 'Einstellungen' })).toHaveAttribute('href', '/einstellungen');
    expect(within(sheet).getByRole('button', { name: 'Abmelden' })).toBeInTheDocument();
    expect(within(sheet).getByRole('heading', { name: 'Deine Beiträge' })).toBeInTheDocument();
    expect(await within(sheet).findByText('Noch nichts abgegeben.')).toBeInTheDocument();
    expect(within(sheet).queryByRole('link', { name: /Wer kommt zu spät/ })).toBeNull();
    expect(within(sheet).getByRole('link', { name: 'Meine Beiträge' })).toHaveAttribute('href', '/beitraege');
    fireEvent.click(within(sheet).getByRole('button', { name: 'Schließen' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    fireEvent.click(trigger);
    fireEvent.click(await screen.findByRole('link', { name: 'Einstellungen' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Einstellungen' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('never shows the ring as complete before the lists have loaded', async () => {
    mount('/', student);
    expect(await screen.findByRole('button', { name: 'Konto öffnen: Deine Beiträge' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /erledigt|nichts offen/ })).toBeNull();
    // memory is repeatable, so nothing counts once loaded
    expect(await screen.findByRole('button', { name: 'Konto öffnen: Gerade nichts offen' })).toBeInTheDocument();
  });

  it('offers the Redaktion menu to editors on every page, but never to students', async () => {
    mount('/', student);
    await screen.findByRole('region', { name: 'Konto' });
    expect(screen.queryByRole('button', { name: 'Redaktionsmenü' })).toBeNull();
    cleanup();
    mount('/', editor);
    const mode = await screen.findByRole('navigation', { name: 'Bereich wechseln' });
    expect(within(mode).getByRole('link', { name: 'Jahrgang' })).toHaveAttribute('aria-current', 'page');
    fireEvent.click(within(mode).getByRole('link', { name: 'Redaktion' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Redaktion' })).toBeInTheDocument();
    const redaktionMode = screen.getByRole('navigation', { name: 'Bereich wechseln' });
    expect(within(redaktionMode).getByRole('link', { name: 'Redaktion' })).toHaveAttribute('aria-current', 'page');
    fireEvent.click(within(redaktionMode).getByRole('link', { name: 'Jahrgang' }));
    const go = async (name: string | RegExp) => {
      fireEvent.click(await screen.findByRole('button', { name: 'Redaktionsmenü' }));
      const menu = await screen.findByRole('navigation', { name: 'Redaktionsmenü' });
      fireEvent.click(within(menu).getByRole('link', { name }));
      await waitFor(() => expect(screen.queryByRole('navigation', { name: 'Redaktionsmenü' })).toBeNull());
    };
    await go('Alle Abstimmungen');
    expect(await screen.findByRole('heading', { level: 1, name: 'Abstimmungen' })).toBeInTheDocument();
    expect(document.querySelector('[data-workspace="redaktion"]')).toBeInTheDocument();
    // The mode switch is global: on an editorial page the Redaktion side is the active one.
    expect(
      within(screen.getByRole('navigation', { name: 'Bereich wechseln' })).getByRole('link', { name: 'Redaktion' }),
    ).toHaveAttribute('aria-current', 'page');
    await go(/Startseite$/);
    expect(await screen.findByRole('heading', { level: 1, name: 'Jahrgang' })).toBeInTheDocument();
    expect(document.querySelector('[data-workspace]')).toBeNull();
  });

  it.each([
    ['student', student],
    ['manager', editor],
    ['admin', admin],
  ])('shows the settings in the same default style to everyone (%s)', async (_role, me) => {
    mount('/einstellungen', me);
    await screen.findByRole('region', { name: 'Konto' });
    expect(document.querySelector('[data-workspace]')).toBeNull();
  });

  it.each(['/redaktion', '/sammlungen', '/redaktion/sammlungen/memory'])(
    'redirects students from the editorial page %s to the start page',
    async (path) => {
      mount(path, student);
      expect(await screen.findByRole('heading', { level: 1, name: 'Jahrgang' })).toBeInTheDocument();
      expect(screen.queryByRole('navigation', { name: 'Bereich wechseln' })).toBeNull();
      expect(document.querySelector('[data-workspace]')).toBeNull();
    },
  );

  it('keeps grants another admin added after the list loaded when changing a role', async () => {
    let server = everyone;
    const calls = mount('/verwaltung/personen', admin, undefined, () => server);
    await openMenu('Sam Redaktion');
    server = everyone.map((u) => (u.id === editor.id ? { ...editor, category_ids: ['memory', 'quotes'] } : u));
    fireEvent.click(screen.getByRole('menuitem', { name: /Rolle ändern/ }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Administration' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Bestätigen' }));
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0].body).toEqual({
      name: 'Sam Redaktion',
      role: 'admin',
      status: 'active' as const,
      category_ids: ['memory', 'quotes'],
    });
  });

  it('changes a role only after confirmation', async () => {
    const calls = mount('/verwaltung/personen');
    await openMenu('Jana Jahrgang');
    fireEvent.click(screen.getByRole('menuitem', { name: /Rolle ändern/ }));
    expect(screen.getByRole('menuitemradio', { name: 'Jahrgang' })).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Redaktion' }));
    const dialog = await screen.findByRole('dialog', { name: 'Jana Jahrgang wird zu Redaktion?' });
    expect(calls).toHaveLength(0);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Abbrechen' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(calls).toHaveLength(0);

    await openMenu('Jana Jahrgang');
    fireEvent.click(screen.getByRole('menuitem', { name: /Rolle ändern/ }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Redaktion' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Bestätigen' }));
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toEqual({
      url: '/admin/users/jana-1',
      method: 'PATCH',
      body: { name: 'Jana Jahrgang', role: 'manager', status: 'active' as const, category_ids: [] },
    });
  });

  it('shows what a delete removes, deletes only after confirmation and shows the server error in the dialog', async () => {
    const calls = mount('/verwaltung/personen', admin, () =>
      Response.json({ error: { code: 'backup_running', message: 'Sicherung läuft.' } }, { status: 409 }),
    );
    await openMenu('Warte Willi');
    fireEvent.click(screen.getByRole('menuitem', { name: 'Löschen' }));
    const dialog = await screen.findByRole('dialog', { name: 'Warte Willi löschen?' });
    expect(await within(dialog).findByText(/2 Beiträge, 4 Dateien und 1 eigene Stimme werden gelöscht/)).toBeVisible();
    expect(dialog).toHaveTextContent('Gelöschte Person');
    expect(calls).toHaveLength(0);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Löschen' }));
    await waitFor(() => expect(calls).toEqual([{ url: '/admin/users/wait-1', method: 'DELETE', body: undefined }]));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Sicherung läuft.');
  });

  it('offers no delete for active people, only a hint to block first', async () => {
    mount('/verwaltung/personen');
    await openMenu('Jana Jahrgang');
    expect(screen.queryByRole('menuitem', { name: 'Löschen' })).toBeNull();
    expect(screen.getByRole('menu', { name: 'Aktionen für Jana Jahrgang' })).toHaveTextContent(
      'Zum Löschen erst sperren',
    );
  });

  it('activates a commissioned person only after confirmation, naming the invitation mail', async () => {
    const calls = mount('/verwaltung/personen');
    await openMenu('Warte Willi');
    fireEvent.click(screen.getByRole('menuitem', { name: 'Freischalten' }));
    const dialog = await screen.findByRole('dialog', { name: 'Warte Willi freischalten?' });
    expect(dialog).toHaveTextContent('Einladung per E-Mail');
    expect(calls).toHaveLength(0);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Freischalten' }));
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toEqual({
      url: '/admin/users/wait-1',
      method: 'PATCH',
      body: { name: 'Warte Willi', role: 'student', status: 'active', category_ids: [] },
    });
  });

  it('filters people by Vorbereitet and Gesperrt', async () => {
    mount('/verwaltung/personen', admin, undefined, () => [
      ...everyone,
      { ...student, id: 'off-1', name: 'Gesperrt Gabi', status: 'disabled' },
    ]);
    const filter = await screen.findByRole('group', { name: 'Personen filtern' });
    expect(within(filter).queryByRole('button', { name: /Wartet auf Freigabe/ })).toBeNull();
    fireEvent.click(within(filter).getByRole('button', { name: /^Vorbereitet/ }));
    expect(screen.getByText('Warte Willi')).toBeInTheDocument();
    expect(screen.queryByText('Gesperrt Gabi')).toBeNull();
    fireEvent.click(within(filter).getByRole('button', { name: /^Gesperrt/ }));
    expect(screen.getByText('Gesperrt Gabi')).toBeInTheDocument();
    expect(screen.queryByText('Warte Willi')).toBeNull();
  });

  it('unblocks a disabled person without any mail wording, then offers Löschen', async () => {
    const off = { ...student, id: 'off-1', name: 'Gesperrt Gabi', status: 'disabled' as const };
    const calls = mount('/verwaltung/personen', admin, undefined, () => [...everyone, off]);
    await openMenu('Gesperrt Gabi');
    expect(screen.getByRole('menuitem', { name: 'Löschen' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Wieder freigeben' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('keine E-Mail');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Wieder freigeben' }));
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toMatchObject({ url: '/admin/users/off-1', method: 'PATCH', body: { status: 'active' } });
  });

  it('blocks access only after confirmation and never offers it for the own account', async () => {
    const calls = mount('/verwaltung/personen');
    await openMenu('Test Admin');
    expect(screen.queryByRole('menuitem', { name: 'Sperren' })).toBeNull();
    fireEvent.keyDown(document, { key: 'Escape' });
    await openMenu('Sam Redaktion');
    fireEvent.click(screen.getByRole('menuitem', { name: 'Sperren' }));
    const dialog = await screen.findByRole('dialog', { name: 'Zugang von Sam Redaktion sperren?' });
    expect(calls).toHaveLength(0);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Sperren' }));
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toEqual({
      url: '/admin/users/mgr-1',
      method: 'PATCH',
      body: {
        name: 'Sam Redaktion',
        role: 'manager',
        status: 'disabled' as const,
        category_ids: ['memory'],
      },
    });
  });

  it('grants a new category to a manager with the full user payload', async () => {
    const calls = mount('/sammlungen');
    fireEvent.click(await screen.findByRole('button', { name: /Neue Abstimmung/ }));
    fireEvent.change(await screen.findByLabelText('Name'), { target: { value: 'Neu' } });
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Sam Redaktion' }));
    fireEvent.click(screen.getByRole('button', { name: 'Abstimmung speichern' }));
    await waitFor(() => expect(calls).toHaveLength(2));
    expect(calls[0]).toMatchObject({ url: '/categories', method: 'POST' });
    expect(calls[1]).toEqual({
      url: '/admin/users/mgr-1',
      method: 'PATCH',
      body: {
        name: 'Sam Redaktion',
        role: 'manager',
        status: 'active' as const,
        category_ids: ['memory', 'new-cat'],
      },
    });
  });

  it('does not carry unsaved grant changes over to another Abstimmung', async () => {
    const quotes = sammlung('quotes', 'Zitate', 'quote');
    const photos = sammlung('photos', 'Fotos', 'photo');
    const calls = mount('/redaktion/sammlungen/quotes', admin, undefined, undefined, [category, quotes, photos]);
    fireEvent.click(await screen.findByRole('button', { name: 'Abstimmung bearbeiten' }));
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Sam Redaktion' }));
    expect(screen.getByRole('checkbox', { name: 'Sam Redaktion' })).toBeChecked();
    fireEvent.click(screen.getByRole('link', { name: '← Abstimmungen' }));
    const photoLinks = await within(screen.getByRole('main')).findAllByRole('link', { name: /Fotos/ });
    fireEvent.click(photoLinks.find((a) => a.getAttribute('href') === '/redaktion/sammlungen/photos')!);
    fireEvent.click(await screen.findByRole('button', { name: 'Abstimmung bearbeiten' }));
    await waitFor(() => expect(screen.getByLabelText('Name')).toHaveValue('Fotos'));
    expect(screen.getByRole('checkbox', { name: 'Sam Redaktion' })).not.toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: 'Abstimmung speichern' }));
    await waitFor(() => expect(calls.some((c) => c.url === '/categories/photos')).toBe(true));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Abstimmung speichern' })).toBeNull());
    expect(calls.filter((c) => c.url.startsWith('/admin/users'))).toEqual([]);
  });

  it('merges grants into the current server state and retries a failed save without a second Abstimmung', async () => {
    let server = { ...editor, category_ids: ['memory'] };
    let failGrant = true;
    const calls = mount(
      '/sammlungen',
      admin,
      (c) => {
        if (c.url === '/admin/users/mgr-1') {
          if (failGrant) {
            failGrant = false;
            return Response.json(
              { error: { code: 'unavailable', message: 'Kurz nicht erreichbar.' } },
              { status: 503 },
            );
          }
          server = { ...server, ...(c.body as object) };
        }
        return undefined;
      },
      () => [admin, server],
    );
    fireEvent.click(await screen.findByRole('button', { name: /Neue Abstimmung/ }));
    fireEvent.change(await screen.findByLabelText('Name'), { target: { value: 'Neu' } });
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Sam Redaktion' }));
    // Another admin grants a further Abstimmung while this form is open.
    server = { ...server, category_ids: ['memory', 'quotes'] };
    fireEvent.click(screen.getByRole('button', { name: 'Abstimmung speichern' }));
    expect(await screen.findByText('Kurz nicht erreichbar.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Abstimmung speichern' }));
    await waitFor(() => expect(server.category_ids).toEqual(['memory', 'quotes', 'new-cat']));
    expect(calls.filter((c) => c.url === '/categories' && c.method === 'POST')).toHaveLength(1);
  });

  it.each(['open', 'closed'])(
    'lets admins change grants on a %s ballot without changing its definition',
    async (status) => {
      const ballot = sammlung('ballot', 'Motto', 'proposal', { status });
      const calls = mount('/redaktion/sammlungen/ballot', admin, undefined, undefined, [ballot]);
      fireEvent.click(await screen.findByRole('button', { name: 'Berechtigungen bearbeiten' }));
      expect(screen.queryByLabelText('Name')).toBeNull();
      expect(screen.queryByRole('button', { name: 'Definition bearbeiten' })).toBeNull();
      fireEvent.click(await screen.findByRole('checkbox', { name: 'Sam Redaktion' }));
      fireEvent.click(screen.getByRole('button', { name: 'Berechtigungen speichern' }));
      await waitFor(() => expect(calls).toHaveLength(1));
      expect(calls[0]).toMatchObject({
        url: '/admin/users/mgr-1',
        method: 'PATCH',
        body: { category_ids: ['memory', 'ballot'] },
      });
    },
  );
});

describe('student start page', () => {
  const now = Date.now();
  const iso = (daysAgo: number) => new Date(now - daysAgo * 86_400_000).toISOString();
  const fixed = [category, sammlung('quotes', 'Zitate für den Jahrgang', 'quote', { description: 'Sprüche' })];
  const poll = (id: string, name: string, extra: Record<string, unknown> = {}) =>
    sammlung(id, name, 'proposal', {
      description: 'Beschreibung',
      options: [
        { id: `${id}-a`, label: 'A' },
        { id: `${id}-b`, label: 'B' },
      ],
      created_at: iso(10),
      opened_at: iso(3),
      ...extra,
    });
  const submission = (id: string, categoryId: string, authorId: string, status = 'pending') => ({
    id,
    category_id: categoryId,
    author_id: authorId,
    author_name: 'Wer',
    title: `Beitrag ${id}`,
    body: 'x',
    context: '',
    status,
    version: 1,
    created_at: iso(1),
    updated_at: iso(1),
    attachments: [],
  });
  function mount(
    who: Record<string, unknown>,
    data: { polls: unknown[]; submissions: unknown[] | 'error' | 'pending' },
    path = '/',
  ) {
    localStorage.clear();
    const urls: string[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      urls.push(url);
      if (url.endsWith('/api/v1/me'))
        return Response.json({
          user: who,
          consent_required: false,
          contact_email: 'test@abizeitbetrug.de',
          csrf_token: 'csrf',
        });
      if (url.endsWith('/api/v1/categories')) return Response.json([...fixed, ...data.polls]);
      if (url.endsWith('/api/v1/submissions')) {
        if (data.submissions === 'pending') return new Promise<Response>(() => {});
        if (data.submissions === 'error')
          return Response.json({ error: { message: 'Beiträge fehlen.' } }, { status: 500 });
        return Response.json(data.submissions);
      }
      return Response.json([]);
    });
    vi.stubGlobal('fetch', fetchMock);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={[path]}>
          <App />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    return urls;
  }

  it('removes a one-off contribution task from home after the student submits', async () => {
    const oneOffPhoto = sammlung('photo-once', 'Einmalfoto', 'photo', { repeatable: false });
    mount(user, {
      polls: [oneOffPhoto],
      submissions: [submission('photo-own', 'photo-once', user.id)],
    });

    const stack = await screen.findByRole('region', { name: 'Abstimmungen, die auf dich warten' });
    expect(within(stack).getByText('Alles erledigt. Danke fürs Mitmachen!')).toBeInTheDocument();
    const main = within(screen.getByRole('main'));
    expect(await main.findByRole('region', { name: 'Wiederholbar' })).toBeInTheDocument();
    expect(main.queryByText('Jetzt dran')).toBeNull();
    expect(main.queryByText('Hey Mia.')).toBeNull();
    expect(main.getByRole('heading', { name: 'Jahrgang' })).toBeInTheDocument();
    expect(within(stack).queryByText('Einmalfoto')).toBeNull();
    expect(main.getByRole('heading', { name: 'Zitate für den Jahrgang' })).toBeInTheDocument();
    expect(main.queryByText('Zitate', { exact: true })).toBeNull();
  });

  it.each(['/einstellungen', '/beitraege', '/sammlungen', '/tickets'])(
    'shows the mode switch to editors on %s, following the page theme',
    async (path) => {
      mount({ ...user, role: 'manager' }, { polls: [], submissions: [] }, path);
      const switcher = await screen.findByRole('navigation', { name: 'Bereich wechseln' });
      const editorialPage = path === '/sammlungen' || path === '/tickets';
      expect(within(switcher).getByRole('link', { name: editorialPage ? 'Redaktion' : 'Jahrgang' })).toHaveAttribute(
        'aria-current',
        'page',
      );
      expect(
        within(switcher).getByRole('link', { name: editorialPage ? 'Jahrgang' : 'Redaktion' }),
      ).not.toHaveAttribute('aria-current');
    },
  );

  it('never shows the mode switch to students, on the start page or elsewhere', async () => {
    mount(user, { polls: [], submissions: [] }, '/beitraege');
    await screen.findByRole('region', { name: 'Konto' });
    expect(screen.queryByRole('navigation', { name: 'Bereich wechseln' })).toBeNull();
  });

  it('links the logo to the student home from the Redaktion', async () => {
    mount({ ...user, role: 'manager' }, { polls: [], submissions: [] }, '/redaktion');
    expect(await screen.findByRole('link', { name: 'AbiZeitBetrug Startseite' })).toHaveAttribute('href', '/');
  });

  it('opens a repeatable collection from the student home straight in its form', async () => {
    mount(user, { polls: [sammlung('again', 'Lieblingszitat', 'quote', { repeatable: true })], submissions: [] });
    const card = await screen.findByRole('link', { name: /Lieblingszitat/ });
    expect(card).toHaveAttribute('href', '/beitraege/neu?kategorie=again');
  });

  it('shows the mode switch on the editorial home in the selected state', async () => {
    mount({ ...user, role: 'manager' }, { polls: [], submissions: [] }, '/redaktion');
    const switcher = await screen.findByRole('navigation', { name: 'Bereich wechseln' });
    expect(within(switcher).getByRole('link', { name: 'Redaktion' })).toHaveAttribute('aria-current', 'page');
    expect(within(switcher).getByRole('link', { name: 'Jahrgang' })).toHaveAttribute('href', '/');
  });

  it('treats multi-selection and saved-word ballots as submitted without a legacy single-option field', async () => {
    mount(user, {
      polls: [
        poll('multi', 'Mehrfachwahl', { my_option_ids: ['multi-a'], my_option_id: null }),
        poll('words', 'Wortwolke', { kind: 'words', options: [], my_option_ids: [], my_words: ['feier'] }),
      ],
      submissions: [],
    });
    const stack = await screen.findByRole('region', { name: 'Abstimmungen, die auf dich warten' });
    expect(within(stack).getByText('Alles erledigt. Danke fürs Mitmachen!')).toBeInTheDocument();
    const main = screen.getByRole('main');
    expect(within(main).queryByRole('heading', { name: 'Mehrfachwahl' })).toBeNull();
    expect(within(main).queryByRole('heading', { name: 'Wortwolke' })).toBeNull();
  });
});

describe('sammlungen', () => {
  const manager = {
    id: 'mgr-1',
    name: 'Sam Redaktion',
    role: 'manager',
    status: 'active' as const,
    category_ids: [],
  };
  const motto = sammlung('motto', 'Abimotto', 'proposal', {
    status: 'open',
    hidden: false,
    ongoing: false,
    options: [
      { id: 'o1', label: 'Eins' },
      { id: 'o2', label: 'Zwei' },
    ],
    opened_at: '2026-10-02T00:00:00Z',
  });
  const old = sammlung('alt', 'Altlast', 'person', {
    status: 'closed',
    ongoing: false,
    options: [
      { id: 'x', label: 'X' },
      { id: 'y', label: 'Y' },
    ],
  });
  const draft = sammlung('entwurf', 'Geheimer Entwurf', 'proposal', {
    status: 'draft',
    ongoing: false,
    options: [
      { id: 'd1', label: 'D1' },
      { id: 'd2', label: 'D2' },
    ],
  });
  const quotes = sammlung('quotes', 'Zitate', 'quote', { description: 'Sprüche' });
  const all = [category, quotes, motto, old, draft];
  type Call = { url: string; method: string; body: Record<string, unknown> | undefined };
  function mount(path: string, me: Record<string, unknown> = user, list: unknown[] = all) {
    localStorage.clear();
    const calls: Call[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input).replace('/api/v1', '');
        const method = init?.method ?? 'GET';
        if (url === '/me')
          return Response.json({
            user: me,
            consent_required: false,
            contact_email: 'test@abizeitbetrug.de',
            csrf_token: 'csrf',
          });
        if (method !== 'GET') {
          const c = { url, method, body: init?.body ? JSON.parse(String(init.body)) : undefined };
          calls.push(c);
          return Response.json({ ...(c.body ?? {}), id: 'new-cat', version: 2, option_id: c.body?.option_id });
        }
        if (url === '/categories')
          return Response.json(
            list.filter((c) => me.role !== 'student' || (c as { status: string }).status !== 'draft'),
          );
        if (url === '/roster')
          return Response.json([
            { id: 'u1', name: 'Anna' },
            { id: 'u2', name: 'Ben' },
          ]);
        if (url.startsWith('/submissions'))
          return Response.json([
            {
              id: 's1',
              category_id: 'memory',
              author_id: me.id,
              author_name: 'Wer',
              title: 'Mein Beitrag',
              body: '',
              context: '',
              status: 'pending',
              version: 1,
              created_at: '2026-10-01T00:00:00Z',
              updated_at: '2026-10-01T00:00:00Z',
              attachments: [],
            },
          ]);
        return Response.json([]);
      }),
    );
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={[path]}>
          <App />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    return calls;
  }

  it('renders the ballot flow for a single-answer Abstimmung and saves the vote', async () => {
    const calls = mount('/sammlungen/motto');
    expect(await screen.findByRole('heading', { level: 1, name: 'Abstimmen' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Zwei' }));
    fireEvent.click(screen.getByRole('button', { name: /Stimme speichern/ }));
    await waitFor(() =>
      expect(calls).toEqual([{ url: '/categories/motto/ballot', method: 'PUT', body: { option_ids: ['o2'] } }]),
    );
    expect(screen.queryByRole('button', { name: /Beiträge prüfen/ })).toBeNull();
  });

  it('opens a draft with the current version', async () => {
    const calls = mount('/redaktion/sammlungen/entwurf', { ...manager, category_ids: ['entwurf'] });
    fireEvent.click(await screen.findByRole('button', { name: 'Abstimmung veröffentlichen' }));
    const confirmation = await screen.findByRole('alertdialog', { name: 'Abstimmung veröffentlichen?' });
    expect(calls).toEqual([]);
    fireEvent.click(within(confirmation).getByRole('button', { name: 'Veröffentlichen' }));
    await waitFor(() =>
      expect(calls).toEqual([
        { url: '/categories/entwurf/status', method: 'POST', body: { version: 1, status: 'open' } },
      ]),
    );
  });

  it('offers all eight classes to managers and creates a choice poll', async () => {
    const calls = mount('/sammlungen?neu', manager);
    const klasse = await screen.findByRole('group', { name: 'Klasse' });
    expect(klassen(klasse)).toEqual([
      'Ideen',
      'Zitate',
      'Erinnerungen',
      'Fotos',
      'Steckbrief',
      'Personenwahl',
      'Auswahl',
      'Wortwolke',
    ]);
    fireEvent.click(screen.getByRole('radio', { name: kindLabel['proposal'] }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Neues Motto' } });
    for (const option of ['A', 'B']) {
      fireEvent.change(screen.getByLabelText('Antwortoption hinzufügen'), { target: { value: option } });
      fireEvent.click(screen.getByRole('button', { name: 'Hinzufügen' }));
    }
    expect(screen.queryByLabelText(/eigene Person/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Abstimmung veröffentlichen' }));
    let confirmation = await screen.findByRole('alertdialog', { name: 'Abstimmung veröffentlichen?' });
    expect(within(confirmation).getByText(/erscheint im Jahrgang/)).toBeInTheDocument();
    fireEvent.click(within(confirmation).getByRole('button', { name: 'Abbrechen' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(calls).toEqual([]);
    expect(screen.getByLabelText('Name')).toHaveValue('Neues Motto');
    fireEvent.click(screen.getByRole('button', { name: 'Abstimmung veröffentlichen' }));
    confirmation = await screen.findByRole('alertdialog', { name: 'Abstimmung veröffentlichen?' });
    fireEvent.click(within(confirmation).getByRole('button', { name: 'Veröffentlichen' }));
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toEqual({
      url: '/categories',
      method: 'POST',
      body: {
        name: 'Neues Motto',
        description: '',
        kind: 'proposal',
        repeatable: false,
        ongoing: true,
        closes_at: null,
        all_people: false,
        max_choices: 1,
        allow_self_vote: false,
        publish: true,
        options: [{ label: 'A' }, { label: 'B' }],
      },
    });
  });
});
