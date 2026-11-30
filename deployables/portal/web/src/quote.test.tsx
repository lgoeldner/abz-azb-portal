import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Category, Me, Submission } from './api';
import { ContributionDetail, NewContribution } from './pages';
import { Session, WorkspaceView, type View } from './ui';

const student: Me['user'] = {
  id: 'student-quote',
  name: 'Mia',
  role: 'student',
  status: 'active' as const,
  cohort_member: true,
  category_ids: [],
  created_at: '2026-09-01T00:00:00Z',
};

function category(id: string, kind: Category['kind'], name: string): Category {
  return {
    id,
    name,
    description: '',
    kind,
    repeatable: true,
    ongoing: true,
    closes_at: null,
    status: 'open',
    allow_self_vote: false,
    options: [],
    my_option_id: null,
    my_option_ids: [],
    all_people: false,
    max_choices: 1,
    version: 1,
    created_at: '2026-10-01T00:00:00Z',
    opened_at: '2026-10-02T00:00:00Z',
    ballot_count: null,
    participation: null,
  };
}

function renderNewContribution(path: string, withNavigation = false) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const me: Me = { user: student, consent_required: false, contact_email: 'test@abizeitbetrug.de', csrf_token: 'csrf' };
  const workspaceView: [View, (next: View) => void] = ['schueler', vi.fn()];
  return render(
    <QueryClientProvider client={client}>
      <Session.Provider value={me}>
        <WorkspaceView.Provider value={workspaceView}>
          <MemoryRouter initialEntries={[path]}>
            <Routes>
              <Route
                path="/beitraege/neu"
                element={
                  withNavigation ? (
                    <>
                      <Link to="/beitraege/neu?kategorie=memories">Zur Textsammlung</Link>
                      <NewContribution />
                    </>
                  ) : (
                    <NewContribution />
                  )
                }
              />
              <Route path="/beitraege/:id" element={<p>Beitrag gespeichert</p>} />
            </Routes>
          </MemoryRouter>
        </WorkspaceView.Provider>
      </Session.Provider>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('quote contribution form', () => {
  it('preserves quote fields and retries the same JSON submission with its idempotency key', async () => {
    const calls: { key: string; payload: Record<string, unknown> }[] = [];
    let attempts = 0;
    const saved: Submission = {
      id: 'saved-quote',
      category_id: 'quotes',
      author_id: student.id,
      author_name: student.name,
      title: 'Astrid Lindgren',
      body: 'Und dann muss man ja auch noch Zeit haben, einfach dazusitzen und vor sich hin zu schauen.',
      context: 'Lieblingszitat aus einer langen Unterhaltung',
      status: 'pending',
      version: 1,
      created_at: '2026-10-20T10:00:00Z',
      updated_at: '2026-10-20T10:00:00Z',
      attachments: [],
    };
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(String(input), window.location.origin);
        const path = url.pathname.replace('/api/v1', '');
        if (path === '/categories') return Response.json([category('quotes', 'quote', 'Zitate')]);
        if (path === '/submissions' && (init?.method ?? 'GET') === 'GET') return Response.json([]);
        if (path === '/submissions' && init?.method === 'POST') {
          const payload = JSON.parse(String(init.body)) as Record<string, unknown>;
          calls.push({ key: String(payload.idempotency_key), payload });
          attempts += 1;
          if (attempts === 1)
            return Response.json({ error: { message: 'Speichern fehlgeschlagen.' } }, { status: 500 });
          return Response.json(saved, { status: 201 });
        }
        return Response.json([]);
      }),
    );

    const result = renderNewContribution('/beitraege/neu?kategorie=quotes');
    const attribution = await screen.findByPlaceholderText('Name oder Quelle');
    const quote = screen.getByLabelText(/Dein Zitat/);
    const context = screen.getByLabelText(/Kontext & Hinweise/);
    expect(attribution).toHaveAttribute('maxLength', '200');
    expect(attribution).toBeRequired();
    expect(quote).toHaveAttribute('maxLength', '20000');
    expect(context).toHaveAttribute('maxLength', '5000');
    fireEvent.change(attribution, { target: { value: saved.title } });
    fireEvent.change(quote, { target: { value: saved.body } });
    fireEvent.change(context, { target: { value: saved.context } });
    fireEvent.submit(result.container.querySelector('form')!);

    expect(await screen.findByRole('alert')).toHaveTextContent('Speichern fehlgeschlagen.');
    expect(attribution).toHaveValue(saved.title);
    expect(quote).toHaveValue(saved.body);
    expect(context).toHaveValue(saved.context);
    fireEvent.submit(result.container.querySelector('form')!);

    expect(await screen.findByText('Beitrag gespeichert')).toBeInTheDocument();
    expect(calls).toHaveLength(2);
    expect(calls[0].key).toBeTruthy();
    expect(calls[1].key).toBe(calls[0].key);
    expect(calls[0].payload).toEqual({
      idempotency_key: calls[0].key,
      category_id: 'quotes',
      title: saved.title,
      body: saved.body,
      context: saved.context,
    });
    expect(calls[1].payload).toEqual(calls[0].payload);
  });

  it.each([
    ['memories', false],
    ['photos', true],
  ] as const)('uses the linked collection without offering unrelated controls: %s', async (id, photo) => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = new URL(String(input), window.location.origin);
        if (url.pathname.endsWith('/categories'))
          return Response.json([
            category('quotes', 'quote', 'Zitate'),
            category('memories', 'memory', 'Erinnerungen'),
            category('photos', 'photo', 'Fotos'),
          ]);
        if (url.pathname.endsWith('/submissions')) return Response.json([]);
        return Response.json([]);
      }),
    );

    renderNewContribution(`/beitraege/neu?kategorie=${id}`);
    if (!photo) {
      expect(await screen.findByLabelText('Titel')).toBeInTheDocument();
      expect(screen.getByLabelText('Dein Beitrag')).toBeInTheDocument();
      expect(screen.getByLabelText(/Kontext & Hinweise/)).toBeInTheDocument();
      expect(screen.queryByLabelText(/Fotos hinzufügen/)).not.toBeInTheDocument();
      expect(screen.queryByLabelText(/Bildtext/)).not.toBeInTheDocument();
    } else {
      expect(await screen.findByLabelText(/Mindestens ein Foto/)).toBeInTheDocument();
      expect(screen.getByLabelText(/Mindestens ein Foto/)).toBeInTheDocument();
    }
    expect(screen.queryByLabelText('Abstimmung')).not.toBeInTheDocument();
    expect(screen.queryByPlaceholderText('Name oder Quelle')).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Dein Zitat/)).not.toBeInTheDocument();
  });

  it.each(['idea', 'quote', 'memory'] as const)('hides photo controls for %s collections', async (kind) => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = new URL(String(input), window.location.origin);
        if (url.pathname.endsWith('/categories')) return Response.json([category(kind, kind, kind)]);
        if (url.pathname.endsWith('/submissions')) return Response.json([]);
        return Response.json([]);
      }),
    );
    renderNewContribution(`/beitraege/neu?kategorie=${kind}`);
    await screen.findByRole('button', { name: /Beitrag einreichen/ });
    expect(screen.queryByLabelText(/Fotos hinzufügen/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Bildtext/)).not.toBeInTheDocument();
  });

  it('does not upload a stale selected photo after navigating to a text collection', async () => {
    const calls: string[] = [];
    const saved: Submission = {
      id: 'saved-memory',
      category_id: 'memories',
      author_id: student.id,
      author_name: student.name,
      title: 'Ein schöner Tag',
      body: '',
      context: '',
      status: 'pending',
      version: 1,
      created_at: '2026-10-20T10:00:00Z',
      updated_at: '2026-10-20T10:00:00Z',
      attachments: [],
    };
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(String(input), window.location.origin);
        const path = url.pathname.replace('/api/v1', '');
        calls.push(`${path}:${init?.method ?? 'GET'}`);
        if (path === '/categories')
          return Response.json([category('photos', 'photo', 'Fotos'), category('memories', 'memory', 'Erinnerungen')]);
        if (path === '/submissions' && (init?.method ?? 'GET') === 'GET') return Response.json([]);
        if (path === '/submissions' && init?.method === 'POST') return Response.json(saved, { status: 201 });
        return Response.json([]);
      }),
    );

    const result = renderNewContribution('/beitraege/neu?kategorie=photos', true);
    const chooser = await screen.findByLabelText(/Mindestens ein Foto/);
    fireEvent.change(chooser, {
      target: { files: [new File(['image'], 'moment.jpg', { type: 'image/jpeg' })] },
    });
    fireEvent.click(screen.getByRole('link', { name: 'Zur Textsammlung' }));
    fireEvent.change(await screen.findByLabelText('Titel'), { target: { value: saved.title } });
    fireEvent.submit(result.container.querySelector('form')!);

    await screen.findByText('Beitrag gespeichert');
    expect(calls).toContain('/submissions:POST');
    expect(calls.some((call) => call.endsWith('/attachments:POST'))).toBe(false);
  });
});

