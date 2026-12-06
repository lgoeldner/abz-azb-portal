import { fireEvent, render, screen, waitFor } from '@testing-library/react';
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
    allow_self_vote: false,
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
    renderStack([category(), next], client);
    fireEvent.click(screen.getByRole('button', { name: 'Zusammen' }));
    fireEvent.click(screen.getByRole('button', { name: /Stimme speichern/ }));
    expect(screen.getByRole('heading', { name: 'Abimotto' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Nächste Abstimmung' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Nächste Abstimmung' }));
    expect(screen.getByRole('heading', { name: 'Abimotto' })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/categories/poll-1/ballot',
      expect.objectContaining({ method: 'PUT', body: JSON.stringify({ option_ids: ['option-1'] }) }),
    );
    resolveVote(Response.json({ option_ids: ['option-1'], option_id: 'option-1' }));
    await waitFor(() => expect(invalidate).toHaveBeenCalled());
    expect(screen.getByRole('heading', { name: 'Abimotto' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Nächste Abstimmung' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Nächste Abstimmung' }));
    expect(screen.getByRole('heading', { name: 'Abimotto' })).toBeInTheDocument();
    finishRefresh();
    await screen.findByRole('heading', { name: 'Nächste Frage' });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Zusammen' })).toBeEnabled());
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

    fireEvent.click(screen.getByRole('button', { name: 'Nächste Abstimmung' }));
    fireEvent.click(screen.getByRole('button', { name: 'Vorherige Abstimmung' }));
    expect(screen.getByRole('button', { name: 'Zusammen' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Stimme speichern' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));

    expect(requests[0].ballot_id).toEqual(expect.any(String));
    expect(requests[1].ballot_id).toBe(requests[0].ballot_id);
  });

  it('shows the paper plane when empty and links safely back to the overview', () => {
    renderStack([], undefined, '/beitraege');

    expect(screen.getByRole('img', { name: 'Papierflieger' })).toBeInTheDocument();
    expect(screen.getByText('Alles erledigt. Danke fürs Mitmachen!')).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Abstimmungen durchblättern' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: 'Zur Übersicht' }));
    expect(screen.queryByRole('link', { name: 'Zur Übersicht' })).not.toBeInTheDocument();
  });

  it('keeps only one ballot form mounted while cards wait behind the active card', () => {
    const polls = ['a', 'b', 'c', 'd', 'e'].map((id) => category({ id, name: `Frage ${id}` }));
    renderStack(polls);

    expect(document.querySelectorAll('.poll-stack__deck form')).toHaveLength(1);
    expect(document.querySelectorAll('.poll-stack__card.is-behind')).toHaveLength(3);
  });

  it('keeps long question text fully available in a keyboard-scrollable prompt area', () => {
    const name = ('Abimotto ' + 'mit sehr vielen Wörtern '.repeat(5)).trim();
    const description = 'Bitte lies die ganze Beschreibung. '.repeat(9).trim();
    renderStack([category({ name, description })]);

    const prompt = screen.getByRole('group', { name: 'Text der Abstimmung' });
    expect(prompt).toHaveAttribute('tabindex', '0');
    expect(screen.getByRole('heading', { name })).toBeInTheDocument();
    expect(screen.getByText(description)).toBeInTheDocument();
  });

  it('pages horizontally, wraps the queue, and leaves vertical movement to scrolling', async () => {
    const polls = [
      category({ id: 'a', name: 'Erste Frage' }),
      category({ id: 'b', name: 'Zweite Frage' }),
      category({ id: 'c', name: 'Dritte Frage' }),
    ];
    const fetchMock = vi.fn(async () => Response.json({ option_ids: ['option-1'] }));
    vi.stubGlobal('fetch', fetchMock);
    renderStack(polls);
    fireEvent.click(screen.getByRole('button', { name: 'Zusammen' }));
    const swipe = (dx: number, dy: number) => {
      const card = screen.getByRole('article');
      const point = (x: number, y: number) => ({ clientX: 200 + x, clientY: 200 + y, pointerId: 1 });
      fireEvent.pointerDown(card, point(0, 0));
      fireEvent.pointerMove(card, point(dx / 2, dy / 2));
      fireEvent.pointerMove(card, point(dx, dy));
      fireEvent.pointerUp(card, point(dx, dy));
    };

    swipe(-140, 0);
    expect(await screen.findByRole('heading', { name: 'Zweite Frage' })).toBeInTheDocument();
    swipe(140, 0);
    expect(await screen.findByRole('heading', { name: 'Dritte Frage' })).toBeInTheDocument();
    swipe(140, 0);
    expect(await screen.findByRole('heading', { name: 'Erste Frage' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Zusammen' })).toHaveAttribute('aria-pressed', 'true');
    swipe(0, 140);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.getByRole('heading', { name: 'Erste Frage' })).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
