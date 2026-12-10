import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { Category } from './api';
import { PollStack } from './PollStack';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Session } from './ui';
import type { ReactNode } from 'react';

function category(overrides: Partial<Category> = {}): Category {
  return {
    id: 'poll-1',
    name: 'Abimotto',
    description: 'Stimme für deinen Favoriten ab.',
    kind: 'proposal',
    repeatable: false,
    ongoing: true,
    closes_at: null,
    status: 'open',
    hidden: false,
    allow_self_vote: false,
    allow_phrases: false,
    duo: false,
    exact_choices: false,
    options: [{ id: 'option-1', label: 'Zusammen' }],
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

function renderStack(
  items: Category[],
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  initialEntry = '/',
) {
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>
        <Session.Provider
          value={{
            user: {
              id: 'student',
              name: 'Mia Beispiel',
              role: 'student',
              status: 'active' as const,
              category_ids: [],
              created_at: '2026-10-01T00:00:00Z',
            },
            consent_required: false,
            contact_email: 'test@abizeitbetrug.de',
            csrf_token: 'csrf',
          }}
        >
          <MemoryRouter initialEntries={[initialEntry]}>{children}</MemoryRouter>
        </Session.Provider>
      </QueryClientProvider>
    );
  }
  return render(<PollStack items={items} />, { wrapper: Wrapper });
}

