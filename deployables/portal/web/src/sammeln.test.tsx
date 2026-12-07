import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Category, Me, Submission } from './api';
import { ContributionDetail, Contributions, NewContribution } from './pages';
import { titleFromText } from './Sammeln';
import { Session, studentStatus, studentStatusLabel } from './ui';

const student: Me['user'] = {
  id: 'student-sammeln',
  name: 'Mia Sammeln',
  role: 'student',
  status: 'active' as const,
  category_ids: [],
  created_at: '2026-09-01T00:00:00Z',
};

function category(id: string, kind: Category['kind'], name: string, overrides: Partial<Category> = {}): Category {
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
    allow_phrases: false,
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

function submission(id: string, categoryId: string, overrides: Partial<Submission> = {}): Submission {
  return {
    id,
    category_id: categoryId,
    author_id: student.id,
    author_name: student.name,
    title: `Titel ${id}`,
    body: `Text ${id}`,
    context: '',
    tag: '',
    status: 'pending',
    version: 1,
    created_at: '2026-10-20T10:00:00Z',
    updated_at: '2026-10-20T10:00:00Z',
    attachments: [],
    ...overrides,
  };
}

const photo = (id: string) => ({
  id,
  filename: `${id}.jpg`,
  caption: `Bild ${id}`,
  mime_type: 'image/jpeg',
  size_bytes: 1024,
  url: `/api/v1/attachments/${id}`,
  preview_url: `/api/v1/attachments/${id}/preview`,
});

function render_(path: string, routes = <Route path="/beitraege/neu" element={<NewContribution />} />) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const me: Me = { user: student, consent_required: false, contact_email: 'test@abizeitbetrug.de', csrf_token: 'csrf' };
  return render(
    <QueryClientProvider client={client}>
      <Session.Provider value={me}>
        <MemoryRouter initialEntries={[path]}>
          <Routes>{routes}</Routes>
        </MemoryRouter>
      </Session.Provider>
    </QueryClientProvider>,
  );
}

