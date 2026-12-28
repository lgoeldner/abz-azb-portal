import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import type { Category, Me, SuggestionDirectory } from './api';
import { SteckbriefReview, SteckbriefSides } from './SteckbriefSuggestions';
import { Session } from './ui';

const category = { id: 'cat', kind: 'steckbrief', status: 'open' } as Category;
const people = [
  { id: 'max', name: 'Max', lk: '', contributors: [] },
  { id: 'me', name: 'Mia', lk: '', contributors: ['Max'] },
  { id: 'leon', name: 'Leon', lk: 'Physik', contributors: [] },
  { id: 'lisa', name: 'Lisa', lk: 'Deutsch', contributors: [] },
];
function mount(path = '/?teil=jahrgang', review = false, closed = false) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData<SuggestionDirectory>(['/categories/cat/suggestions'], { people, mine: [], decisions: [] });
  const user: Me['user'] = {
    id: 'me',
    name: 'Mia',
    status: 'active',
    created_at: '2026-10-20T10:00:00Z',
    role: review ? 'admin' : 'student',
    category_ids: [],
  };
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Session.Provider value={{ user } as Me}>
          {review ? (
            <SteckbriefReview category={category} submissions={[]} />
          ) : (
            <SteckbriefSides category={closed ? { ...category, status: 'closed' } : category}>
              <input aria-label="Mein Entwurf" />
            </SteckbriefSides>
          )}
        </Session.Provider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

it('groups peers by LK, preserves independent drafts and keeps the personal form mounted', () => {
  mount('/');
  const mine = screen.getByLabelText('Mein Entwurf');
  fireEvent.change(mine, { target: { value: 'Privat' } });
  fireEvent.click(screen.getByRole('link', { name: 'Für andere' }));
  expect(screen.getAllByRole('button').map((b) => b.textContent)).toMatchObject([
    expect.stringContaining('Lisa'),
    expect.stringContaining('Leon'),
    expect.stringContaining('Max'),
  ]);
  const search = screen.getByRole('searchbox');
  fireEvent.change(search, { target: { value: 'physik' } });
  expect(screen.getAllByRole('button')).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: /Leon/ }));
  fireEvent.change(screen.getByLabelText('Drei Worte'), { target: { value: 'Entwurf für Leon' } });
  fireEvent.click(screen.getByRole('button', { name: 'Zum Jahrgang' }));
  expect(search).toHaveValue('physik');
  fireEvent.change(search, { target: { value: '' } });
  fireEvent.click(screen.getByRole('button', { name: /Lisa/ }));
  expect(screen.getByLabelText('Drei Worte')).toHaveValue('');
  fireEvent.click(screen.getByRole('link', { name: 'Mein Steckbrief' }));
  expect(mine).toHaveValue('Privat');
  fireEvent.click(screen.getByRole('link', { name: 'Für andere' }));
  fireEvent.click(screen.getByRole('button', { name: 'Zum Jahrgang' }));
  fireEvent.click(screen.getByRole('button', { name: /Leon/ }));
  expect(screen.getByLabelText('Drei Worte')).toHaveValue('Entwurf für Leon');
});

it('retries one trimmed batch after a network error with the same key and no empty answers', async () => {
  const fetch = vi.fn().mockRejectedValue(new Error('Offline'));
  vi.stubGlobal('fetch', fetch);
  mount('/?teil=jahrgang&person=leon');
  const send = screen.getByRole('button', { name: 'Antworten einreichen' });
  expect(send).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Drei Worte'), { target: { value: ' Neugierig und kreativ ' } });
  fireEvent.change(screen.getByLabelText('Spitzname'), { target: { value: '   ' } });
  fireEvent.click(screen.getByRole('radio', { name: 'organisiert' }));
  fireEvent.click(send);
  expect(await screen.findByRole('alert')).toHaveTextContent('Offline');
  fireEvent.click(send);
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
  expect(fetch.mock.calls[0][1].body).toBe(fetch.mock.calls[1][1].body);
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({
    idempotency_key: expect.any(String),
    target_id: 'leon',
    answers: [
      { question: 'drei_worte', body: 'Neugierig und kreativ' },
      { question: 'gruppenarbeit', body: 'organisiert' },
    ],
  });
});

it('does not request the editor’s own private answers via the review link', () => {
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  mount('/?person=me', true);
  expect(screen.getByText(/prüft jemand anderes/)).toBeVisible();
  expect(fetch).not.toHaveBeenCalled();
});

it('does not offer a write form for a closed profile', () => {
  mount('/?teil=jahrgang&person=leon', false, true);
  expect(screen.queryByRole('form')).toBeNull();
  expect(screen.getByText(/keine Antworten eingereicht/)).toBeVisible();
});
