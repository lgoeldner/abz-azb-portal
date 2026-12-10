import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { Category, Me, WordEntry } from './api';
import { Sammlungen, SammlungDetail } from './sammlungen';
import { Session, kindLabel, type Kind } from './ui';

const student: Me['user'] = {
  id: 'student-1',
  name: 'Mia Beispiel',
  role: 'student',
  status: 'active' as const,
  category_ids: [],
  created_at: '2026-09-01T00:00:00Z',
};
const admin: Me['user'] = { ...student, id: 'admin-1', name: 'Ada Admin', role: 'admin' };
const assignedManager: Me['user'] = { ...student, id: 'manager-1', role: 'manager', category_ids: ['person-poll'] };
const roster = [
  { id: 'user-alice', name: 'Alice Beispiel' },
  { id: 'user-bob', name: 'Bob Beispiel' },
  { id: 'user-cara', name: 'Cara Beispiel' },
  ...['Anna Berg', 'Elias Koch', 'Lina Schulz', 'Noah Braun', 'Emma Wolf', 'Paul Lang', 'Clara Maier'].map((name) => ({
    id: name,
    name,
  })),
];

function personPoll(overrides: Partial<Category> = {}): Category {
  return {
    id: 'person-poll',
    name: 'Abimotto-Team',
    description: '',
    kind: 'person',
    repeatable: false,
    ongoing: true,
    closes_at: null,
    status: 'open',
    hidden: false,
    allow_self_vote: false,
    allow_phrases: false,
    duo: false,
    exact_choices: false,
    options: [
      { id: 'self', label: 'Mia Beispiel', user_id: student.id },
      { id: 'alice', label: 'Alice Beispiel', user_id: 'user-alice' },
      { id: 'bob', label: 'Bob Beispiel', user_id: 'user-bob' },
      { id: 'cara', label: 'Cara Beispiel', user_id: 'user-cara' },
    ],
    my_option_id: null,
    my_option_ids: [],
    all_people: false,
    max_choices: 2,
    version: 1,
    created_at: '2026-10-01T00:00:00Z',
    opened_at: '2026-10-02T00:00:00Z',
    ballot_count: null,
    participation: null,
    ...overrides,
  };
}

function wordsPoll(overrides: Partial<Category> = {}): Category {
  return personPoll({
    id: 'words-poll',
    name: 'Wörter fürs Motto',
    kind: 'words',
    options: [],
    max_choices: 3,
    my_words: [],
    ...overrides,
  });
}

function installApi(
  initial: Category[] = [],
  auditRows: unknown[] = [],
  options: { wordEntries?: WordEntry[]; ballotError?: boolean; results?: unknown[] } = {},
) {
  let categories = [...initial];
  let wordEntries = [...(options.wordEntries ?? [])];
  const writes: { path: string; method: string; body: Record<string, unknown> }[] = [];
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), window.location.origin);
    const path = url.pathname.replace('/api/v1', '');
    const method = init?.method ?? 'GET';
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : undefined;

    if (path === '/categories' && method === 'GET') return Response.json(categories);
    if (path === '/roster') return Response.json(roster);
    if (path === '/categories' && method === 'POST') {
      writes.push({ path, method, body: body ?? {} });
      const created: Category = {
        id: 'created-person-poll',
        name: String(body?.name ?? ''),
        description: String(body?.description ?? ''),
        kind: (body?.kind as Category['kind']) ?? 'person',
        repeatable: false,
        ongoing: true,
        closes_at: null,
        status: body?.publish ? 'open' : 'draft',
        hidden: false,
        allow_self_vote: false,
        allow_phrases: body?.allow_phrases === true,
        duo: body?.duo === true,
        exact_choices: body?.exact_choices === true,
        options: (body?.options as Category['options'] | undefined) ?? [],
        my_option_id: null,
        my_option_ids: [],
        my_words: [],
        all_people: body?.all_people === true,
        max_choices: Number(body?.max_choices ?? 1),
        version: 1,
        created_at: '2026-10-25T00:00:00Z',
        opened_at: body?.publish ? '2026-10-25T00:00:00Z' : null,
        ballot_count: null,
        participation: null,
      } as Category;
      categories = [...categories, created];
      return Response.json(created, { status: 201 });
    }
    if (path.startsWith('/categories/') && method === 'PATCH') {
      writes.push({ path, method, body: body ?? {} });
      const categoryId = path.split('/')[2];
      const updated = categories.find((category) => category.id === categoryId);
      const next = { ...updated, ...body, version: Number(body?.version ?? 1) + 1 } as Category;
      categories = categories.map((category) => (category.id === categoryId ? next : category));
      return Response.json(next);
    }
    if (path.endsWith('/status') && method === 'POST') {
      writes.push({ path, method, body: body ?? {} });
      const categoryId = path.split('/')[2];
      const updated = categories.find((category) => category.id === categoryId);
      if (!updated) return Response.json({ error: { message: 'Not found' } }, { status: 404 });
      const next = { ...updated, ...body, version: updated.version + 1 } as Category;
      categories = categories.map((category) => (category.id === categoryId ? next : category));
      return Response.json(next);
    }
    if (path.startsWith('/categories/') && method === 'DELETE') {
      writes.push({ path, method, body: body ?? {} });
      const categoryId = path.split('/')[2];
      categories = categories.filter((category) => category.id !== categoryId);
      return new Response(null, { status: 204 });
    }
    if (path.endsWith('/words') && method === 'GET') return Response.json(wordEntries);
    if (path.includes('/words/') && method === 'PATCH') {
      writes.push({ path, method, body: body ?? {} });
      const optionId = path.split('/').at(-1);
      wordEntries = wordEntries.map((entry) =>
        entry.option_id === optionId
          ? {
              ...entry,
              label: String(body?.label ?? entry.label),
              excluded: Boolean(body?.excluded),
              version: entry.version + 1,
            }
          : entry,
      );
      return Response.json(wordEntries.find((entry) => entry.option_id === optionId));
    }
    if (path.endsWith('/results')) return Response.json(options.results ?? []);
    if (path.endsWith('/audit')) return Response.json(auditRows);
    if (path.endsWith('/ballot') && method === 'PUT') {
      writes.push({ path, method, body: body ?? {} });
      if (options.ballotError)
        return Response.json({ error: { code: 'save_failed', message: 'Speichern fehlgeschlagen.' } }, { status: 500 });
      if (Array.isArray(body?.words)) {
        const pollId = path.split('/')[2];
        categories = categories.map((category) =>
          category.id === pollId ? { ...category, my_words: body.words as string[] } : category,
        );
        return Response.json({ words: body.words, option_ids: [] });
      }
      const optionIds =
        (body?.option_ids as string[] | undefined) ?? (body?.option_id ? [body.option_id as string] : []);
      const pollId = path.split('/')[2];
      categories = categories.map((category) =>
        category.id === pollId
          ? { ...category, my_option_ids: optionIds, my_option_id: optionIds[0] ?? null }
          : category,
      );
      return Response.json({ option_ids: optionIds, option_id: optionIds[0] ?? null });
    }
    return Response.json([]);
  });
  vi.stubGlobal('fetch', fetchMock);
  return { fetchMock, writes };
}