type Posted = { path: string; method: string; body: BodyInit | null | undefined };
function install(categories: Category[], submissions: Submission[]) {
  const posted: Posted[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = new URL(String(input), window.location.origin).pathname.replace('/api/v1', '');
      const method = init?.method ?? 'GET';
      if (path === '/categories') return Response.json(categories);
      if (path === '/submissions' && method === 'GET') return Response.json(submissions);
      if (path === '/me/ballots') return Response.json([]);
      if (method !== 'GET') {
        posted.push({ path, method, body: init?.body });
        return Response.json(submission('new', 'x'), { status: 201 });
      }
      return Response.json([]);
    }),
  );
  return posted;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('memories and ideas: one text field, pills pick the Sammlung', () => {
  const memories = [
    category('schoen', 'memory', 'Schönste Erinnerung', { description: 'Was war dein bester Moment?' }),
    category('peinlich', 'memory', 'Peinlichster Moment', { description: 'Was willst du nie vergessen?' }),
    category('einmalig', 'memory', 'Einmal im Leben', { repeatable: false, description: 'Nur eine' }),
    category('geschlossen', 'memory', 'Vorbei', { status: 'closed' }),
    category('ideen', 'idea', 'Abistreich'),
  ];

  it('offers only open Sammlungen the student can still add to, with the prompt as placeholder', async () => {
    install(memories, [submission('belegt', 'einmalig')]);
    render_('/beitraege/neu?kategorie=peinlich');

    const group = await screen.findByRole('radiogroup', { name: 'Welche Art?' });
    const pills = within(group).getAllByRole('radio');
    expect(pills.map((pill) => pill.textContent)).toEqual(['Schönste Erinnerung', 'Peinlichster Moment']);
    expect(pills[1]).toHaveAttribute('aria-checked', 'true');
    expect(pills[0]).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByLabelText('Dein Beitrag')).toHaveAttribute('placeholder', 'Was willst du nie vergessen?');
  });

  it('keeps what was written when switching and sends it under the chosen Sammlung with a title from its first line', async () => {
    const posted = install(memories, []);
    render_('/beitraege/neu?kategorie=schoen');

    const text = await screen.findByLabelText('Dein Beitrag');
    const long = `${'Die Abifahrt nach Rom war ein langes Abenteuer voller Missverständnisse'} und Pizza.\nZweite Zeile`;
    fireEvent.change(text, { target: { value: long } });
    fireEvent.click(screen.getByRole('radio', { name: 'Peinlichster Moment' }));
    expect(screen.getByLabelText('Dein Beitrag')).toHaveValue(long);
    expect(screen.getByLabelText('Dein Beitrag')).toHaveAttribute('placeholder', 'Was willst du nie vergessen?');
    fireEvent.click(screen.getByRole('button', { name: /Beitrag einreichen/ }));

    await waitFor(() => expect(posted).toHaveLength(1));
    const payload = JSON.parse(String(posted[0]!.body));
    expect(payload).toMatchObject({ category_id: 'peinlich', body: long, context: '' });
    expect(payload.title.length).toBeLessThanOrEqual(81);
    expect(long.startsWith(payload.title.replace(/…$/, ''))).toBe(true);
    // The form starts over after sending.
    await waitFor(() => expect(screen.getByLabelText('Dein Beitrag')).toHaveValue(''));
  });

  it('labels every entry under "Von dir" with its Sammlung and shows only Eingereicht or Zurückgenommen', async () => {
    install(memories, [
      submission('a', 'schoen', { status: 'accepted', body: 'Text eins' }),
      submission('b', 'peinlich', { status: 'rejected', body: 'Text zwei' }),
      submission('c', 'peinlich', { status: 'pending', body: 'Noch offen' }),
      submission('d', 'schoen', { status: 'withdrawn', body: 'Selbst zurückgenommen' }),
      submission('e', 'ideen', { body: 'Eine Idee' }),
      submission('f', 'schoen', { author_id: 'someone-else', body: 'Fremder Text' }),
    ]);
    render_('/beitraege/neu?kategorie=schoen');

    const own = await screen.findByRole('region', { name: 'Von dir' });
    expect(within(own).getAllByRole('link')).toHaveLength(4);
    expect(within(own).getAllByText('Schönste Erinnerung')).toHaveLength(2);
    expect(within(own).getAllByText('Peinlichster Moment')).toHaveLength(2);
    expect(within(own).getAllByText(/Eingereicht/)).toHaveLength(3);
    expect(within(own).getAllByText(/Zurückgenommen/)).toHaveLength(1);
    expect(screen.queryByText(/Angenommen|Abgelehnt/i)).toBeNull();
    // Entries from the other kind and from other people never show up.
    expect(within(own).queryByText('Eine Idee')).toBeNull();
    expect(screen.queryByText('Fremder Text')).toBeNull();
  });

  it('explains a filled one-off Sammlung instead of offering a form', async () => {
    install(memories, [submission('belegt', 'einmalig')]);
    render_('/beitraege/neu?kategorie=einmalig');
    // The other open Sammlungen of the kind stay available through the pills.
    expect(await screen.findByRole('radiogroup', { name: 'Welche Art?' })).toBeInTheDocument();
    cleanup();

    install(
      [category('einmalig', 'memory', 'Einmal im Leben', { repeatable: false })],
      [submission('belegt', 'einmalig')],
    );
    render_('/beitraege/neu?kategorie=einmalig');
    expect(await screen.findByText(/Du hast bereits einen Beitrag/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Dein Beitrag')).toBeNull();
  });
});

describe('photo Stichwort', () => {
  const photos = category('fotos', 'photo', 'Jahrgangsmomente');
  const earlier = [
    submission('m1', 'fotos', {
      tag: 'Mottowoche',
      body: '',
      attachments: [photo('p1')],
      updated_at: '2026-10-22T10:00:00Z',
    }),
    submission('m2', 'fotos', {
      tag: 'Abistreich',
      body: '',
      attachments: [photo('p2')],
      updated_at: '2026-10-21T10:00:00Z',
    }),
    submission('m3', 'fotos', { tag: '', body: '', attachments: [photo('p3')], updated_at: '2026-10-20T10:00:00Z' }),
    submission('m4', 'fotos', { tag: 'Zurück', body: '', status: 'withdrawn', attachments: [photo('p4')] }),
    submission('m5', 'fotos', { tag: 'Fremd', body: '', author_id: 'other', attachments: [photo('p5')] }),
  ];
  const file = new File(['x'], 'hof.jpg', { type: 'image/jpeg' });
  const pick = async () => {
    const input = await screen.findByLabelText(/Mindestens ein Foto/);
    fireEvent.change(input, { target: { files: [file] } });
    return input.closest('form')!;
  };

  it('pills come from the student’s own earlier tags; typing unpicks the pill and the tag is sent', async () => {
    const posted = install([photos], earlier);
    render_('/beitraege/neu?kategorie=fotos');
    const form = await pick();

    const tagPills = within(screen.getByRole('radiogroup', { name: 'Stichwort wählen' })).getAllByRole('radio');
    expect(tagPills.map((pill) => pill.textContent)).toEqual(['Mottowoche', 'Abistreich']);
    fireEvent.click(tagPills[0]!);
    expect(tagPills[0]).toHaveAttribute('aria-checked', 'true');
    fireEvent.change(screen.getByLabelText('Eigenes Stichwort'), { target: { value: '  Sommerfest ' } });
    expect(tagPills[0]).toHaveAttribute('aria-checked', 'false');
    fireEvent.submit(form);

    await waitFor(() => expect(posted).toHaveLength(1));
    const body = posted[0]!.body as FormData;
    expect(body.get('tag')).toBe('Sommerfest');
    expect(body.get('category_id')).toBe('fotos');
  });

  it('sends no tag at all when none is given, and a picked pill when one is', async () => {
    const posted = install([photos], earlier);
    render_('/beitraege/neu?kategorie=fotos');
    fireEvent.submit(await pick());
    await waitFor(() => expect(posted).toHaveLength(1));
    expect((posted[0]!.body as FormData).has('tag')).toBe(false);
    cleanup();

    const again = install([photos], earlier);
    render_('/beitraege/neu?kategorie=fotos');
    const form = await pick();
    fireEvent.click(
      within(screen.getByRole('radiogroup', { name: 'Stichwort wählen' })).getByRole('radio', { name: 'Abistreich' }),
    );
    fireEvent.submit(form);
    await waitFor(() => expect(again).toHaveLength(1));
    expect((again[0]!.body as FormData).get('tag')).toBe('Abistreich');
  });

  it('groups own photos under "Von dir" by Stichwort, untagged last, without withdrawn batches or other people’s', async () => {
    install([photos], earlier);
    render_('/beitraege/neu?kategorie=fotos');
    const own = await screen.findByRole('region', { name: 'Von dir' });
    const headings = within(own).getAllByRole('heading', { level: 3 });
    expect(headings.map((heading) => heading.textContent)).toEqual([
      'Mottowoche (1)',
      'Abistreich (1)',
      'Ohne Stichwort (1)',
    ]);
    const groups = headings.map((heading) => heading.closest('section')!);
    expect(within(own).queryByText(/Zurück/)).toBeNull();
    expect(screen.queryByRole('img', { name: 'Bild p5' })).toBeNull();
    expect(screen.queryByRole('img', { name: 'Bild p4' })).toBeNull();
    expect(within(groups[0]!).getByRole('img', { name: 'Bild p1' })).toBeInTheDocument();
    expect(within(groups[2]!).getByRole('img', { name: 'Bild p3' })).toBeInTheDocument();
  });

  it('prefills the tag of the batch photos are added to and changes it before uploading', async () => {
    const once = category('einmal', 'photo', 'Einmal Fotos', { repeatable: false });
    const posted = install(
      [once],
      [submission('mine', 'einmal', { tag: 'Mottowoche', body: '', attachments: [photo('p1')] })],
    );
    render_('/beitraege/neu?kategorie=einmal');
    const form = await pick();
    const own = screen.getByRole('radiogroup', { name: 'Stichwort wählen' });
    expect(within(own).getByRole('radio', { name: 'Mottowoche' })).toHaveAttribute('aria-checked', 'true');
    fireEvent.change(screen.getByLabelText('Eigenes Stichwort'), { target: { value: 'Abschied' } });
    fireEvent.submit(form);

    await waitFor(() => expect(posted.length).toBeGreaterThanOrEqual(1));
    expect(posted[0]).toMatchObject({ path: '/submissions/mine', method: 'PATCH' });
    expect(JSON.parse(String(posted[0]!.body))).toMatchObject({ tag: 'Abschied', version: 1, body: '' });
  });
});

describe('students see only Eingereicht or Zurückgenommen', () => {
  it('maps every editorial status to one of the two', () => {
    expect(['pending', 'accepted', 'rejected'].map((s) => studentStatus(s as Submission['status']))).toEqual([
      'pending',
      'pending',
      'pending',
    ]);
    expect(studentStatus('withdrawn')).toBe('withdrawn');
    expect(studentStatusLabel('accepted')).toBe('Eingereicht');
    expect(studentStatusLabel('rejected')).toBe('Eingereicht');
    expect(studentStatusLabel('withdrawn')).toBe('Zurückgenommen');
  });

  it('shows no editorial status in the own list and filters by the two student states', async () => {
    install(
      [category('m', 'memory', 'Erinnerungen')],
      [
        submission('a', 'm', { status: 'accepted', title: 'Angenommen A' }),
        submission('b', 'm', { status: 'rejected', title: 'Abgelehnt B' }),
        submission('c', 'm', { status: 'pending', title: 'Offen C' }),
        submission('d', 'm', { status: 'withdrawn', title: 'Zurück D' }),
      ],
    );
    render_('/beitraege', <Route path="/beitraege" element={<Contributions />} />);

    await screen.findByText('Angenommen A');
    expect(screen.getAllByText('Eingereicht', { selector: 'span' })).toHaveLength(3);
    expect(screen.getAllByText('Zurückgenommen', { selector: 'span' })).toHaveLength(1);
    expect(screen.queryByText(/angenommen|abgelehnt/i, { selector: 'span, option' })).toBeNull();
    const options = within(screen.getByLabelText('Status'))
      .getAllByRole('option')
      .map((o) => o.textContent);
    expect(options).toEqual(['Alle Status', 'Abgestimmt', 'Eingereicht', 'Zurückgenommen']);

    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'pending' } });
    expect(screen.queryByText('Zurück D')).toBeNull();
    expect(screen.getByText('Abgelehnt B')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'withdrawn' } });
    expect(screen.getByText('Zurück D')).toBeInTheDocument();
    expect(screen.queryByText('Abgelehnt B')).toBeNull();
  });

  it('shows an accepted contribution on its page as Eingereicht', async () => {
    const accepted = submission('acc', 'm', { status: 'accepted', title: 'Das Fest' });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const path = new URL(String(input), window.location.origin).pathname.replace('/api/v1', '');
        if (path === '/categories') return Response.json([category('m', 'memory', 'Erinnerungen')]);
        if (path === '/submissions/acc') return Response.json(accepted);
        if (path === '/submissions') return Response.json([accepted]);
        return Response.json([]);
      }),
    );
    render_('/beitraege/acc', <Route path="/beitraege/:id" element={<ContributionDetail />} />);
    await screen.findByRole('heading', { name: 'Das Fest' });
    expect(screen.getByText('Eingereicht')).toBeInTheDocument();
    expect(screen.queryByText(/Angenommen/)).toBeNull();
  });
});

describe('titleFromText', () => {
  it('uses the first non-empty line, cut at a word, and falls back to the collection name', () => {
    expect(titleFromText('\n  Hallo   Welt \nzweite', 'X')).toBe('Hallo Welt');
    expect(titleFromText('   ', 'Sammlung')).toBe('Sammlung');
    const title = titleFromText(`${'wort '.repeat(40)}ende`, 'X');
    expect(title.endsWith('…')).toBe(true);
    expect(title.length).toBeLessThanOrEqual(81);
  });
});
