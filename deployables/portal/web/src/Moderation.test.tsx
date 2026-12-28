import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import type { Category, Me, Submission } from './api';
import { Moderation, ModerationSwitch, moderationPath } from './Moderation';
import { Session } from './ui';

const assigned = {
  id: 'memory',
  name: 'Klassenfahrten',
  kind: 'memory',
  needs_moderation: true,
  version: 3,
} as Category;
const unassigned = { ...assigned, id: 'other', name: 'Andere Gruppe' };
const user = { id: 'editor', name: 'Sam', role: 'manager', category_ids: ['memory', 'unmarked', 'poll'] } as Me['user'];
function entry(id: string, status: Submission['status'] = 'pending') {
  return {
    id,
    title: id,
    body: '',
    context: '',
    updated_at: '2026-10-20T10:00:00Z',
    category_id: 'memory',
    author_id: id,
    author_name: 'Mia',
    status,
    version: 1,
    attachments: [],
    created_at: '2026-10-20T10:00:00Z',
  } satisfies Submission;
}
function mount(query = '', toggle?: Category) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData(
    ['/categories'],
    [
      assigned,
      unassigned,
      { ...assigned, id: 'unmarked', name: 'Ohne Markierung', needs_moderation: false },
      { ...assigned, id: 'poll', name: 'Abstimmung', kind: 'person' },
    ],
  );
  client.setQueryData(
    ['/submissions'],
    [
      entry('editor'),
      entry('Zurückgezogen', 'withdrawn'),
      entry('Fertig', 'accepted'),
      entry('Busfahrt'),
      entry('Wandertag'),
      { ...entry('Andere'), category_id: 'other' },
    ],
  );
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[moderationPath + query]}>
        <Session.Provider value={{ user } as Me}>
          {toggle ? <ModerationSwitch category={toggle} /> : <Moderation />}
        </Session.Provider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

it('only offers marked and assigned contributions and counts independent open work', () => {
  mount();
  const link = screen.getByRole('link', { name: /Jetzt prüfen/ });
  expect(link).toHaveTextContent('Klassenfahrten');
  expect(link).toHaveTextContent('2 offene Beiträge');
  expect(link).toHaveAttribute('href', moderationPath + '?sammlung=memory');
  expect(screen.queryByText(/Andere Gruppe|Ohne Markierung|Abstimmung/)).toBeNull();
  fireEvent.click(link);
  expect(screen.getByRole('article')).toHaveTextContent('Busfahrt');
});

it('can skip, cycle and choose without writing or showing two cards at once', () => {
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  mount('?sammlung=memory');
  const next = screen.getByRole('button', { name: 'Überspringen' });
  fireEvent.click(next);
  expect(screen.getByRole('article')).toHaveTextContent('Wandertag');
  fireEvent.click(next);
  expect(screen.getByRole('article')).toHaveTextContent('Busfahrt');
  fireEvent.change(screen.getByRole('combobox'), { target: { value: 'Wandertag' } });
  expect(screen.getByRole('article')).toHaveTextContent('Wandertag');
  expect(fetch).not.toHaveBeenCalled();
});

it('handles a stale direct link without showing entries', () => {
  mount('?sammlung=other');
  expect(screen.queryByRole('article')).toBeNull();
  expect(screen.getByText(/nicht mehr zur Moderation/)).toBeVisible();
});

it('only exposes the marking switch to assigned editors', () => {
  mount('', unassigned);
  expect(screen.queryByRole('switch')).toBeNull();
});
