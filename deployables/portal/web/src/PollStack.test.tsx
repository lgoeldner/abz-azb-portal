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
    allow_phrases: false,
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

function renderStack(items: Category[], client = new QueryClient({ defaultOptions: { queries: { retry: false } } })) {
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
          <MemoryRouter>{children}</MemoryRouter>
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
    expect(screen.getByRole('button', { name: 'Nächste Abstimmung' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Nächste Abstimmung' }));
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
    expect(screen.getByRole('button', { name: 'Stimme speichern' })).toBeDisabled();
    finishRefresh();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Zusammen' })).toBeEnabled());
    await screen.findByRole('heading', { name: 'Nächste Frage' });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Stimme speichern' })).toBeDisabled());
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
});
