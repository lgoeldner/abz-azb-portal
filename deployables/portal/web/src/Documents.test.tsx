import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, type ReactNode } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { Document, Me } from './api';
import { DocumentPage, DocumentTiles, NewDocument } from './Documents';
import { Session } from './ui';

// The real editor (Milkdown) needs a browser; a textarea keeps the contract: markdown in, markdown out.
vi.mock('./Editor', () => ({
  default: function MockEditor({
    value,
    onChange,
    readonly,
    label,
  }: {
    value: string;
    onChange?: (v: string) => void;
    readonly?: boolean;
    label?: string;
  }) {
    // The real editor may normalise markdown while loading; that must not count as an edit.
    useEffect(() => {
      if (value === '__normalise__') onChange?.('normalised');
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    return readonly ? (
      <div data-testid="readonly-md">{value}</div>
    ) : (
      <textarea aria-label={label} defaultValue={value} onChange={(e) => onChange?.(e.target.value)} />
    );
  },
}));

const base = { status: 'active' as const, category_ids: [], created_at: '2026-09-01T00:00:00Z' };
const manager: Me['user'] = { ...base, id: 'manager-1', name: 'Mona Manager', role: 'manager' };
const other: Me['user'] = { ...base, id: 'manager-2', name: 'Otto Other', role: 'manager' };
const admin: Me['user'] = { ...base, id: 'admin-1', name: 'Ada Admin', role: 'admin' };
const ref = (u: Me['user']) => ({ id: u.id, name: u.name });
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();

function doc(overrides: Partial<Document> & Pick<Document, 'id'>): Document {
  return {
    title: overrides.id,
    kind: 'note',
    body: '',
    unread: false,
    unseen: false,
    version: 1,
    created_by: ref(manager),
    updated_by: ref(manager),
    created_at: daysAgo(10),
    updated_at: daysAgo(2),
    ...overrides,
  };
}

type Call = { method: string; path: string; body: unknown };
function setup(handler: (call: Call) => Response | undefined, ui: ReactNode, viewer = manager, at = '/') {
  const calls: Call[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const call = {
        method: init?.method ?? 'GET',
        path: String(input).replace('/api/v1', ''),
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
      };
      calls.push(call);
      const res = handler(call);
      if (!res) throw new Error(`unexpected ${call.method} ${call.path}`);
      return res;
    }),
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const session: Me = {
    user: viewer,
    consent_required: false,
    contact_email: 'test@abizeitbetrug.de',
    csrf_token: 'x',
  };
  render(
    <QueryClientProvider client={client}>
      <Session.Provider value={session}>
        <MemoryRouter initialEntries={[at]}>{ui}</MemoryRouter>
      </Session.Provider>
    </QueryClientProvider>,
  );
  return calls;
}

describe('DocumentTiles', () => {
  it('keeps already-read documents visible on the dashboard', async () => {
    setup(() => Response.json([doc({ id: 'notes', title: 'Sitzungsnotizen' })]), <DocumentTiles limit={6} />);
    const section = screen.getByRole('region', { name: 'Dokumente' });
    expect(await within(section).findByRole('link', { name: /Sitzungsnotizen/ })).toHaveAttribute(
      'href',
      '/dokumente/notes',
    );
    expect(within(section).getByRole('link', { name: 'Alle Dokumente' })).toBeVisible();
  });
});

describe('DocumentPage', () => {
  const page = (viewer: Me['user'], handler: (c: Call) => Response | undefined) =>
    setup(
      handler,
      <Routes>
        <Route path="/dokumente/:id" element={<DocumentPage />} />
      </Routes>,
      viewer,
      '/dokumente/d1',
    );
  const current = doc({
    id: 'd1',
    title: 'Treffen 22.11.',
    kind: 'meeting',
    body: 'Protokoll',
    updated_by: ref(other),
  });
  const stale = () => Response.json({ error: { code: 'stale', message: 'stale' } }, { status: 409 });
  const patches = (calls: Call[]) => calls.filter((c) => c.method === 'PATCH');

  it('opens straight into the editor: title and text are editable, no separate edit step', async () => {
    page(manager, () => Response.json(current));
    expect(await screen.findByLabelText('Titel')).toHaveValue('Treffen 22.11.');
    expect(await screen.findByLabelText('Inhalt')).toHaveValue('Protokoll');
    expect(screen.queryByRole('button', { name: 'Bearbeiten' })).not.toBeInTheDocument();
    expect(screen.queryByTestId('readonly-md')).not.toBeInTheDocument();
  });

  it('saves the edit against the version it started from', async () => {
    const user = userEvent.setup();
    const calls = page(manager, (c) =>
      c.method === 'PATCH' ? Response.json({ ...current, title: 'Neu', version: 3 }) : Response.json(current),
    );
    const title = await screen.findByLabelText('Titel');
    expect(screen.getByRole('button', { name: 'Speichern' })).toBeDisabled(); // nothing changed yet
    await user.clear(title);
    await user.type(title, 'Neu');
    await user.click(screen.getByRole('button', { name: 'Speichern' }));
    await waitFor(() => expect(patches(calls)).toHaveLength(1));
    expect(patches(calls)[0].body).toEqual({ title: 'Neu', kind: 'meeting', body: 'Protokoll', version: 1 });
    expect(await screen.findByText('Gesichert')).toBeInTheDocument();
  });

  it('saves a changed text through the editor and continues from the version the server returned', async () => {
    const user = userEvent.setup();
    let version = 1;
    const calls = page(manager, (c) => {
      if (c.method === 'PATCH') return Response.json({ ...current, ...(c.body as object), version: ++version });
      return Response.json(current);
    });
    const text = await screen.findByLabelText('Inhalt');
    await user.type(text, ' neu');
    await user.click(screen.getByRole('button', { name: 'Speichern' }));
    await waitFor(() => expect(patches(calls)).toHaveLength(1));
    await user.type(text, '!');
    await user.click(await screen.findByRole('button', { name: 'Speichern' }));
    await waitFor(() => expect(patches(calls)).toHaveLength(2));
    expect(patches(calls).map((c) => (c.body as { version: number }).version)).toEqual([1, 2]);
    expect(patches(calls)[1].body).toMatchObject({ body: 'Protokoll neu!' });
  });

  it('saves by itself after a pause in typing', async () => {
    const user = userEvent.setup();
    const calls = page(manager, (c) =>
      c.method === 'PATCH' ? Response.json({ ...current, version: 2 }) : Response.json(current),
    );
    await user.type(await screen.findByLabelText('Inhalt'), '!');
    expect(patches(calls)).toHaveLength(0);
    await waitFor(() => expect(patches(calls)).toHaveLength(1), { timeout: 4000 });
    expect(patches(calls)[0].body).toMatchObject({ body: 'Protokoll!', version: 1 });
  });

  it('does not treat editor normalisation on load as a change', async () => {
    const calls = page(manager, () => Response.json({ ...current, body: '__normalise__' }));
    await screen.findByLabelText('Inhalt');
    expect(screen.getByRole('button', { name: 'Speichern' })).toBeDisabled();
    expect(screen.getByRole('status')).toHaveTextContent('Gesichert');
    expect(patches(calls)).toHaveLength(0);
  });

  it('keeps my text, names who changed the document and overwrites nothing when the version is stale', async () => {
    const user = userEvent.setup();
    const theirs = { ...current, title: 'Fremde Fassung', version: 2 };
    let gets = 0;
    const calls = page(manager, (c) => {
      if (c.method === 'PATCH') return stale();
      return Response.json(gets++ === 0 ? current : theirs);
    });
    const title = await screen.findByLabelText('Titel');
    await user.type(title, ' (mein Stand)');
    await user.click(screen.getByRole('button', { name: 'Speichern' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Otto Other hat das Dokument inzwischen geändert.');
    expect(title).toHaveValue('Treffen 22.11. (mein Stand)');
    expect(patches(calls)).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Speichern' })).toBeDisabled();

    await user.click(within(alert).getByRole('button', { name: 'Neu laden' }));
    await waitFor(() => expect(screen.getByLabelText('Titel')).toHaveValue('Fremde Fassung'));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(patches(calls)).toHaveLength(1);
  });

  it('saves my version on top of theirs only when asked, using their version number', async () => {
    const user = userEvent.setup();
    let gets = 0;
    const calls = page(manager, (c) => {
      if (c.method === 'PATCH')
        return (c.body as { version: number }).version === 1 ? stale() : Response.json({ ...current, version: 3 });
      return Response.json(gets++ === 0 ? current : { ...current, version: 2 });
    });
    const title = await screen.findByLabelText('Titel');
    await user.type(title, '!');
    await user.click(screen.getByRole('button', { name: 'Speichern' }));
    await user.click(await screen.findByRole('button', { name: 'Meine Fassung sichern' }));
    await waitFor(() => expect(patches(calls)).toHaveLength(2));
    expect(patches(calls)[1].body).toEqual({
      title: 'Treffen 22.11.!',
      kind: 'meeting',
      body: 'Protokoll',
      version: 2,
    });
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  });

  it('shows a failed save and keeps the text', async () => {
    const user = userEvent.setup();
    page(manager, (c) =>
      c.method === 'PATCH'
        ? Response.json({ error: { code: 'x', message: 'Kurz nicht erreichbar.' } }, { status: 503 })
        : Response.json(current),
    );
    await user.type(await screen.findByLabelText('Titel'), '!');
    await user.click(screen.getByRole('button', { name: 'Speichern' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Kurz nicht erreichbar.');
    expect(screen.getByLabelText('Titel')).toHaveValue('Treffen 22.11.!');
  });

  it('lets an admin delete only after the confirmation dialog', async () => {
    const user = userEvent.setup();
    const calls = page(admin, (c) =>
      c.method === 'DELETE' ? new Response(null, { status: 204 }) : Response.json(current),
    );
    await user.click(await screen.findByRole('button', { name: 'Dokument löschen' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Dokument löschen?' });
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false);
    await user.click(within(dialog).getByRole('button', { name: 'Abbrechen' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false);

    await user.click(screen.getByRole('button', { name: 'Dokument löschen' }));
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Endgültig löschen' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'DELETE')?.body).toEqual({ version: 1 }));
  });

  it('offers deleting only to the creator or an admin', async () => {
    page(other, () => Response.json(current)); // created by Mona Manager, viewed by another manager
    await screen.findByLabelText('Titel');
    expect(screen.queryByRole('button', { name: 'Dokument löschen' })).not.toBeInTheDocument();
  });
});

describe('NewDocument', () => {
  const open = (handler: (c: Call) => Response | undefined) =>
    setup(
      handler,
      <Routes>
        <Route path="/dokumente/neu" element={<NewDocument />} />
        <Route path="/dokumente/:id" element={<p>Dokument gespeichert</p>} />
      </Routes>,
      manager,
      '/dokumente/neu',
    );

  it('starts as an editor with the date prefill of a Protokoll and creates it on save', async () => {
    const user = userEvent.setup();
    const calls = open((c) => (c.method === 'POST' ? Response.json(doc({ id: 'neu-1' }), { status: 201 }) : undefined));
    await screen.findByLabelText('Titel');
    expect((screen.getByLabelText('Titel') as HTMLInputElement).value).toMatch(/^Treffen \d\d\.\d\d\.$/);
    await user.type(await screen.findByLabelText('Inhalt'), 'Hallo');
    await user.click(screen.getByRole('button', { name: 'Speichern' }));
    await screen.findByText('Dokument gespeichert');
    const post = calls.find((c) => c.method === 'POST');
    expect(post?.body).toMatchObject({ kind: 'meeting', body: 'Hallo' });
    expect((post?.body as { title: string }).title).toMatch(/^Treffen /);
  });

  it('needs a title and never autosaves a document that does not exist yet', async () => {
    const user = userEvent.setup();
    const calls = open(() => undefined);
    await user.click(await screen.findByRole('button', { name: 'Notiz' }));
    expect(screen.getByLabelText('Titel')).toHaveValue('');
    expect(screen.getByRole('button', { name: 'Speichern' })).toBeDisabled();
    await user.type(await screen.findByLabelText('Inhalt'), 'x');
    expect(screen.getByRole('button', { name: 'Speichern' })).toBeDisabled();
    expect(calls.filter((c) => c.method !== 'GET')).toEqual([]);
  });
});