describe('PollStack', () => {
  it('omits repeatable polls that already have a saved ballot when the stack loads', () => {
    const saved = category({
      id: 'already-voted',
      repeatable: true,
      my_option_id: 'option-1',
      my_option_ids: ['option-1'],
    });
    const waiting = category({ id: 'still-waiting', name: 'Noch offen' });
    renderStack([saved, waiting]);

    expect(screen.queryByRole('heading', { name: 'Abimotto' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Noch offen' })).toBeInTheDocument();
  });

  it('submits directly on the card and advances only after the vote succeeds', async () => {
    let resolveVote!: (response: Response) => void;
    const fetchMock = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolveVote = resolve;
        }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const client = new QueryClient();
    let finishRefresh!: () => void;
    const invalidate = vi.spyOn(client, 'invalidateQueries').mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finishRefresh = resolve;
        }),
    );
    const next = category({ id: 'poll-2', name: 'Nächste Frage' });
    const { rerender } = renderStack([category(), next], client);
    fireEvent.click(screen.getByRole('button', { name: 'Zusammen' }));
    fireEvent.click(screen.getByRole('button', { name: /Stimme speichern/ }));
    expect(screen.getByRole('heading', { name: 'Abimotto' })).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole('button', { name: 'Zusammen' }), { key: 'ArrowRight' });
    expect(screen.getByRole('heading', { name: 'Abimotto' })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/categories/poll-1/ballot',
      expect.objectContaining({ method: 'PUT', body: JSON.stringify({ option_ids: ['option-1'] }) }),
    );
    resolveVote(Response.json({ option_ids: ['option-1'], option_id: 'option-1' }));
    await waitFor(() => expect(invalidate).toHaveBeenCalled());
    expect(screen.getByRole('heading', { name: 'Nächste Frage' })).toBeInTheDocument();
    rerender(<PollStack items={[next]} />);
    expect(screen.getByRole('heading', { name: 'Nächste Frage' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Zusammen' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '0 von 1' })).toBeDisabled();
    finishRefresh();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Zusammen' })).toBeEnabled());
    await screen.findByRole('heading', { name: 'Nächste Frage' });
    await waitFor(() => expect(screen.getByRole('button', { name: '0 von 1' })).toBeDisabled());
    fireEvent.click(screen.getByRole('button', { name: 'Zusammen' }));
    fireEvent.click(screen.getByRole('button', { name: /Stimme speichern/ }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    resolveVote(Response.json({ error: { message: 'Bitte erneut versuchen.' } }, { status: 500 }));
    await screen.findByRole('alert');
    expect(screen.getByRole('heading', { name: 'Nächste Frage' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Zusammen' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('reuses a failed repeatable ballot id after navigating away and back', async () => {
    const requests: Record<string, unknown>[] = [];
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      requests.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      return requests.length === 1
        ? Response.json({ error: { message: 'Bitte erneut versuchen.' } }, { status: 500 })
        : Response.json({ option_ids: ['option-1'] });
    });
    vi.stubGlobal('fetch', fetchMock);
    const first = category({ id: 'retry-after-navigation', repeatable: true });
    const second = category({ id: 'other-poll', name: 'Andere Abstimmung' });
    renderStack([first, second]);

    fireEvent.click(screen.getByRole('button', { name: 'Zusammen' }));
    fireEvent.click(screen.getByRole('button', { name: 'Stimme speichern' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Bitte erneut versuchen.');

    fireEvent.keyDown(screen.getByRole('button', { name: 'Zusammen' }), { key: 'ArrowRight' });
    expect(screen.getByRole('heading', { name: 'Andere Abstimmung' })).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole('button', { name: 'Zusammen' }), { key: 'ArrowLeft' });
    expect(screen.getByRole('button', { name: 'Zusammen' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Stimme speichern' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));

    expect(requests[0].ballot_id).toEqual(expect.any(String));
    expect(requests[1].ballot_id).toBe(requests[0].ballot_id);
    expect(screen.getByRole('heading', { name: 'Andere Abstimmung' })).toBeInTheDocument();
  });

  it('removes a repeatable card as soon as its save succeeds, before refreshed categories arrive', async () => {
    let finishRefresh!: () => void;
    const client = new QueryClient();
    vi.spyOn(client, 'invalidateQueries').mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          finishRefresh = resolve;
        }),
    );
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ option_ids: ['option-1'], ballot_id: 'entry-1' })),
    );
    const poll = category({ id: 'repeatable-poll', repeatable: true });
    renderStack([poll], client);

    fireEvent.click(screen.getByRole('button', { name: 'Zusammen' }));
    fireEvent.click(screen.getByRole('button', { name: 'Stimme speichern' }));

    expect(await screen.findByText('Alles erledigt. Danke fürs Mitmachen!')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Abimotto' })).not.toBeInTheDocument();
    finishRefresh();
  });

  it('keeps the next open polls waiting behind the card, and the next one rises in place', () => {
    const behind = () =>
      [...document.querySelectorAll<HTMLElement>('.poll-stack__deck > .is-behind')]
        .sort((a, b) => Number(a.style.getPropertyValue('--depth')) - Number(b.style.getPropertyValue('--depth')))
        .map((el) => el.querySelector('h3')?.textContent);
    const polls = ['a', 'b', 'c', 'd', 'e'].map((id) => category({ id, name: `Frage ${id}` }));
    const { rerender } = renderStack(polls);
    expect(behind()).toEqual(['Frage b', 'Frage c', 'Frage d']);
    const next = document.querySelector<HTMLElement>('.poll-stack__deck > .is-behind')!;
    expect(next).toHaveAttribute('aria-hidden', 'true');

    fireEvent.keyDown(screen.getByRole('heading', { name: 'Frage a' }), { key: 'ArrowRight' });
    // Same element, now on top: the browser can animate it moving up.
    expect(screen.getByRole('article')).toBe(next);
    expect(behind()).toEqual(['Frage c', 'Frage d', 'Frage e']);

    rerender(<PollStack items={polls.slice(3)} />);
    expect(behind()).toHaveLength(1);
    rerender(<PollStack items={polls.slice(4)} />);
    expect(behind()).toHaveLength(0);
  });

  it('brings up the next card with either arrow key, but not while typing in a field', () => {
    renderStack([category(), category({ id: 'poll-2', name: 'Nächste Frage', kind: 'words' })]);
    fireEvent.keyDown(screen.getByRole('button', { name: 'Zusammen' }), { key: 'ArrowRight' });
    expect(screen.getByRole('heading', { name: 'Nächste Frage' })).toBeInTheDocument();
    const field = screen.getAllByRole('textbox')[0];
    fireEvent.keyDown(field, { key: 'ArrowLeft' });
    expect(screen.getByRole('heading', { name: 'Nächste Frage' })).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole('heading', { name: 'Nächste Frage' }), { key: 'ArrowLeft' });
    expect(screen.getByRole('heading', { name: 'Abimotto' })).toBeInTheDocument();
  });

  it('shows the paper plane when empty and links safely back to the overview', () => {
    renderStack([], undefined, '/beitraege');

    expect(screen.getByRole('img', { name: 'Papierflieger' })).toBeInTheDocument();
    expect(screen.getByText('Alles erledigt. Danke fürs Mitmachen!')).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Abstimmungen durchblättern' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: 'Zur Übersicht' }));
    expect(screen.queryByRole('link', { name: 'Zur Übersicht' })).not.toBeInTheDocument();
  });

  it('preloads nearby ballot forms while keeping them inert until they reach the top', () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const polls = ['a', 'b', 'c', 'd', 'e'].map((id) =>
      category({ id, name: `Frage ${id}`, my_option_id: 'option-1' }),
    );
    renderStack(polls);

    expect(document.querySelectorAll('.poll-stack__deck form')).toHaveLength(4);
    expect(document.querySelectorAll('.poll-stack__card.is-behind')).toHaveLength(3);

    const waitingCard = document.querySelector<HTMLElement>('.poll-stack__card.is-behind')!;
    const waitingChoice = waitingCard.querySelector<HTMLButtonElement>('[aria-pressed]')!;
    const waitingForm = waitingCard.querySelector<HTMLFormElement>('form')!;
    const waitingSave = waitingForm.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    expect(waitingCard).toHaveAttribute('aria-hidden', 'true');
    expect(waitingCard).toHaveAttribute('inert');
    expect(waitingChoice).toHaveTextContent('Zusammen');
    expect(waitingSave).toBeEnabled();
    fireEvent.submit(waitingForm);
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.keyDown(screen.getByRole('heading', { name: 'Frage a' }), { key: 'ArrowRight' });
    expect(screen.getByRole('article')).toBe(waitingCard);
    expect(waitingCard.querySelector('[aria-pressed]')).toBe(waitingChoice);
    expect(waitingChoice).toBeEnabled();
    expect(waitingSave).toBeEnabled();
  });

  it('keeps a prompt that fits out of the tab order', () => {
    renderStack([category()]);
    expect(screen.getByRole('group', { name: 'Text der Abstimmung' })).not.toHaveAttribute('tabindex');
  });

  it('keeps overflowing question text available in a keyboard-scrollable prompt area', () => {
    const name = ('Abimotto ' + 'mit sehr vielen Wörtern '.repeat(5)).trim();
    const description = 'Bitte lies die ganze Beschreibung. '.repeat(9).trim();
    // jsdom reports zero for both dimensions, regardless of the text length.
    const scrollHeight = vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockReturnValue(250);
    const clientHeight = vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(190);
    try {
      renderStack([category({ name, description })]);
      const prompt = screen.getByRole('group', { name: 'Text der Abstimmung' });
      expect(prompt).toHaveAttribute('tabindex', '0');
      expect(screen.getByRole('heading', { name })).toBeInTheDocument();
      expect(screen.getByText(description)).toBeInTheDocument();
    } finally {
      scrollHeight.mockRestore();
      clientHeight.mockRestore();
    }
  });

  describe('gestures', () => {
    const polls = () => [
      category({ id: 'a', name: 'Erste Frage' }),
      category({ id: 'b', name: 'Zweite Frage' }),
      category({ id: 'c', name: 'Dritte Frage' }),
    ];

    function swipe(card: HTMLElement, dx: number, dy: number) {
      const point = (x: number, y: number) => ({ clientX: 200 + x, clientY: 200 + y, pointerId: 1 });
      fireEvent.pointerDown(card, point(0, 0));
      fireEvent.pointerMove(card, point(dx / 2, dy / 2));
      fireEvent.pointerMove(card, point(dx, dy));
      fireEvent.pointerUp(card, point(dx, dy));
    }

    const card = () => screen.getByRole('article');
    const heading = (name: string) => screen.getByRole('heading', { name });

    function stubVote() {
      const fetchMock = vi.fn(async () => Response.json({ option_ids: ['option-1'], option_id: 'option-1' }));
      vi.stubGlobal('fetch', fetchMock);
      return fetchMock;
    }

    it('submits a valid card once when it is pulled down past the threshold', async () => {
      const fetchMock = stubVote();
      renderStack([category({ id: 'a', name: 'Erste Frage' }), category({ id: 'b', name: 'Zweite Frage' })]);
      fireEvent.click(screen.getByRole('button', { name: 'Zusammen' }));
      swipe(card(), 0, 140);
      await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/v1/categories/a/ballot',
        expect.objectContaining({ method: 'PUT', body: JSON.stringify({ option_ids: ['option-1'] }) }),
      );
      await waitFor(() => expect(screen.getByRole('heading', { name: 'Zweite Frage' })).toBeInTheDocument());
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('keeps the card and its draft when a pulled-down save fails', async () => {
      const fetchMock = vi.fn(async () =>
        Response.json({ error: { message: 'Bitte erneut versuchen.' } }, { status: 500 }),
      );
      vi.stubGlobal('fetch', fetchMock);
      renderStack([category({ id: 'a', name: 'Erste Frage' }), category({ id: 'b', name: 'Zweite Frage' })]);
      fireEvent.click(screen.getByRole('button', { name: 'Zusammen' }));
      swipe(card(), 0, 140);
      expect(await screen.findByRole('alert')).toHaveTextContent('Bitte erneut versuchen.');
      expect(heading('Erste Frage')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Zusammen' })).toHaveAttribute('aria-pressed', 'true');
    });

    it('does not submit when the choice is missing or the pull is too short', async () => {
      const fetchMock = stubVote();
      renderStack([category({ id: 'a', name: 'Erste Frage' }), category({ id: 'b', name: 'Zweite Frage' })]);
      swipe(card(), 0, 200);
      expect(card().style.transform).toBe('');
      await new Promise((resolve) => setTimeout(resolve, 10));
      fireEvent.click(screen.getByRole('button', { name: 'Zusammen' }));
      expect(screen.getByRole('button', { name: 'Zusammen' })).toHaveAttribute('aria-pressed', 'true');
      swipe(card(), 0, 40);
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(fetchMock).not.toHaveBeenCalled();
      expect(heading('Erste Frage')).toBeInTheDocument();
    });

    it('brings up the next card on a swipe either way and wraps after the last', async () => {
      renderStack(polls());
      swipe(card(), -140, 4);
      await screen.findByRole('heading', { name: 'Zweite Frage' });
      expect(screen.queryByRole('heading', { name: 'Dritte Frage' })).not.toBeInTheDocument();
      swipe(card(), 140, 4);
      await screen.findByRole('heading', { name: 'Dritte Frage' });
      swipe(card(), 140, 4);
      await screen.findByRole('heading', { name: 'Erste Frage' });
    });

    it('springs back when there is no other card', async () => {
      renderStack([category({ id: 'a', name: 'Erste Frage' })]);
      swipe(card(), 140, 4);
      await new Promise((resolve) => setTimeout(resolve, 250));
      expect(heading('Erste Frage')).toBeInTheDocument();
      expect(card().style.transform).toBe('');
    });

    it('ignores a short horizontal drag and a vertical-up drag', async () => {
      renderStack(polls());
      swipe(card(), -30, 2);
      swipe(card(), 2, -150);
      await new Promise((resolve) => setTimeout(resolve, 250));
      expect(heading('Erste Frage')).toBeInTheDocument();
    });

    it('does not start a drag from a text field, so typing and selecting keep working', async () => {
      renderStack([category({ id: 'w', name: 'Wörter', kind: 'words', max_choices: 3 }), ...polls()]);
      swipe(screen.getByRole('textbox'), -160, 0);
      await new Promise((resolve) => setTimeout(resolve, 250));
      expect(heading('Wörter')).toBeInTheDocument();
    });

    it('changes the card at once when reduced motion is requested', () => {
      vi.spyOn(window, 'matchMedia').mockImplementation(
        (query) =>
          ({
            matches: query.includes('reduce'),
            media: query,
            addEventListener() {},
            removeEventListener() {},
          }) as never,
      );
      renderStack(polls());
      swipe(card(), -140, 0);
      expect(heading('Zweite Frage')).toBeInTheDocument();
    });

    describe('trackpad', () => {
      const wheel = (deck: HTMLElement, init: WheelEventInit) => act(() => void fireEvent.wheel(deck, init));
      const advance = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

      it('skips at most one card per gesture and one more after a pause', () => {
        vi.useFakeTimers();
        try {
          renderStack(polls());
          const deck = card().parentElement!;
          for (let i = 0; i < 30; i++) {
            wheel(deck, { deltaX: 30 });
            advance(20);
          }
          advance(50);
          expect(heading('Zweite Frage')).toBeInTheDocument();
          expect(screen.queryByRole('heading', { name: 'Dritte Frage' })).not.toBeInTheDocument();
          advance(400);
          for (let i = 0; i < 30; i++) {
            wheel(deck, { deltaX: 30 });
            advance(20);
          }
          advance(50);
          expect(heading('Dritte Frage')).toBeInTheDocument();
        } finally {
          vi.useRealTimers();
        }
      });

      // A real macOS swipe: deltas ramp up while the fingers move, then a long decaying momentum tail.
      const swipeDeltas = [4, 10, 20, 34, 48, 56, 60, 58, 50, 42, 35, 29, 24, 20, 16, 13, 10, 8, 6, 5, 4, 3, 2, 2, 1];

      it('takes a new swipe that starts while the last one is still coasting', () => {
        vi.useFakeTimers();
        try {
          renderStack(polls());
          const deck = card().parentElement!;
          // Second swipe starts mid-tail, without any pause that would end the first gesture.
          for (const d of [...swipeDeltas.slice(0, 16), ...swipeDeltas]) {
            wheel(deck, { deltaX: d });
            advance(16);
          }
          advance(400);
          expect(heading('Dritte Frage')).toBeInTheDocument();
        } finally {
          vi.useRealTimers();
        }
      });

      it('skips once for a single swipe with its whole momentum tail', () => {
        vi.useFakeTimers();
        try {
          renderStack(polls());
          const deck = card().parentElement!;
          for (const d of swipeDeltas) {
            wheel(deck, { deltaX: d });
            advance(16);
          }
          advance(400);
          expect(heading('Zweite Frage')).toBeInTheDocument();
        } finally {
          vi.useRealTimers();
        }
      });

      it('does not lose a swipe made while the previous card is still flying out', () => {
        vi.useFakeTimers();
        try {
          renderStack(polls());
          const deck = card().parentElement!;
          wheel(deck, { deltaX: 80 });
          advance(190); // the gesture has ended, the first card is still leaving
          wheel(deck, { deltaX: 80 });
          advance(30); // flight over
          wheel(deck, { deltaX: 20 });
          advance(400);
          expect(heading('Dritte Frage')).toBeInTheDocument();
        } finally {
          vi.useRealTimers();
        }
      });

      it('moves the visible card with the fingers and settles it back after a short swipe', () => {
        vi.useFakeTimers();
        try {
          renderStack(polls());
          const deck = card().parentElement!;
          wheel(deck, { deltaX: 30 });
          expect(card().style.transform).toContain('translate3d(-30px');
          advance(400);
          expect(card().style.transform).toBe('');
          expect(heading('Erste Frage')).toBeInTheDocument();
        } finally {
          vi.useRealTimers();
        }
      });

      it('lets vertical scrolling through and does not skip', () => {
        vi.useFakeTimers();
        try {
          renderStack(polls());
          const deck = card().parentElement!;
          let prevented = 0;
          for (let i = 0; i < 20; i++) {
            if (!fireEvent.wheel(deck, { deltaY: 120, deltaX: 4 })) prevented++;
            advance(20);
          }
          advance(400);
          expect(prevented).toBe(0);
          expect(heading('Erste Frage')).toBeInTheDocument();
          expect(fireEvent.wheel(deck, { deltaX: 80 })).toBe(false);
        } finally {
          vi.useRealTimers();
        }
      });
    });
  });

  describe('one-off memory cards', () => {
    const memory = (overrides: Partial<Category> = {}) =>
      category({
        id: 'mem',
        kind: 'memory',
        name: 'Erinnerung des Jahres',
        description: 'Was bleibt dir?',
        options: [],
        ...overrides,
      });
    const payloads = (fetchMock: ReturnType<typeof vi.fn>) =>
      fetchMock.mock.calls
        .filter(([, init]) => (init as RequestInit | undefined)?.method === 'POST')
        .map(([url, init]) => ({ url, body: JSON.parse(String((init as RequestInit).body)) }));

    it('is written on the card instead of linking away, with the description as placeholder', () => {
      renderStack([memory()]);
      expect(screen.getByLabelText('Dein Beitrag')).toHaveAttribute('placeholder', 'Was bleibt dir?');
      expect(screen.getByRole('button', { name: /Beitrag einreichen/ })).toBeDisabled();
      expect(screen.queryByRole('link', { name: /Beitragen/ })).toBeNull();
    });

    it('falls back to the name as placeholder', () => {
      renderStack([memory({ description: '' })]);
      expect(screen.getByLabelText('Dein Beitrag')).toHaveAttribute('placeholder', 'Erinnerung des Jahres');
    });

    it('posts once with the Sammeln payload and advances only after it succeeded', async () => {
      let resolve!: (response: Response) => void;
      const fetchMock = vi.fn(
        () =>
          new Promise<Response>((done) => {
            resolve = done;
          }),
      );
      vi.stubGlobal('fetch', fetchMock);
      renderStack([memory(), category({ id: 'poll-2', name: 'Nächste Frage' })]);
      const text = screen.getAllByLabelText('Dein Beitrag')[0]!;
      fireEvent.change(text, { target: { value: 'Rom war laut.\nUnd schön.' } });
      fireEvent.click(screen.getByRole('button', { name: /Beitrag einreichen/ }));
      fireEvent.click(screen.getByRole('button', { name: /Wird gespeichert/ }));

      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(screen.getByRole('heading', { name: 'Erinnerung des Jahres' })).toBeInTheDocument();
      resolve(Response.json({ id: 'new' }, { status: 201 }));
      await waitFor(() => expect(screen.getByRole('heading', { name: 'Nächste Frage' })).toBeInTheDocument());
      expect(screen.queryByRole('heading', { name: 'Erinnerung des Jahres' })).toBeNull();
      const [sent] = payloads(fetchMock);
      expect(sent!.url).toBe('/api/v1/submissions');
      expect(sent!.body).toMatchObject({
        category_id: 'mem',
        title: 'Rom war laut.',
        body: 'Rom war laut.\nUnd schön.',
        context: '',
      });
      expect(typeof sent!.body.idempotency_key).toBe('string');
    });

    it('keeps the text and the idempotency key when saving fails, with the stale-version message on 409', async () => {
      const fetchMock = vi.fn(async () =>
        Response.json({ error: { code: 'conflict', message: 'Konflikt.' } }, { status: 409 }),
      );
      vi.stubGlobal('fetch', fetchMock);
      renderStack([memory(), category({ id: 'poll-2', name: 'Nächste Frage' })]);
      fireEvent.change(screen.getAllByLabelText('Dein Beitrag')[0]!, { target: { value: 'Mein Text' } });
      fireEvent.click(screen.getByRole('button', { name: /Beitrag einreichen/ }));
      expect(await screen.findByRole('alert')).toHaveTextContent('Eine neuere Version liegt vor.');
      expect(screen.getAllByLabelText('Dein Beitrag')[0]).toHaveValue('Mein Text');
      fireEvent.click(screen.getByRole('button', { name: /Beitrag einreichen/ }));
      await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
      const [first, second] = payloads(fetchMock);
      expect(second!.body.idempotency_key).toBe(first!.body.idempotency_key);
      expect(screen.getByRole('heading', { name: 'Erinnerung des Jahres' })).toBeInTheDocument();
    });

    it('keeps the draft while the student looks at other cards', () => {
      renderStack([memory(), category({ id: 'poll-2', name: 'Nächste Frage' })]);
      fireEvent.change(screen.getAllByLabelText('Dein Beitrag')[0]!, { target: { value: 'Noch nicht fertig' } });
      fireEvent.keyDown(screen.getByRole('heading', { name: 'Erinnerung des Jahres' }), { key: 'ArrowRight' });
      expect(screen.getByRole('heading', { name: 'Nächste Frage' })).toBeInTheDocument();
      fireEvent.keyDown(screen.getByRole('heading', { name: 'Nächste Frage' }), { key: 'ArrowLeft' });
      expect(screen.getByRole('heading', { name: 'Erinnerung des Jahres' })).toBeInTheDocument();
      expect(screen.getAllByLabelText('Dein Beitrag')[0]).toHaveValue('Noch nicht fertig');
    });

    it('does not swipe, pull-submit or move on arrow keys while the student works in the text field', async () => {
      const fetchMock = vi.fn(async () => Response.json({ id: 'new' }, { status: 201 }));
      vi.stubGlobal('fetch', fetchMock);
      renderStack([memory(), category({ id: 'poll-2', name: 'Nächste Frage' })]);
      const text = screen.getAllByLabelText('Dein Beitrag')[0]!;
      fireEvent.change(text, { target: { value: 'Text' } });
      const finger = (x: number, y: number) => ({ touches: [{ identifier: 1, clientX: 200 + x, clientY: 200 + y }] });
      for (const [dx, dy] of [
        [-140, 4],
        [0, 160],
      ] as const) {
        fireEvent.touchStart(text, finger(0, 0));
        fireEvent.touchMove(text, finger(dx / 2, dy / 2));
        fireEvent.touchMove(text, finger(dx, dy));
        fireEvent.touchEnd(text, { changedTouches: [{ identifier: 1, clientX: 200 + dx, clientY: 200 + dy }] });
      }
      expect(fireEvent.wheel(text, { deltaX: 80 })).toBe(true);
      fireEvent.keyDown(text, { key: 'ArrowRight' });
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(fetchMock).not.toHaveBeenCalled();
      expect(screen.getByRole('heading', { name: 'Erinnerung des Jahres' })).toBeInTheDocument();
      expect(screen.getByRole('article').style.transform).toBe('');
    });

    it('keeps the link for collections that are not one-off memories', () => {
      renderStack([category({ id: 'q', kind: 'quote', name: 'Zitate', options: [] })]);
      expect(screen.getByRole('link', { name: /Beitragen/ })).toHaveAttribute('href', '/beitraege/neu?kategorie=q');
      expect(screen.queryByLabelText('Dein Beitrag')).toBeNull();
    });
  });
});