function renderPortal(path: string, user: Me['user'], _categories: Category[] = []) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const me: Me = { user, consent_required: false, contact_email: 'test@abizeitbetrug.de', csrf_token: 'csrf' };
  return render(
    <QueryClientProvider client={client}>
      <Session.Provider value={me}>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/" element={<Link to={path}>Abimotto-Team</Link>} />
            <Route path="/sammlungen" element={<Sammlungen />} />
            <Route path="/sammlungen/:id" element={<SammlungDetail />} />
            <Route path="/redaktion/sammlungen/:id" element={<SammlungDetail />} />
          </Routes>
        </MemoryRouter>
      </Session.Provider>
    </QueryClientProvider>,
  );
}

async function openPersonForm(kind = 'person') {
  fireEvent.click(screen.getByRole('button', { name: /Neue Abstimmung/ }));
  fireEvent.click(screen.getByRole('radio', { name: kindLabel[kind as Kind] }));
  expect(
    screen.getByRole('spinbutton', {
      name: kind === 'person' ? 'Stimmen pro Person' : 'Maximale Zahl der Stimmen pro Person',
    }),
  ).toHaveValue(1);
}

function addProposalOption(value: string, byEnter = false) {
  const input = screen.getByLabelText('Antwortoption hinzufügen');
  fireEvent.change(input, { target: { value } });
  if (byEnter) fireEvent.keyDown(input, { key: 'Enter', code: 'Enter', charCode: 13 });
  else fireEvent.click(screen.getByRole('button', { name: 'Hinzufügen' }));
}
describe('words polls', () => {
  it('lets an assigned editor turn off phrase mode on a draft', async () => {
    const poll = wordsPoll({ status: 'draft', opened_at: null, allow_phrases: true });
    const manager = { ...assignedManager, category_ids: [poll.id] };
    const { writes } = installApi([poll]);
    renderPortal(`/redaktion/sammlungen/${poll.id}`, manager);

    fireEvent.click(await screen.findByRole('button', { name: 'Abstimmung bearbeiten' }));
    const toggle = await screen.findByRole('switch', { name: 'Mehrere Wörter pro Eintrag erlauben' });
    expect(toggle).toBeChecked();
    fireEvent.click(toggle);
    fireEvent.click(screen.getByRole('button', { name: 'Abstimmung speichern' }));
    await waitFor(() =>
      expect(writes).toContainEqual({
        path: `/categories/${poll.id}`,
        method: 'PATCH',
        body: expect.objectContaining({ allow_phrases: false, max_choices: 3 }),
      }),
    );
  });

  it('omits answered repeatable polls from the detail stack and still allows another ballot through the poll page', async () => {
    const openPoll = personPoll();
    const answered = wordsPoll({ repeatable: true, my_words: ['abitur'] });
    const { writes } = installApi([openPoll, answered]);
    const first = renderPortal(`/sammlungen/${openPoll.id}`, student);
    expect(await screen.findByRole('heading', { name: openPoll.name })).toBeInTheDocument();
    expect(screen.queryByText('1 / 2')).not.toBeInTheDocument();
    first.unmount();

    renderPortal(`/sammlungen/${answered.id}`, student);
    expect(await screen.findByRole('button', { name: /Erneut abstimmen/ })).toBeEnabled();
    expect(screen.queryByRole('region', { name: 'Abstimmungen, die auf dich warten' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Erneut abstimmen/ }));
    await waitFor(() =>
      expect(writes).toContainEqual({
        path: `/categories/${answered.id}/ballot`,
        method: 'PUT',
        body: { words: ['abitur'], ballot_id: expect.any(String) },
      }),
    );
  });

  it('keeps the remaining stack visible after the repeatable poll on the current route receives its first ballot', async () => {
    const poll = wordsPoll({ repeatable: true });
    const next = personPoll();
    const { fetchMock } = installApi([poll, next]);
    renderPortal(`/sammlungen/${poll.id}`, student);

    const input = await screen.findByLabelText(/Wörter eingeben/);
    fireEvent.change(input, { target: { value: 'Abitur' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    fireEvent.click(screen.getByRole('button', { name: 'Stimme speichern 1 von 3' }));
    await screen.findByRole('heading', { name: next.name });
    await waitFor(() => expect(fetchMock.mock.calls.filter(([url]) => url === '/api/v1/categories')).toHaveLength(2));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Alice Beispiel' })).toBeEnabled());
    expect(screen.queryByRole('button', { name: 'Erneut abstimmen' })).not.toBeInTheDocument();
  });

  it('normalizes words, prevents duplicates, enforces the cap, and keeps choices after a failed save', async () => {
    const poll = wordsPoll({ max_choices: 2 });
    const { writes } = installApi([poll], [], { ballotError: true });
    renderPortal(`/sammlungen/${poll.id}`, student);
    const input = await screen.findByLabelText(/Wörter eingeben/);

    fireEvent.change(input, { target: { value: 'Feier' } });
    fireEvent.keyDown(input, { key: 'Enter', code: 'Enter' });
    fireEvent.change(input, { target: { value: 'FEIER' } });
    fireEvent.keyDown(input, { key: ',', code: 'Comma' });
    expect(screen.getAllByText('feier')).toHaveLength(1);
    fireEvent.change(input, { target: { value: 'Zusammenhalt' } });
    fireEvent.keyDown(input, { key: 'Enter', code: 'Enter' });
    expect(screen.getByRole('button', { name: /Stimme speichern/ })).toBeEnabled();
    expect(screen.getByLabelText(/Wörter eingeben/)).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: /Stimme speichern/ }));
    await screen.findByText('Speichern fehlgeschlagen.');
    expect(writes).toContainEqual({
      path: `/categories/${poll.id}/ballot`,
      method: 'PUT',
      body: { words: ['feier', 'zusammenhalt'] },
    });
    expect(screen.getByText('feier')).toBeInTheDocument();
    expect(screen.getByText('zusammenhalt')).toBeInTheDocument();
  });

  it('shows a student only their saved words on a closed poll and never requests editorial data', async () => {
    const poll = wordsPoll({ status: 'closed', my_words: ['abitur', 'zusammenhalt'] });
    const { fetchMock } = installApi([poll]);
    renderPortal(`/sammlungen/${poll.id}`, student);

    expect(await screen.findByText('abitur')).toBeInTheDocument();
    expect(screen.getByText('zusammenhalt')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /CSV herunterladen/ })).not.toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([input]) => /\/(results|words)(\/export)?$/.test(String(input)))).toBe(false);
  });

  it('allows the assigned manager to rename an original into an existing label and exclude a word', async () => {
    const poll = wordsPoll();
    const rows: WordEntry[] = [
      { option_id: 'word-1', word: 'freiheit', label: 'freiheit', excluded: false, count: 1, version: 2 },
      { option_id: 'word-2', word: 'liebe', label: 'liebe', excluded: false, count: 1, version: 1 },
    ];
    const manager = { ...assignedManager, category_ids: [poll.id] };
    const { writes } = installApi([poll], [], { wordEntries: rows });
    renderPortal(`/redaktion/sammlungen/${poll.id}`, manager);
    const actions = await screen.findByRole('region', { name: 'Aktionen' });
    expect(within(actions).getByRole('link', { name: 'Wortliste als CSV herunterladen' })).toHaveAttribute(
      'href',
      `/api/v1/categories/${poll.id}/words/export`,
    );
    const results = screen.getByRole('heading', { name: 'Gesamtergebnisse' });
    expect(actions.compareDocumentPosition(results) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await screen.findByRole('button', { name: 'Aktionen für Begriff freiheit' });
    const firstTrigger = screen.getByRole('button', { name: 'Aktionen für Begriff freiheit' });
    const secondTrigger = screen.getByRole('button', { name: 'Aktionen für Begriff liebe' });
    expect(screen.queryByLabelText('Bezeichnung bearbeiten')).not.toBeInTheDocument();
    fireEvent.click(firstTrigger);
    expect(await screen.findByLabelText('Bezeichnung bearbeiten')).toBeInTheDocument();
    expect(writes).toHaveLength(0);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Begriff freiheit bearbeiten' })).not.toBeInTheDocument();
    expect(firstTrigger).toHaveFocus();
    fireEvent.click(firstTrigger);
    expect(await screen.findByLabelText('Bezeichnung bearbeiten')).toBeInTheDocument();
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole('dialog', { name: 'Begriff freiheit bearbeiten' })).not.toBeInTheDocument();
    fireEvent.click(firstTrigger);
    const reopenedInput = await screen.findByLabelText('Bezeichnung bearbeiten');

    fireEvent.change(reopenedInput, { target: { value: 'LIEBE' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Umbenennen' })[0]);
    await waitFor(() =>
      expect(writes).toContainEqual({
        path: `/categories/${poll.id}/words/word-1`,
        method: 'PATCH',
        body: { version: 2, label: 'liebe', excluded: false },
      }),
    );
    fireEvent.mouseDown(secondTrigger);
    fireEvent.click(secondTrigger);
    const secondMenu = await screen.findByRole('dialog', { name: 'Begriff liebe bearbeiten' });
    fireEvent.click(within(secondMenu).getByRole('button', { name: 'Ausschließen' }));
    await waitFor(() =>
      expect(writes).toContainEqual({
        path: `/categories/${poll.id}/words/word-2`,
        method: 'PATCH',
        body: { version: 1, label: 'liebe', excluded: true },
      }),
    );
  });
});

describe('Abstimmungen person polls', () => {
  it('hides an open poll with the current version and refreshes its hidden label', async () => {
    const poll = personPoll();
    const { fetchMock, writes } = installApi([poll]);
    const manager = { ...student, id: 'manager-1', role: 'manager' as const, category_ids: [poll.id] };
    renderPortal(`/redaktion/sammlungen/${poll.id}`, manager);

    fireEvent.click(await screen.findByRole('button', { name: 'Abstimmung verbergen' }));

    await screen.findByText('Verborgen · Offen');
    expect(writes).toContainEqual({
      path: `/categories/${poll.id}/status`,
      method: 'POST',
      body: { version: poll.version, hidden: true },
    });
    expect(fetchMock.mock.calls.filter(([input]) => String(input).endsWith('/api/v1/categories'))).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Abstimmung anzeigen' }));
    await screen.findByText('Offen');
    expect(writes[1].body).toEqual({ version: poll.version + 1, hidden: false });
  });

  it('keeps a hidden and manually ended poll locked while allowing reopening', async () => {
    const poll = personPoll({ status: 'closed', hidden: true });
    const manager = { ...student, id: 'manager-1', role: 'manager' as const, category_ids: [poll.id] };
    installApi([poll]);
    renderPortal(`/redaktion/sammlungen/${poll.id}`, manager);

    expect(await screen.findByText('Verborgen · Beendet')).toBeInTheDocument();
    expect(screen.queryByLabelText('Name')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Abstimmung wieder öffnen' })).toBeInTheDocument();
  });

  it.each(['open', 'closed', 'expired'] as const)(
    'lets assigned managers update a published %s poll deadline without sending definitions',
    async (status) => {
      const poll = personPoll({ status, ongoing: false, closes_at: '2099-06-01T10:00:42.123Z' });
      const { writes } = installApi([poll]);
      renderPortal(`/redaktion/sammlungen/${poll.id}`, assignedManager);

      fireEvent.click(await screen.findByRole('button', { name: /^Enddatum ändern/ }));
      const sheet = await screen.findByRole('dialog', { name: 'Enddatum ändern' });
      expect(screen.queryByLabelText('Name')).not.toBeInTheDocument();
      expect(screen.queryByLabelText('Klasse')).not.toBeInTheDocument();
      fireEvent.click(within(sheet).getByRole('button', { name: '1w' }));
      fireEvent.click(within(sheet).getByRole('button', { name: 'Speichern' }));

      const end = new Date();
      const original = new Date(poll.closes_at!);
      end.setDate(end.getDate() + 7);
      end.setHours(original.getHours(), original.getMinutes(), 0, 0);
      await waitFor(() =>
        expect(writes).toEqual([
          {
            path: `/categories/${poll.id}`,
            method: 'PATCH',
            body: { version: poll.version, closes_at: end.toISOString() },
          },
        ]),
      );
    },
  );

  it('removes an expired deadline without a separate reopen command', async () => {
    const poll = personPoll({ status: 'expired', ongoing: false, closes_at: '2026-01-01T10:00:00Z' });
    const { writes } = installApi([poll]);
    renderPortal(`/redaktion/sammlungen/${poll.id}`, assignedManager);

    expect(await screen.findByText('Abgelaufen')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Abstimmung wieder öffnen' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Enddatum ändern/ }));
    const sheet = await screen.findByRole('dialog', { name: 'Enddatum ändern' });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Enddatum entfernen' }));
    fireEvent.click(within(sheet).getByRole('button', { name: 'Speichern' }));

    await waitFor(() =>
      expect(writes).toEqual([
        {
          path: `/categories/${poll.id}`,
          method: 'PATCH',
          body: { version: poll.version, closes_at: null },
        },
      ]),
    );
  });

  it('reopens a manually ended poll and removes its elapsed deadline in the same request', async () => {
    const poll = personPoll({ status: 'closed', ongoing: false, closes_at: '2026-01-01T10:00:00Z' });
    const { writes } = installApi([poll]);
    renderPortal(`/redaktion/sammlungen/${poll.id}`, assignedManager);

    fireEvent.click(await screen.findByRole('button', { name: 'Abstimmung wieder öffnen' }));
    const sheet = await screen.findByRole('dialog', { name: 'Abstimmung wieder öffnen' });
    expect(writes).toEqual([]);
    fireEvent.click(within(sheet).getByRole('button', { name: 'Enddatum entfernen' }));
    fireEvent.click(within(sheet).getByRole('button', { name: 'Wieder öffnen' }));

    await waitFor(() =>
      expect(writes).toEqual([
        {
          path: `/categories/${poll.id}/status`,
          method: 'POST',
          body: { version: poll.version, status: 'open', closes_at: null },
        },
      ]),
    );
  });

  it('does not round or rewrite an unchanged published deadline', async () => {
    const poll = personPoll({ ongoing: false, closes_at: '2099-06-01T10:00:42.123Z' });
    const { writes } = installApi([poll]);
    renderPortal(`/redaktion/sammlungen/${poll.id}`, assignedManager);
    fireEvent.click(await screen.findByRole('button', { name: /^Enddatum ändern/ }));
    fireEvent.click(
      within(await screen.findByRole('dialog', { name: 'Enddatum ändern' })).getByRole('button', { name: 'Speichern' }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(writes).toEqual([]);
  });

  it('honors a changed deadline when retrying after a failed permission update', async () => {
    const original = new Date();
    original.setDate(original.getDate() + 1);
    original.setHours(18, 30, 0, 0);
    const poll = personPoll({ ongoing: false, closes_at: original.toISOString() });
    const { writes, fetchMock } = installApi([poll]);
    let permissionAttempts = 0;
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith('/api/v1/admin/users'))
        return Response.json([{ ...assignedManager, name: 'Redaktion Test', category_ids: [] }]);
      if (String(input).endsWith(`/api/v1/admin/users/${assignedManager.id}`)) {
        permissionAttempts++;
        if (permissionAttempts === 1)
          return Response.json({ error: { message: 'Berechtigung fehlgeschlagen.' } }, { status: 500 });
        return Response.json({ ...assignedManager, category_ids: [poll.id] });
      }
      return fetchMock(input, init);
    });
    renderPortal(`/redaktion/sammlungen/${poll.id}`, admin);
    fireEvent.click(await screen.findByRole('button', { name: 'Berechtigungen bearbeiten' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Redaktion Test', pressed: false }));
    fireEvent.click(screen.getByRole('button', { name: '1w' }));
    fireEvent.click(screen.getByRole('button', { name: 'Abstimmung speichern' }));
    await screen.findByText('Berechtigung fehlgeschlagen.');
    fireEvent.click(screen.getByRole('button', { name: '1d' }));
    fireEvent.click(screen.getByRole('button', { name: 'Abstimmung speichern' }));
    await waitFor(() => expect(permissionAttempts).toBe(2));
    expect(writes).toHaveLength(2);
    expect(writes[1].body).toEqual({ version: poll.version + 1, closes_at: original.toISOString() });
  });

  it('asks before deleting and sends nothing when an admin cancels', async () => {
    const poll = personPoll({ status: 'closed' });
    const { writes } = installApi([poll]);
    renderPortal(`/redaktion/sammlungen/${poll.id}`, admin);

    fireEvent.click(await screen.findByRole('button', { name: 'Abstimmung endgültig löschen' }));

    const dialog = await screen.findByRole('alertdialog', { name: 'Abstimmung endgültig löschen?' });
    expect(within(dialog).getByText(/Stimmprotokoll/)).toBeInTheDocument();
    expect(writes).toEqual([]);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Abbrechen' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(writes).toEqual([]);
    expect(await screen.findByRole('heading', { name: poll.name })).toBeInTheDocument();
  });

  it('deletes for an admin only after the dialog is confirmed and navigates back to collections', async () => {
    const poll = personPoll({ status: 'draft' });
    const { writes } = installApi([poll]);
    renderPortal(`/redaktion/sammlungen/${poll.id}`, admin);

    fireEvent.click(await screen.findByRole('button', { name: 'Abstimmung endgültig löschen' }));
    expect(writes).toEqual([]);
    const dialog = await screen.findByRole('alertdialog', { name: 'Abstimmung endgültig löschen?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Endgültig löschen' }));

    await screen.findByRole('heading', { name: 'Abstimmungen' });
    expect(writes).toContainEqual({
      path: `/categories/${poll.id}`,
      method: 'DELETE',
      body: { version: poll.version },
    });
    expect(screen.getByText('Hier geht’s bald los. Aktuell gibt es keine Abstimmungen.')).toBeInTheDocument();
  });

  it('closes a poll for good only after confirmation, with the current version', async () => {
    const poll = personPoll();
    const { writes } = installApi([poll]);
    renderPortal(`/redaktion/sammlungen/${poll.id}`, assignedManager);

    fireEvent.click(await screen.findByRole('button', { name: 'Abstimmung beenden' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Abstimmung beenden?' });
    expect(writes).toEqual([]);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Beenden' }));
    await waitFor(() =>
      expect(writes).toEqual([
        { path: `/categories/${poll.id}/status`, method: 'POST', body: { version: poll.version, status: 'closed' } },
      ]),
    );
  });

  it('keeps the confirmation open and shows the error when closing hits a stale version', async () => {
    const poll = personPoll();
    const { fetchMock } = installApi([poll]);
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) =>
      String(input).endsWith(`/categories/${poll.id}/status`)
        ? Response.json({ error: { code: 'stale', message: 'stale' } }, { status: 409 })
        : fetchMock(input, init),
    );
    renderPortal(`/redaktion/sammlungen/${poll.id}`, assignedManager);

    fireEvent.click(await screen.findByRole('button', { name: 'Abstimmung beenden' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Abstimmung beenden?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Beenden' }));
    expect(await within(dialog).findByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
  });

  it('shows a stale-version error inside the end date sheet and keeps it open', async () => {
    const poll = personPoll({ ongoing: false, closes_at: '2099-06-01T10:00:00.000Z' });
    const { fetchMock } = installApi([poll]);
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) =>
      init?.method === 'PATCH'
        ? Response.json({ error: { code: 'stale', message: 'stale' } }, { status: 409 })
        : fetchMock(input, init),
    );
    renderPortal(`/redaktion/sammlungen/${poll.id}`, assignedManager);

    fireEvent.click(await screen.findByRole('button', { name: /^Enddatum ändern/ }));
    const sheet = await screen.findByRole('dialog', { name: 'Enddatum ändern' });
    fireEvent.click(within(sheet).getByRole('button', { name: '1w' }));
    fireEvent.click(within(sheet).getByRole('button', { name: 'Speichern' }));
    expect(await within(sheet).findByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Enddatum ändern' })).toBeInTheDocument();
  });

  it('offers the end date and the common actions above the ranking, with destructive ones in a separate group', async () => {
    const poll = personPoll({ ongoing: false, closes_at: '2099-06-01T10:00:00.000Z' });
    installApi([poll]);
    renderPortal(`/redaktion/sammlungen/${poll.id}`, admin);

    const results = await screen.findByRole('heading', { name: 'Gesamtergebnisse' });
    const actions = await screen.findByRole('region', { name: 'Aktionen' });
    expect(actions.compareDocumentPosition(results) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const auditToggle = screen.getByRole('button', { name: 'Namentliches Stimmprotokoll öffnen' });
    expect(auditToggle.compareDocumentPosition(results) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const groups = [...actions.children].map((group) =>
      within(group as HTMLElement)
        .getAllByRole('button')
        .map((b) => b.textContent),
    );
    expect(groups).toHaveLength(2);
    expect(groups[0]).toEqual([
      'Titel und Beschreibung bearbeiten',
      expect.stringMatching(/^Enddatum ändern/),
      'Berechtigungen bearbeiten',
      'Abstimmung verbergen',
    ]);
    expect(groups[1]).toEqual(['Abstimmung beenden', 'Abstimmung endgültig löschen']);
  });

  it('shows the five highest proposal results first and lets the editor expand and recollapse the ranking', async () => {
    const results = [
      { option_id: 'a', label: 'Option A', count: 2 },
      { option_id: 'b', label: 'Option B', count: 9 },
      { option_id: 'c', label: 'Option C', count: 5 },
      { option_id: 'd', label: 'Option D', count: 0 },
      { option_id: 'e', label: 'Option E', count: 7 },
      { option_id: 'f', label: 'Option F', count: 5 },
      { option_id: 'g', label: 'Option G', count: 3 },
    ];
    const poll = personPoll({
      kind: 'proposal',
      max_choices: 3,
      options: results.map(({ option_id: id, label }) => ({ id, label })),
    });
    installApi([poll], [], { results });
    renderPortal(`/redaktion/sammlungen/${poll.id}`, admin);

    const ranked = await screen.findByRole('list', { name: 'Ergebnisse nach Stimmen' });
    const labels = () =>
      within(ranked)
        .getAllByRole('listitem')
        .map((item) => item.textContent?.trim());
    expect(labels()).toEqual(['Option B9', 'Option E7', 'Option C5', 'Option F5', 'Option G3']);
    expect(screen.queryByText('Option D')).not.toBeInTheDocument();

    const toggle = screen.getByRole('button', { name: 'Alle 7 Ergebnisse anzeigen' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(labels()).toEqual([
      'Option B9',
      'Option E7',
      'Option C5',
      'Option F5',
      'Option G3',
      'Option A2',
      'Option D0',
    ]);

    expect(screen.getAllByText('Option D')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Weniger Ergebnisse anzeigen' }));
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(labels()).toEqual(['Option B9', 'Option E7', 'Option C5', 'Option F5', 'Option G3']);
    expect(screen.queryByText('Option D')).not.toBeInTheDocument();
  });

  it('lets assigned managers edit published title and description independently of voting', async () => {
    const poll = personPoll({ ongoing: false, closes_at: '2099-06-01T10:00:00.000Z' });
    const { writes } = installApi([poll]);
    renderPortal(`/redaktion/sammlungen/${poll.id}`, assignedManager);

    await screen.findByRole('region', { name: 'Aktionen' });
    expect(screen.queryByLabelText('Name')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Berechtigungen bearbeiten' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Titel und Beschreibung bearbeiten' }));
    const sheet = await screen.findByRole('dialog', { name: 'Titel und Beschreibung bearbeiten' });
    fireEvent.change(within(sheet).getByLabelText('Name'), { target: { value: 'Neuer Titel' } });
    fireEvent.change(within(sheet).getByLabelText('Beschreibung'), { target: { value: 'Neue Beschreibung' } });
    expect(within(sheet).queryByRole('radio')).not.toBeInTheDocument();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Speichern' }));
    expect(await screen.findByRole('heading', { name: 'Neuer Titel' })).toBeInTheDocument();
    expect(writes).toEqual([
      {
        path: `/categories/${poll.id}`,
        method: 'PATCH',
        body: { version: poll.version, name: 'Neuer Titel', description: 'Neue Beschreibung' },
      },
    ]);
  });

  it.each([false, true])('lets an unassigned editor expand draft options (all_people: %s)', async (allPeople) => {
    const poll = personPoll({ status: 'draft', opened_at: null, all_people: allPeople });
    installApi([poll]);
    renderPortal(`/redaktion/sammlungen/${poll.id}`, { ...student, role: 'manager', category_ids: [] });

    await screen.findByRole('heading', { name: poll.name });
    const summary = screen.getByText('Auswahlmöglichkeiten').closest('summary')!;
    const disclosure = summary.closest('details');
    expect(disclosure).not.toHaveAttribute('open');
    if (allPeople) {
      expect(within(summary).getByText('Ganzer Jahrgang')).toBeVisible();
    } else {
      expect(within(summary).queryByText('Ganzer Jahrgang')).not.toBeInTheDocument();
    }
    fireEvent.click(summary);
    expect(disclosure).toHaveAttribute('open');
    expect(screen.getByRole('list', { name: 'Auswahlmöglichkeiten' })).toHaveTextContent('Alice Beispiel');
    expect(screen.queryByRole('button', { name: 'Abstimmung veröffentlichen' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Aktionen' })).not.toBeInTheDocument();
  });

  it.each([
    { status: 'draft', opened_at: null },
    { status: 'open', hidden: true },
  ] as const)('blocks direct participation links before rendering a ballot (%j)', async (overrides) => {
    const poll = personPoll(overrides);
    const { writes } = installApi([poll]);
    renderPortal(`/sammlungen/${poll.id}`, student);

    await screen.findByRole('heading', { name: 'Diese Seite ist nicht verfügbar.' });
    expect(screen.queryByText(poll.name)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Bob Beispiel' })).not.toBeInTheDocument();
    expect(writes).toEqual([]);
  });

  it('preserves the exact stored deadline when editing an unrelated photo definition', async () => {
    const photo = personPoll({ kind: 'photo', options: [], ongoing: false, closes_at: '2099-06-01T10:00:42.123Z' });
    const { writes } = installApi([photo]);
    renderPortal(`/redaktion/sammlungen/${photo.id}`, admin);
    fireEvent.click(await screen.findByRole('button', { name: 'Abstimmung bearbeiten' }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Unser Foto' } });
    fireEvent.click(screen.getByRole('button', { name: 'Abstimmung speichern' }));
    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0].body).toMatchObject({ name: 'Unser Foto', ongoing: false, closes_at: photo.closes_at });
  });

  it('shares a draft in Redaktion with the pending proposal option and no publication', async () => {
    const { writes } = installApi();
    renderPortal('/sammlungen', admin);
    await openPersonForm('proposal');

    addProposalOption('A');
    fireEvent.change(screen.getByLabelText('Antwortoption hinzufügen'), { target: { value: ' B ' } });
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Abimotto' } });
    fireEvent.click(screen.getByRole('button', { name: 'Als Entwurf teilen' }));

    const drafts = await screen.findByRole('region', { name: 'Entwürfe' });
    expect(within(drafts).getByRole('link', { name: /Abimotto/ })).toBeInTheDocument();
    expect(writes).toHaveLength(1);
    expect(writes[0].body).toMatchObject({ publish: false, options: [{ label: 'A' }, { label: 'B' }] });
  });

  it.each([true, false])('stores the count rule for a new person poll (exact: %s)', async (exact) => {
    const { writes } = installApi();
    renderPortal('/sammlungen', admin);
    await openPersonForm();

    expect(screen.getByRole('radio', { name: 'Einzelwahl' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Alle' })).toBeChecked();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Mehr Personen' }));
    if (!exact) fireEvent.click(screen.getByRole('button', { name: 'Maximale Stimmen', pressed: false }));
    fireEvent.click(screen.getByRole('radio', { name: 'Pärchen' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Einzelwahl' }));
    expect(
      screen.getByRole('spinbutton', { name: exact ? 'Stimmen pro Person' : 'Maximale Stimmen pro Person' }),
    ).toHaveValue(2);

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Leute' } });
    fireEvent.click(screen.getByRole('button', { name: 'Als Entwurf teilen' }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0].body).toMatchObject({ kind: 'person', duo: false, exact_choices: exact, max_choices: 2 });
  });

  it('progressively shows candidate search and keeps the existing deadline picker in the person form', async () => {
    const { writes } = installApi();
    renderPortal('/sammlungen', admin);
    await openPersonForm();

    expect(screen.queryByRole('searchbox', { name: 'Person suchen' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: 'Liste selbst zusammenstellen' }));
    fireEvent.change(await screen.findByRole('searchbox', { name: 'Person suchen' }), { target: { value: 'Alice' } });
    fireEvent.click(screen.getByRole('button', { name: 'Alice Beispiel', pressed: false }));
    fireEvent.click(screen.getByRole('button', { name: 'Bob Beispiel', pressed: false }));

    const summary = screen.getByText('Weitere Einstellungen').closest('summary')!;
    fireEvent.click(summary);
    fireEvent.change(screen.getByRole('combobox', { name: 'Stimmabgaben pro Person' }), {
      target: { value: 'multiple' },
    });
    fireEvent.change(screen.getByRole('combobox', { name: 'Eigenstimme' }), { target: { value: 'allow' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ablaufdatum hinzufügen' }));
    fireEvent.click(screen.getByRole('button', { name: '1w' }));
    expect(summary).toHaveTextContent(/Mehrmals pro Person · Eigenstimme erlaubt · Endet am/);
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Leute' } });
    fireEvent.click(screen.getByRole('button', { name: 'Als Entwurf teilen' }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0].body).toMatchObject({
      all_people: false,
      allow_self_vote: true,
      repeatable: true,
      ongoing: false,
      closes_at: expect.any(String),
      options: [
        { label: 'Alice Beispiel', user_id: 'user-alice' },
        { label: 'Bob Beispiel', user_id: 'user-bob' },
      ],
    });
  });

  it('creates a Pärchen poll with exactly two choices and no choice-count control', async () => {
    const { writes } = installApi();
    renderPortal('/sammlungen', admin);
    await openPersonForm('person');

    const duo = screen.getByRole('radio', { name: 'Pärchen' });
    expect(duo).not.toBeChecked();
    fireEvent.click(duo);
    expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Traumpaar' } });
    fireEvent.click(screen.getByRole('button', { name: 'Als Entwurf teilen' }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0].body).toMatchObject({ kind: 'person', duo: true, exact_choices: false, max_choices: 2 });
  });

  it('keeps Pärchen mode out of other kinds', async () => {
    installApi();
    renderPortal('/sammlungen', admin);
    await openPersonForm('proposal');
    expect(screen.queryByRole('radio', { name: 'Pärchen' })).not.toBeInTheDocument();
  });

  it('advances after saving a multi-person ballot and restores saved choices when revisited', async () => {
    const poll = personPoll();
    const { writes } = installApi([poll]);
    renderPortal(`/sammlungen/${poll.id}`, student, [poll]);

    expect(await screen.findByRole('button', { name: /Mia Beispiel.*Eigene Stimme nicht erlaubt/ })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Alice Beispiel' }));
    fireEvent.click(screen.getByRole('button', { name: 'Bob Beispiel' }));
    const selectedRow = screen.getByRole('button', { name: 'Bob Beispiel', pressed: true });
    // People rows show an avatar and no cross.
    expect(selectedRow.querySelector('.ballot-choice-mark')).not.toBeInTheDocument();
    expect(selectedRow.querySelector('[aria-hidden="true"]')).toHaveTextContent('BB');
    const unselectedRow = screen.getByRole('button', { name: /Cara Beispiel/, pressed: false });
    expect(screen.getByRole('button', { name: /Stimme speichern/ })).toBeEnabled();
    expect(unselectedRow).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Alice Beispiel entfernen' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cara Beispiel' }));
    fireEvent.click(screen.getByRole('button', { name: /Stimme speichern/ }));

    await waitFor(() =>
      expect(writes).toContainEqual({
        path: `/categories/${poll.id}/ballot`,
        method: 'PUT',
        body: { option_ids: ['bob', 'cara'] },
      }),
    );
    await screen.findByText('Alles erledigt. Danke fürs Mitmachen!');
    fireEvent.click(screen.getByRole('link', { name: /Zur Übersicht/ }));
    fireEvent.click(await screen.findByRole('link', { name: /Abimotto-Team/ }));
    const selected = await screen.findByRole('list', { name: 'Ausgewählt' });
    expect(within(selected).getByRole('button', { name: 'Bob Beispiel entfernen' })).toBeInTheDocument();
    expect(within(selected).getByRole('button', { name: 'Cara Beispiel entfernen' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Stimme ändern' })).toBeEnabled();
    expect(screen.queryByRole('heading', { name: 'Gesamtergebnisse' })).not.toBeInTheDocument();
  });
});

describe('draft autosave', () => {
  const draft = () => personPoll({ status: 'draft', opened_at: null });
  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  async function openDraftForm() {
    const poll = draft();
    const api = installApi([poll]);
    renderPortal(`/redaktion/sammlungen/${poll.id}`, admin);
    fireEvent.click(await screen.findByRole('button', { name: 'Abstimmung bearbeiten' }));
    return { poll, ...api, name: await screen.findByLabelText('Name') };
  }

  it('saves an edited draft once after the pause, with only the poll write, and keeps the form open', async () => {
    const { poll, writes, name } = await openDraftForm();

    fireEvent.change(name, { target: { value: 'Abimotto' } });
    fireEvent.change(name, { target: { value: 'Abimotto 2027' } });
    expect(writes).toEqual([]);
    await waitFor(() => expect(writes).toHaveLength(1), { timeout: 3000 });
    expect(writes[0]).toMatchObject({
      path: `/categories/${poll.id}`,
      method: 'PATCH',
      body: { version: poll.version, name: 'Abimotto 2027' },
    });
    expect(await screen.findByText('Gespeichert')).toBeInTheDocument();
    expect(screen.getByLabelText('Name')).toHaveValue('Abimotto 2027');

    // The next autosave continues from the version the first one returned.
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Abimotto 2028' } });
    await waitFor(() => expect(writes).toHaveLength(2), { timeout: 3000 });
    expect(writes[1].body).toMatchObject({ version: poll.version + 1, name: 'Abimotto 2028' });
    expect(writes.every((write) => write.path === `/categories/${poll.id}`)).toBe(true);
  });

  it('sends nothing while the draft is incomplete and says so', async () => {
    const { writes, name } = await openDraftForm();

    fireEvent.change(name, { target: { value: '   ' } });
    fireEvent.change(screen.getByLabelText('Beschreibung'), { target: { value: 'Neu' } });
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Maximale Stimmen pro Person' }), {
      target: { value: '0' },
    });
    expect(
      await screen.findByText('Entwurf unvollständig – noch nicht gespeichert', {}, { timeout: 3000 }),
    ).toBeInTheDocument();
    await wait(1800);
    expect(writes).toEqual([]);
  });

  it('treats a blank name as incomplete and sends nothing', async () => {
    const { writes, name } = await openDraftForm();

    fireEvent.change(name, { target: { value: '   ' } });
    expect(
      await screen.findByText('Entwurf unvollständig – noch nicht gespeichert', {}, { timeout: 3000 }),
    ).toBeInTheDocument();
    await wait(1800);
    expect(writes).toEqual([]);
  });

  it('never autosaves the half-typed option, but the manual save still adds it', async () => {
    const poll = personPoll({
      kind: 'proposal',
      status: 'draft',
      opened_at: null,
      max_choices: 1,
      options: [
        { id: 'o1', label: 'Ja' },
        { id: 'o2', label: 'Nein' },
      ],
    });
    const { writes } = installApi([poll]);
    renderPortal(`/redaktion/sammlungen/${poll.id}`, admin);
    fireEvent.click(await screen.findByRole('button', { name: 'Abstimmung bearbeiten' }));
    fireEvent.change(await screen.findByLabelText('Antwortoption hinzufügen'), { target: { value: 'Viellei' } });
    await wait(1800);
    expect(writes).toEqual([]);

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Neuer Name' } });
    await waitFor(() => expect(writes).toHaveLength(1), { timeout: 3000 });
    expect(writes[0].body).toMatchObject({ name: 'Neuer Name', options: [{ label: 'Ja' }, { label: 'Nein' }] });
    expect(screen.getByLabelText('Antwortoption hinzufügen')).toHaveValue('Viellei');

    fireEvent.click(screen.getByRole('button', { name: 'Abstimmung speichern' }));
    await waitFor(() => expect(writes).toHaveLength(2));
    expect(writes[1].body.options).toEqual([{ label: 'Ja' }, { label: 'Nein' }, { label: 'Viellei' }]);
  });

  it('flushes a pending autosave when the form is cancelled', async () => {
    const { poll, writes, name } = await openDraftForm();

    fireEvent.change(name, { target: { value: 'Last-minute' } });
    expect(writes).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'Abbrechen' }));
    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0]).toMatchObject({
      path: `/categories/${poll.id}`,
      method: 'PATCH',
      body: { version: poll.version, name: 'Last-minute' },
    });
    await waitFor(() => expect(screen.queryByLabelText('Name')).not.toBeInTheDocument());
  });

  it('cancels without a write when the pending draft is incomplete', async () => {
    const { writes, name } = await openDraftForm();

    fireEvent.change(name, { target: { value: ' ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Abbrechen' }));
    await waitFor(() => expect(screen.queryByLabelText('Name')).not.toBeInTheDocument());
    expect(writes).toEqual([]);
  });

  it('stops autosaving after a conflict and keeps the edits', async () => {
    const { writes, fetchMock, name } = await openDraftForm();
    const original = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (input, init) =>
      init?.method === 'PATCH'
        ? Response.json({ error: { code: 'conflict', message: 'Stale' } }, { status: 409 })
        : original(input, init),
    );

    fireEvent.change(name, { target: { value: 'Abimotto' } });
    expect(await screen.findByText('Eine neuere Version liegt vor.', {}, { timeout: 3000 })).toBeInTheDocument();
    fireEvent.change(name, { target: { value: 'Abimotto 2' } });
    await wait(1800);
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === 'PATCH')).toHaveLength(1);
    expect(writes).toEqual([]);
    expect(screen.getByLabelText('Name')).toHaveValue('Abimotto 2');
  });

  it('lets the manual save continue from the autosaved version and cancels a pending autosave', async () => {
    const { poll, writes, name } = await openDraftForm();

    fireEvent.change(name, { target: { value: 'Abimotto' } });
    await waitFor(() => expect(writes).toHaveLength(1), { timeout: 3000 });
    await screen.findByText('Gespeichert');
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Abimotto final' } });
    fireEvent.click(screen.getByRole('button', { name: 'Abstimmung speichern' }));
    await waitFor(() => expect(writes).toHaveLength(2));
    expect(writes[1].body).toMatchObject({ version: poll.version + 1, name: 'Abimotto final' });
    await wait(1800);
    expect(writes).toHaveLength(2);
  });

  it('preserves the maximum rule on older drafts until the count rule chip is toggled', async () => {
    const { poll, writes } = await openDraftForm();

    expect(screen.getByRole('spinbutton', { name: 'Maximale Stimmen pro Person' })).toHaveValue(poll.max_choices);
    fireEvent.click(screen.getByRole('button', { name: 'Maximale Stimmen', pressed: true }));
    expect(screen.getByRole('spinbutton', { name: 'Stimmen pro Person' })).toHaveValue(poll.max_choices);
    await waitFor(() => expect(writes).toHaveLength(1), { timeout: 3000 });
    expect(writes[0]).toMatchObject({
      path: `/categories/${poll.id}`,
      method: 'PATCH',
      body: { version: poll.version, kind: 'person', duo: false, exact_choices: true, max_choices: poll.max_choices },
    });
  });

  it('autosaves Pärchen mode as part of the definition', async () => {
    const { poll, writes } = await openDraftForm();

    fireEvent.click(await screen.findByRole('radio', { name: 'Pärchen' }));
    await waitFor(() => expect(writes).toHaveLength(1), { timeout: 3000 });
    expect(writes[0]).toMatchObject({
      path: `/categories/${poll.id}`,
      method: 'PATCH',
      body: { version: poll.version, kind: 'person', duo: true, exact_choices: false, max_choices: 2 },
    });
  });

  it('does not autosave a new poll', async () => {
    const { writes } = installApi();
    renderPortal('/sammlungen', admin);
    await openPersonForm('proposal');
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Neu' } });
    await wait(1800);
    expect(writes).toEqual([]);
  });
});
