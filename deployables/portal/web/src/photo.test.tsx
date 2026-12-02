import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { Attachment, Category, Me, Revision, Submission } from './api';
import { ContributionDetail, Contributions, NewContribution } from './pages';
import { Sammlungen, SammlungDetail } from './sammlungen';
import { Session, SubmissionList, WorkspaceView, type View } from './ui';

const student: Me['user'] = {
  email: '',
  id: 'student-photo',
  name: 'Mia Foto',
  role: 'student',
  admitted: true,
  cohort_member: true,
  category_ids: [],
  created_at: '2026-09-01T00:00:00Z',
};
const manager: Me['user'] = { ...student, id: 'manager-photo', role: 'manager' };

function photoCategory(overrides: Partial<Category> = {}): Category {
  return {
    id: 'photos',
    name: 'Jahrgangsmomente',
    description: 'Unser Abschlussjahr',
    short_name: '', prompt: '', photo_tags: [],
    kind: 'photo',
    repeatable: true,
    ongoing: true,
    closes_at: null,
    status: 'open',
    allow_self_vote: false,
    email_reminders: false,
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
    ...overrides,
  };
}

function attachment(id: string, caption = ''): Attachment {
  return {
    id,
    filename: `${id}.jpg`,
    caption,
    mime_type: 'image/jpeg',
    size_bytes: 2048,
    url: `/api/v1/attachments/${id}`,
    preview_url: `/api/v1/attachments/${id}/preview`,
  };
}

function submission(overrides: Partial<Submission> = {}): Submission {
  return {
    id: 'submission-photo',
    category_id: 'photos',
    author_id: student.id,
    tag: '',
    author_name: student.name,
    title: 'Hofpause im Oktober',
    body: '',
    context: '',
    status: 'pending',
    version: 2,
    created_at: '2026-10-20T10:00:00Z',
    updated_at: '2026-10-21T10:00:00Z',
    attachments: [attachment('photo-one')],
    ...overrides,
  };
}

function revision(overrides: Partial<Revision> = {}): Revision {
  return {
    id: 'revision-one',
    version: 1,
    tag: '',
    actor_name: student.name,
    title: 'Hofpause im Oktober',
    body: '',
    context: '',
    status: 'pending',
    created_at: '2026-10-20T10:00:00Z',
    attachments: [attachment('photo-one', 'Vorheriger Bildtext')],
    ...overrides,
  };
}

function renderRoutes(path: string, user: Me['user'], view: View, routes: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const me: Me = { user, consent_required: false, csrf_token: 'csrf' };
  const workspaceView: [View, (next: View) => void] = [view, vi.fn()];
  return render(
    <QueryClientProvider client={client}>
      <Session.Provider value={me}>
        <WorkspaceView.Provider value={workspaceView}>
          <MemoryRouter initialEntries={[path]}>{routes}</MemoryRouter>
        </WorkspaceView.Provider>
      </Session.Provider>
    </QueryClientProvider>,
  );
}