const quoteFixture: Submission = {
  id: 'q1',
  category_id: 'quotes',
  author_id: student.id,
  author_name: student.name,
  title: 'Herr Kurz',
  body: 'Das kommt nicht dran.',
  context: '',
  status: 'pending',
  version: 3,
  created_at: '2026-10-20T10:00:00Z',
  updated_at: '2026-10-20T10:00:00Z',
  attachments: [],
};

function renderDetail() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <Session.Provider
        value={{ user: student, consent_required: false, contact_email: 'test@abizeitbetrug.de', csrf_token: 'csrf' }}
      >
        <WorkspaceView.Provider value={['schueler', vi.fn()]}>
          <MemoryRouter initialEntries={['/beitraege/q1']}>
            <Routes>
              <Route path="/beitraege/:id" element={<ContributionDetail />} />
            </Routes>
          </MemoryRouter>
        </WorkspaceView.Provider>
      </Session.Provider>
    </QueryClientProvider>,
  );
}

describe('quote detail', () => {
  it.each(['accepted', 'withdrawn'] as const)('shows a %s quote without click-to-edit', async (status) => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const path = new URL(String(input), window.location.origin).pathname.replace('/api/v1', '');
        if (path === '/categories') return Response.json([category('quotes', 'quote', 'Zitate')]);
        if (path === '/submissions/q1') return Response.json({ ...quoteFixture, status });
        return Response.json([]);
      }),
    );
    renderDetail();
    expect(await screen.findByText('Das kommt nicht dran.')).toBeInTheDocument();
    expect(screen.getByText('Herr Kurz', { selector: 'cite' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Bearbeiten/ })).not.toBeInTheDocument();
  });

  it('shows the quote as a citation and edits it in place with the composer fields', async () => {
    let current: Submission = { ...quoteFixture };
    const patches: Record<string, unknown>[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const path = new URL(String(input), window.location.origin).pathname.replace('/api/v1', '');
        if (path === '/categories') return Response.json([category('quotes', 'quote', 'Zitate')]);
        if (path === '/submissions/q1' && init?.method === 'PATCH') {
          const payload = JSON.parse(String(init.body)) as Record<string, unknown>;
          patches.push(payload);
          current = { ...current, ...(payload as Partial<Submission>), version: current.version + 1 };
          return Response.json(current);
        }
        if (path === '/submissions/q1') return Response.json(current);
        if (path === '/submissions') return Response.json([current]);
        return Response.json([]);
      }),
    );
    renderDetail();

    const citation = await screen.findByRole('button', { name: /Bearbeiten.*Das kommt nicht dran/ });
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    fireEvent.click(citation);

    const quote = screen.getByLabelText(/Dein Zitat/);
    expect(quote).toHaveValue('Das kommt nicht dran.');
    expect(screen.getByPlaceholderText('Name oder Quelle')).toHaveValue('Herr Kurz');
    expect(screen.queryByLabelText('Abstimmung')).not.toBeInTheDocument();
    fireEvent.change(quote, { target: { value: 'Das kommt bestimmt dran.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Änderungen speichern' }));

    expect(await screen.findByRole('button', { name: /Das kommt bestimmt dran/ })).toBeInTheDocument();
    expect(patches).toEqual([
      { version: 3, title: 'Herr Kurz', body: 'Das kommt bestimmt dran.', context: '', category_id: 'quotes' },
    ]);
  });
});