describe('photo contributions', () => {
  it('requires at least one photo before creating a photo contribution', async () => {
    const calls: { path: string; method: string }[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(String(input), window.location.origin);
        calls.push({ path: `${url.pathname}${url.search}`, method: init?.method ?? 'GET' });
        if (url.pathname.endsWith('/categories')) return Response.json([photoCategory()]);
        if (url.pathname.endsWith('/submissions')) return Response.json([]);
        return Response.json([]);
      }),
    );

    const result = renderRoutes(
      '/beitraege/neu?kategorie=photos',
      student,
      'schueler',
      <Routes>
        <Route path="/beitraege/neu" element={<NewContribution />} />
      </Routes>,
    );
    await screen.findByRole('heading', { name: 'Fotos für „Jahrgangsmomente“' });
    fireEvent.submit(result.container.querySelector('form')!);

    expect(await screen.findByRole('alert')).toHaveTextContent('Bitte wähle mindestens ein Foto aus.');
    expect(calls.some((call) => call.path.endsWith('/submissions') && call.method === 'POST')).toBe(false);
  });

  it('creates the first photo atomically and retries remaining uploads without duplicating the entry', async () => {
    const calls: { path: string; method: string; body: BodyInit | null | undefined }[] = [];
    let uploads = 0;
    const previous = submission({
      id: 'previous-batch',
      title: 'Vorheriger Eintrag',
      attachments: [attachment('previous-photo', 'Ein früherer Moment')],
    });
    let created = submission({ attachments: [] });
    let didCreate = false;
    const firstFile = new File(['one'], 'hofpause.jpg', { type: 'image/jpeg' });
    const secondFile = new File(['two'], 'sonnenuntergang.png', { type: 'image/png' });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(String(input), window.location.origin);
        const path = url.pathname.replace('/api/v1', '');
        const method = init?.method ?? 'GET';
        if (path === '/categories') return Response.json([photoCategory()]);
        if (path === '/submissions' && method === 'GET')
          return Response.json(didCreate ? [previous, created] : [previous]);
        if (path === '/submissions' && method === 'POST') {
          calls.push({ path, method, body: init?.body });
          const body = init?.body as FormData;
          created = submission({
            title: firstFile.name,
            version: 1,
            attachments: [attachment('photo-first', String(body.get('caption') ?? ''))],
          });
          didCreate = true;
          return Response.json(created, { status: 201 });
        }
        if (path === `/submissions/${created.id}/attachments` && method === 'POST') {
          calls.push({ path, method, body: init?.body });
          uploads += 1;
          if (uploads === 1) {
            return Response.json({ error: { message: 'Upload nicht abgeschlossen.' } }, { status: 500 });
          }
          const body = init?.body as FormData;
          created = {
            ...created,
            version: created.version + 1,
            attachments: [...created.attachments, attachment('photo-second', String(body.get('caption') ?? ''))],
          };
          return Response.json(created);
        }
        return Response.json([]);
      }),
    );

    renderRoutes(
      '/beitraege/neu?kategorie=photos',
      student,
      'schueler',
      <Routes>
        <Route path="/beitraege/neu" element={<NewContribution />} />
        <Route path="/sammlungen/:id" element={<SammlungDetail />} />
      </Routes>,
    );
    const input = await screen.findByLabelText(/Mindestens ein Foto/);
    expect(screen.queryByLabelText('Sammlung')).not.toBeInTheDocument();
    fireEvent.change(input, { target: { files: [firstFile, secondFile] } });
    // Caption fields stay hidden until asked for, one per picked photo.
    expect(screen.queryByLabelText('Bildtext optional')).toBeNull();
    screen.getAllByRole('button', { name: /Bildtext ergänzen/ }).forEach((button) => fireEvent.click(button));
    const captions = screen.getAllByLabelText('Bildtext optional');
    expect(captions).toHaveLength(2);
    fireEvent.change(captions[0], { target: { value: 'Im Hof nach der sechsten Stunde' } });
    fireEvent.change(captions[1], { target: { value: 'Licht über dem Schulhof' } });
    fireEvent.submit(input.closest('form')!);

    expect(await screen.findByRole('alert')).toHaveTextContent('Upload nicht abgeschlossen.');
    expect(screen.getByRole('button', { name: /Weitere Fotos hochladen/ })).toBeInTheDocument();
    const createCall = calls.find((call) => call.path === '/submissions')!;
    expect(createCall.body).toBeInstanceOf(FormData);
    const createBody = createCall.body as FormData;
    expect((createBody.get('file') as File).name).toBe(firstFile.name);
    expect(createBody.get('category_id')).toBe('photos');
    expect(createBody.get('caption')).toBe('Im Hof nach der sechsten Stunde');
    expect(createBody.get('title')).toBeNull();
    expect(createBody.get('body')).toBeNull();
    expect(createBody.get('context')).toBeNull();
    const appendBody = calls.find((call) => call.path.endsWith('/attachments'))?.body as FormData;
    expect((appendBody.get('file') as File).name).toBe(secondFile.name);
    expect(appendBody.get('caption')).toBe('Licht über dem Schulhof');

    fireEvent.click(screen.getByRole('button', { name: /Weitere Fotos hochladen/ }));
    expect(await screen.findByRole('img', { name: 'Ein früherer Moment' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Im Hof nach der sechsten Stunde' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Licht über dem Schulhof' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Ein früherer Moment vergrößern' }));
    expect(screen.getByRole('link', { name: 'Original herunterladen' })).toHaveAttribute(
      'href',
      '/api/v1/attachments/previous-photo',
    );
    expect(calls.filter((call) => call.path === '/submissions' && call.method === 'POST')).toHaveLength(1);
    expect(calls.filter((call) => call.path.endsWith('/attachments') && call.method === 'POST')).toHaveLength(2);
  });

  it('adds photos to an existing pending entry in a nonrepeatable collection without creating another entry', async () => {
    const photo = photoCategory({ repeatable: false });
    const existing = submission({
      id: 'existing-pending',
      version: 4,
      attachments: [attachment('already-there', 'Schon eingereicht')],
    });
    let current = existing;
    const calls: { path: string; method: string; body?: BodyInit | null }[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(String(input), window.location.origin);
        const path = url.pathname.replace('/api/v1', '');
        const method = init?.method ?? 'GET';
        if (path === '/categories') return Response.json([photo]);
        if (path === '/submissions' && method === 'GET') return Response.json([current]);
        if (path === '/submissions' && method === 'POST') {
          calls.push({ path, method, body: init?.body });
          return Response.json(current);
        }
        if (path === `/submissions/${existing.id}/attachments` && method === 'POST') {
          calls.push({ path, method, body: init?.body });
          const body = init?.body as FormData;
          current = {
            ...current,
            version: current.version + 1,
            attachments: [
              ...current.attachments,
              attachment(`added-${current.version}`, String(body.get('caption') ?? '')),
            ],
          };
          return Response.json(current);
        }
        return Response.json([]);
      }),
    );

    renderRoutes(
      `/sammlungen/${photo.id}`,
      student,
      'schueler',
      <Routes>
        <Route path="/beitraege/neu" element={<NewContribution />} />
        <Route path="/sammlungen/:id" element={<SammlungDetail />} />
      </Routes>,
    );
    fireEvent.click(await screen.findByRole('link', { name: /Fotos hochladen/ }));
    const input = await screen.findByLabelText(/Mindestens ein Foto/);
    const firstFile = new File(['one'], 'erstes-neues-foto.jpg', { type: 'image/jpeg' });
    const secondFile = new File(['two'], 'zweites-neues-foto.png', { type: 'image/png' });
    fireEvent.change(input, { target: { files: [firstFile, secondFile] } });
    fireEvent.submit(input.closest('form')!);

    expect(await screen.findByRole('img', { name: 'Schon eingereicht' })).toBeInTheDocument();
    expect(await screen.findByRole('img', { name: 'added-4.jpg' })).toBeInTheDocument();
    expect(await screen.findByRole('img', { name: 'added-5.jpg' })).toBeInTheDocument();
    expect(calls.filter((call) => call.path === '/submissions' && call.method === 'POST')).toHaveLength(0);
    const uploads = calls.filter((call) => call.path === `/submissions/${existing.id}/attachments`);
    expect(uploads).toHaveLength(2);
    expect(uploads.map((call) => (call.body as FormData).get('version'))).toEqual(['4', '5']);
    expect(uploads.map((call) => ((call.body as FormData).get('file') as File).name)).toEqual([
      'erstes-neues-foto.jpg',
      'zweites-neues-foto.png',
    ]);
  });

  it.each([false, true])(
    'preserves caption drafts when another tab changed the version and hides history from students: %s',
    async (conflictFirst) => {
      const photo = photoCategory();
      const initial = submission({ attachments: [attachment('photo-one')] });
      const history = revision();
      const writes: { path: string; method: string; body?: unknown }[] = [];
      let current = initial;
      vi.stubGlobal(
        'fetch',
        vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
          const url = new URL(String(input), window.location.origin);
          const path = url.pathname.replace('/api/v1', '');
          const method = init?.method ?? 'GET';
          if (path === '/categories') return Response.json([photo]);
          if (path === '/submissions' && method === 'GET') return Response.json([current]);
          if (path === `/submissions/${current.id}` && method === 'GET') return Response.json(current);
          if (path === `/submissions/${current.id}/revisions`) return Response.json([history]);
          if (path === `/submissions/${current.id}/corrections`) return Response.json([]);
          if (path.startsWith(`/submissions/${current.id}/attachments/`) && method === 'PATCH') {
            const body = JSON.parse(String(init?.body)) as { version: number; caption: string };
            writes.push({ path, method, body });
            if (conflictFirst && writes.length === 1) {
              current = { ...current, version: current.version + 1 };
              return Response.json(
                { error: { code: 'conflict', message: 'Der Beitrag wurde inzwischen geändert.' } },
                { status: 409 },
              );
            }
            current = {
              ...current,
              version: current.version + 1,
              attachments: current.attachments.map((item) =>
                item.id === 'photo-one' ? { ...item, caption: body.caption } : item,
              ),
            };
            return Response.json(current);
          }
          return Response.json([]);
        }),
      );

      renderRoutes(
        `/beitraege/${initial.id}`,
        student,
        'schueler',
        <Routes>
          <Route path="/beitraege/:id" element={<ContributionDetail />} />
        </Routes>,
      );
      expect(await screen.findByRole('heading', { name: /^Deine Fotos/ })).toBeInTheDocument();
      expect(screen.queryByText('Kein Text hinzugefügt.')).toBeNull();
      expect(screen.queryByRole('button', { name: /Bearbeiten/ })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Foto entfernen' })).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Bildtext ergänzen' }));
      fireEvent.change(screen.getByLabelText('Bildtext'), { target: { value: 'Unser letzter warmer Oktobertag' } });
      fireEvent.submit(screen.getByLabelText('Bildtext').closest('form')!);

      await waitFor(() => expect(writes).toHaveLength(1));
      if (conflictFirst) {
        await screen.findByRole('alert');
        expect(screen.getByLabelText('Bildtext')).toHaveValue('Unser letzter warmer Oktobertag');
        fireEvent.click(screen.getByRole('button', { name: 'Bildtext speichern' }));
      }
      expect(await screen.findByText('Unser letzter warmer Oktobertag', { selector: 'p' })).toBeInTheDocument();
      expect(writes).toHaveLength(conflictFirst ? 2 : 1);
      expect(writes.at(-1)).toEqual({
        path: `/submissions/${initial.id}/attachments/photo-one`,
        method: 'PATCH',
        body: { version: initial.version + (conflictFirst ? 1 : 0), caption: 'Unser letzter warmer Oktobertag' },
      });
      expect(screen.queryByRole('heading', { name: 'Versionsverlauf' })).toBeNull();
      expect(vi.mocked(fetch).mock.calls.some(([input]) => String(input).endsWith('/revisions'))).toBe(false);
    },
  );

  it('shows captions read-only to editorial readers', async () => {
    const photo = photoCategory();
    const item = submission({ attachments: [attachment('photo-one', 'Alle haben gelacht.')] });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = new URL(String(input), window.location.origin);
        const path = url.pathname.replace('/api/v1', '');
        if (path === '/categories') return Response.json([photo]);
        if (path === '/submissions' || path === `/submissions/${item.id}/revisions`) return Response.json([]);
        if (path === `/submissions/${item.id}`) return Response.json(item);
        if (path === `/submissions/${item.id}/corrections`) return Response.json([]);
        return Response.json([]);
      }),
    );

    renderRoutes(
      `/redaktion/beitraege/${item.id}`,
      manager,
      'redaktion',
      <Routes>
        <Route path="/redaktion/beitraege/:id" element={<ContributionDetail />} />
      </Routes>,
    );

    expect(await screen.findByText('Alle haben gelacht.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Bildtext/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Foto entfernen' })).toBeNull();
  });

  it('keeps legacy photos visible and editable on text contributions without offering uploads', async () => {
    const memory = photoCategory({ id: 'memories', name: 'Erinnerungen', kind: 'memory' });
    const legacy = submission({
      id: 'legacy-memory',
      category_id: memory.id,
      attachments: [attachment('legacy-photo', 'Altes Foto')],
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = new URL(String(input), window.location.origin);
        const path = url.pathname.replace('/api/v1', '');
        if (path === '/categories') return Response.json([memory]);
        if (path === '/submissions') return Response.json([legacy]);
        if (path === `/submissions/${legacy.id}`) return Response.json(legacy);
        if (path === `/submissions/${legacy.id}/revisions`) return Response.json([]);
        if (path === `/submissions/${legacy.id}/corrections`) return Response.json([]);
        return Response.json([]);
      }),
    );
    renderRoutes(
      `/beitraege/${legacy.id}`,
      student,
      'schueler',
      <Routes>
        <Route path="/beitraege/:id" element={<ContributionDetail />} />
      </Routes>,
    );
    expect(await screen.findByText('Altes Foto')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Foto entfernen' })).toBeInTheDocument();
    expect(screen.queryByLabelText(/Foto hinzufügen/)).not.toBeInTheDocument();
  });

  it.each(['idea', 'quote', 'memory'] as const)('hides the empty photo section on %s details', async (kind) => {
    const textCategory = photoCategory({ id: kind, name: kind, kind });
    const textSubmission = submission({
      id: `empty-${kind}`,
      category_id: kind,
      attachments: [],
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = new URL(String(input), window.location.origin);
        const path = url.pathname.replace('/api/v1', '');
        if (path === '/categories') return Response.json([textCategory]);
        if (path === '/submissions') return Response.json([textSubmission]);
        if (path === `/submissions/${textSubmission.id}`) return Response.json(textSubmission);
        if (path === `/submissions/${textSubmission.id}/revisions`) return Response.json([]);
        if (path === `/submissions/${textSubmission.id}/corrections`) return Response.json([]);
        return Response.json([]);
      }),
    );
    renderRoutes(
      `/beitraege/${textSubmission.id}`,
      student,
      'schueler',
      <Routes>
        <Route path="/beitraege/:id" element={<ContributionDetail />} />
      </Routes>,
    );
    expect(await screen.findByRole('heading', { name: textSubmission.title })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /^Fotos/ })).not.toBeInTheDocument();
  });

  it('limits an attached text contribution move to its current category and photo collections', async () => {
    const currentCategory = photoCategory({ id: 'memories', name: 'Erinnerungen', kind: 'memory' });
    const otherTextCategory = photoCategory({ id: 'quotes', name: 'Zitate', kind: 'quote' });
    const photo = photoCategory();
    const legacy = submission({ id: 'attached-text', category_id: 'memories' });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = new URL(String(input), window.location.origin);
        const path = url.pathname.replace('/api/v1', '');
        if (path === '/categories') return Response.json([currentCategory, otherTextCategory, photo]);
        if (path === '/submissions') return Response.json([legacy]);
        if (path === `/submissions/${legacy.id}`) return Response.json(legacy);
        if (path === `/submissions/${legacy.id}/revisions`) return Response.json([]);
        if (path === `/submissions/${legacy.id}/corrections`) return Response.json([]);
        return Response.json([]);
      }),
    );
    renderRoutes(
      `/beitraege/${legacy.id}`,
      student,
      'schueler',
      <Routes>
        <Route path="/beitraege/:id" element={<ContributionDetail />} />
      </Routes>,
    );
    fireEvent.click(await screen.findByRole('button', { name: /Bearbeiten/ }));
    const options = within(screen.getByLabelText('Sammlung'))
      .getAllByRole('option')
      .map((option) => option.textContent);
    expect(options).toEqual(['Erinnerungen', 'Jahrgangsmomente']);
  });

  it('edits a pending photo through its own batch and refreshed version, while protecting accepted photos', async () => {
    const photo = photoCategory();
    const firstBatch = submission({
      id: 'batch-one',
      version: 3,
      attachments: [attachment('photo-one', 'Einzelnes Foto')],
    });
    const secondBatch = submission({
      id: 'batch-two',
      version: 7,
      attachments: [attachment('photo-two', 'Zweites Foto'), attachment('photo-three', 'Drittes Foto')],
    });
    const acceptedBatch = submission({
      id: 'accepted-batch',
      status: 'accepted',
      attachments: [attachment('accepted-photo', 'Angenommenes Foto')],
    });
    let current = [firstBatch, secondBatch, acceptedBatch];
    const writes: { path: string; method: string; body: { version: number; caption?: string } }[] = [];
    const withdrawals: { version: number; status: string }[] = [];
    let conflictReturned = false;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(String(input), window.location.origin);
        const path = url.pathname.replace('/api/v1', '');
        const method = init?.method ?? 'GET';
        if (path === '/categories') return Response.json([photo]);
        if (path === '/submissions' && method === 'GET') return Response.json(current);
        if (path === '/submissions/batch-one/status') {
          const body = JSON.parse(String(init?.body)) as { version: number; status: string };
          withdrawals.push(body);
          current = current.map((entry) =>
            entry.id === 'batch-one' ? { ...entry, version: entry.version + 1, status: 'withdrawn' as const } : entry,
          );
          return Response.json(current.find((entry) => entry.id === 'batch-one'));
        }
        if (path.startsWith('/submissions/batch-two/attachments/')) {
          const body = JSON.parse(String(init?.body)) as { version: number; caption?: string };
          writes.push({ path, method, body });
          if (method === 'PATCH' && !conflictReturned) {
            conflictReturned = true;
            current = current.map((entry) =>
              entry.id === 'batch-two' ? { ...entry, version: entry.version + 1 } : entry,
            );
            return Response.json(
              { error: { code: 'conflict', message: 'Der Beitrag wurde inzwischen geändert.' } },
              { status: 409 },
            );
          }
          if (method === 'PATCH') {
            current = current.map((entry) =>
              entry.id === 'batch-two'
                ? {
                    ...entry,
                    version: entry.version + 1,
                    attachments: entry.attachments.map((item) =>
                      item.id === 'photo-two' ? { ...item, caption: body.caption ?? '' } : item,
                    ),
                  }
                : entry,
            );
            return Response.json(current.find((entry) => entry.id === 'batch-two'));
          }
          if (method === 'DELETE') {
            current = current.map((entry) =>
              entry.id === 'batch-two'
                ? {
                    ...entry,
                    version: entry.version + 1,
                    attachments: entry.attachments.filter((item) => item.id !== 'photo-three'),
                  }
                : entry,
            );
            return Response.json(current.find((entry) => entry.id === 'batch-two'));
          }
        }
        return Response.json([]);
      }),
    );

    renderRoutes(
      `/sammlungen/${photo.id}`,
      student,
      'schueler',
      <Routes>
        <Route path="/sammlungen/:id" element={<SammlungDetail />} />
      </Routes>,
    );

    await screen.findByRole('img', { name: 'Einzelnes Foto' });
    const singleFigure = screen.getByRole('img', { name: 'Einzelnes Foto' }).closest('figure')!;
    const editableFigure = screen.getByRole('img', { name: 'Zweites Foto' }).closest('figure')!;
    const removableFigure = screen.getByRole('img', { name: 'Drittes Foto' }).closest('figure')!;
    const acceptedFigure = screen.getByRole('img', { name: 'Angenommenes Foto' }).closest('figure')!;
    expect(within(acceptedFigure).queryByRole('button', { name: /Bildtext/ })).toBeNull();
    expect(within(acceptedFigure).queryByRole('button', { name: 'Foto entfernen' })).toBeNull();

    fireEvent.click(within(editableFigure).getByRole('button', { name: 'Bildtext bearbeiten' }));
    fireEvent.change(within(editableFigure).getByLabelText('Bildtext'), { target: { value: 'Korrigierter Bildtext' } });
    fireEvent.click(within(editableFigure).getByRole('button', { name: 'Bildtext speichern' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Der Beitrag wurde inzwischen geändert.');
    fireEvent.click(within(editableFigure).getByRole('button', { name: 'Bildtext speichern' }));
    expect(await screen.findByText('Korrigierter Bildtext', { selector: 'p' })).toBeInTheDocument();
    expect(writes.slice(0, 2)).toEqual([
      {
        path: '/submissions/batch-two/attachments/photo-two',
        method: 'PATCH',
        body: { version: 7, caption: 'Korrigierter Bildtext' },
      },
      {
        path: '/submissions/batch-two/attachments/photo-two',
        method: 'PATCH',
        body: { version: 8, caption: 'Korrigierter Bildtext' },
      },
    ]);

    fireEvent.click(within(removableFigure).getByRole('button', { name: 'Foto entfernen' }));
    expect(writes).toHaveLength(2);
    fireEvent.click(within(removableFigure).getByRole('button', { name: 'Entfernen' }));
    await waitFor(() => expect(writes).toHaveLength(3));
    expect(writes[2]).toEqual({
      path: '/submissions/batch-two/attachments/photo-three',
      method: 'DELETE',
      body: { version: 9 },
    });
    await waitFor(() => expect(screen.queryByRole('img', { name: 'Drittes Foto' })).toBeNull());

    // The enlarged view offers the same confirmed removal.
    fireEvent.click(screen.getByRole('button', { name: 'Korrigierter Bildtext vergrößern' }));
    const lightbox = screen.getByRole('dialog');
    fireEvent.click(within(lightbox).getByRole('button', { name: 'Foto entfernen' }));
    fireEvent.click(
      within(within(lightbox).getByRole('group', { name: 'Entfernen bestätigen' })).getByRole('button', {
        name: 'Abbrechen',
      }),
    );
    expect(within(lightbox).queryByRole('group')).toBeNull();
    fireEvent.click(within(lightbox).getByRole('button', { name: 'Schließen' }));
    expect(screen.queryByRole('dialog')).toBeNull();

    // The last photo of a batch cannot be deleted on its own; removing it withdraws the batch after confirmation.
    fireEvent.click(within(singleFigure).getByRole('button', { name: 'Foto entfernen' }));
    const confirmation = within(singleFigure).getByRole('group', { name: 'Entfernen bestätigen' });
    expect(confirmation).toHaveTextContent('zurückgezogen');
    fireEvent.click(within(confirmation).getByRole('button', { name: 'Abbrechen' }));
    expect(withdrawals).toHaveLength(0);
    fireEvent.click(within(singleFigure).getByRole('button', { name: 'Foto entfernen' }));
    fireEvent.click(within(singleFigure).getByRole('button', { name: 'Entfernen' }));
    await waitFor(() => expect(withdrawals).toEqual([{ version: 3, status: 'withdrawn' }]));
    expect(writes).toHaveLength(3);
    await waitFor(() => expect(screen.queryByRole('img', { name: 'Einzelnes Foto' })).toBeNull());
  });

  it('flattens photos from the student’s own batches, while editorial collection readers see every photo', async () => {
    const photo = photoCategory();
    const own = submission({
      id: 'own-photo',
      title: 'Mias Bild',
      attachments: [attachment('own-image', 'Mias Moment'), attachment('own-image-two', 'Mias zweiter Moment')],
    });
    const ownSecondBatch = submission({
      id: 'own-second-batch',
      title: 'Mias weiterer Eintrag',
      attachments: [attachment('own-image-three', 'Mias dritter Moment')],
    });
    const other = submission({
      id: 'other-photo',
      author_id: 'student-other',
      author_name: 'Noah Beispiel',
      title: 'Noahs Bild',
      attachments: [attachment('other-image', 'Noahs Moment')],
    });
    const legacy = submission({
      id: 'legacy-photo',
      title: 'Voriger Eintrag',
      attachments: [],
      body: 'Ein älterer Textbeitrag.',
    });
    const all = [own, ownSecondBatch, other, legacy];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = new URL(String(input), window.location.origin);
        if (url.pathname.endsWith('/categories')) return Response.json([photo]);
        if (url.pathname.endsWith('/submissions')) return Response.json(all);
        return Response.json([]);
      }),
    );

    renderRoutes(
      `/sammlungen/${photo.id}`,
      student,
      'schueler',
      <Routes>
        <Route path="/sammlungen" element={<Sammlungen />} />
        <Route path="/sammlungen/:id" element={<SammlungDetail />} />
      </Routes>,
    );
    expect(await screen.findByRole('img', { name: 'Mias Moment' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Mias zweiter Moment' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Mias dritter Moment' })).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: 'Noahs Moment' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Mias Moment vergrößern' }));
    const lightbox = screen.getByRole('dialog', { name: 'Mias Moment' });
    expect(within(lightbox).getByRole('link', { name: 'Original herunterladen' })).toHaveAttribute(
      'href',
      '/api/v1/attachments/own-image',
    );
    fireEvent.click(within(lightbox).getByRole('button', { name: 'Schließen' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByRole('link', { name: 'Details & Verlauf' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Foto ergänzen' })).toHaveAttribute('href', '/beitraege/legacy-photo');
    cleanup();

    renderRoutes(
      `/sammlungen/${photo.id}`,
      manager,
      'redaktion',
      <Routes>
        <Route path="/sammlungen" element={<Sammlungen />} />
        <Route path="/sammlungen/:id" element={<SammlungDetail />} />
      </Routes>,
    );
    expect(await screen.findByRole('img', { name: 'Mias Moment' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Mias dritter Moment' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Noahs Moment' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Voriger Eintrag/ })).toHaveAttribute(
      'href',
      '/redaktion/beitraege/legacy-photo',
    );
    expect(
      within(screen.getByRole('img', { name: 'Noahs Moment' }).closest('figure')!).getByRole('link', {
        name: 'Beitrag öffnen',
      }),
    ).toHaveAttribute('href', '/redaktion/beitraege/other-photo');
  });

  it('groups photo submissions by collection with a total count and keeps ordinary contributions listed', async () => {
    const photo = photoCategory();
    const text = photoCategory({ id: 'stories', name: 'Geschichten', kind: 'memory' });
    const firstBatch = submission({
      id: 'photo-batch-one',
      title: 'Erster Fototermin',
      attachments: [attachment('one-a', 'Sommerfest'), attachment('one-b', 'Mias Bildtext')],
    });
    const secondBatch = submission({
      id: 'photo-batch-two',
      title: 'Zweiter Fototermin',
      attachments: [attachment('two-a', 'ferienabend.jpg')],
    });
    const textEntry = submission({ id: 'text-entry', category_id: text.id, title: 'Mein Textbeitrag' });
    const otherPhoto = submission({
      id: 'other-student',
      author_id: 'student-other',
      attachments: [attachment('other-photo')],
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = new URL(String(input), window.location.origin);
        if (url.pathname.endsWith('/categories')) return Response.json([photo, text]);
        if (url.pathname.endsWith('/submissions'))
          return Response.json([firstBatch, secondBatch, textEntry, otherPhoto]);
        return Response.json([]);
      }),
    );

    renderRoutes(
      '/beitraege',
      student,
      'schueler',
      <Routes>
        <Route path="/beitraege" element={<Contributions />} />
      </Routes>,
    );

    const collectionLink = await screen.findByRole('link', { name: /Jahrgangsmomente/ });
    expect(collectionLink).toHaveAttribute('href', '/sammlungen/photos');
    expect(collectionLink).toHaveTextContent('3 Fotos');
    expect(screen.queryByRole('link', { name: /Erster Fototermin|Zweiter Fototermin/ })).toBeNull();
    expect(screen.getByRole('link', { name: /Mein Textbeitrag/ })).toHaveAttribute('href', '/beitraege/text-entry');

    const search = screen.getByRole('searchbox', { name: 'Suchen' });
    fireEvent.change(search, { target: { value: 'Mias Bildtext' } });
    expect(await screen.findByRole('link', { name: /Jahrgangsmomente/ })).toBeInTheDocument();
    fireEvent.change(search, { target: { value: 'ferienabend.jpg' } });
    expect(await screen.findByRole('link', { name: /Jahrgangsmomente/ })).toBeInTheDocument();
    fireEvent.change(search, { target: { value: 'Jahrgangsmomente' } });
    expect(await screen.findByRole('link', { name: /Jahrgangsmomente/ })).toBeInTheDocument();
  });

  it('groups all photo batches before applying the five-row dashboard limit', async () => {
    const photo = photoCategory();
    const story = photoCategory({ id: 'stories', name: 'Geschichten', kind: 'memory' });
    const batches = Array.from({ length: 6 }, (_, index) =>
      submission({
        id: `photo-batch-${index + 1}`,
        title: `Fotobeitrag ${index + 1}`,
        attachments: [attachment(`dashboard-photo-${index + 1}`)],
      }),
    );
    const other = submission({ id: 'story-entry', category_id: story.id, title: 'Noch eine Geschichte' });

    renderRoutes(
      '/',
      student,
      'schueler',
      <SubmissionList items={[...batches, other]} categories={[photo, story]} limit={5} />,
    );

    const collectionLink = await screen.findByRole('link', { name: /Jahrgangsmomente/ });
    expect(collectionLink).toHaveAttribute('href', '/sammlungen/photos');
    expect(collectionLink).toHaveTextContent('6 Fotos');
    expect(screen.getByRole('link', { name: /Noch eine Geschichte/ })).toHaveAttribute(
      'href',
      '/beitraege/story-entry',
    );
    expect(screen.getAllByRole('link')).toHaveLength(2);
  });
});
