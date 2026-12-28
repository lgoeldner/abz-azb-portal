import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Category, Me, Submission } from './api';
import { ModerationCard } from './ModerationCard';
import { Session } from './ui';

const category = { id: 'memory', name: 'Erinnerungen', kind: 'memory' } as Category;
const user = {
  id: 'editor',
  name: 'Sam Redaktion',
  role: 'manager',
  category_ids: ['memory'],
} as Me['user'];
const submission: Submission = {
  id: 'submission',
  category_id: category.id,
  author_id: 'student',
  author_name: 'Mia Beispiel',
  title: 'Klassenfahrt',
  body: 'Eine lange Busfahrt.',
  context: 'Im Mai',
  status: 'pending',
  version: 3,
  created_at: '2026-10-20T10:00:00Z',
  updated_at: '2026-10-20T10:00:00Z',
  attachments: [],
};
function show(options: { viewer?: Me['user']; item?: Submission; collection?: Category } = {}) {
  const client = new QueryClient();
  const invalidate = vi.spyOn(client, 'invalidateQueries');
  render(
    <QueryClientProvider client={client}>
      <Session.Provider value={{ user: options.viewer ?? user } as Me}>
        <MemoryRouter>
          <ModerationCard category={options.collection ?? category} submission={options.item ?? submission} />
        </MemoryRouter>
      </Session.Provider>
    </QueryClientProvider>,
  );
  return { invalidate };
}
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('ModerationCard', () => {
  it.each([
    ['without a grant', { viewer: { ...user, category_ids: [] } }],
    ['for an own submission', { item: { ...submission, author_id: user.id } }],
    ['for a decided submission', { item: { ...submission, status: 'accepted' as const } }],
    ['for a student', { viewer: { ...user, role: 'student' as const } }],
  ])('does not offer decisions %s', (_label, options) => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    show(options);
    expect(screen.queryByRole('button', { name: /Annehmen|Ablehnen/ })).not.toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([
    ['Annehmen', 'accepted'],
    ['Ablehnen', 'rejected'],
  ] as const)('submits %s once with the displayed version and invalidates queries', async (label, status) => {
    let finish!: (response: Response) => void;
    const fetch = vi.fn(() => new Promise<Response>((resolve) => (finish = resolve)));
    vi.stubGlobal('fetch', fetch);
    const { invalidate } = show();
    expect(fetch).not.toHaveBeenCalled();
    const button = screen.getByRole('button', { name: label });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(fetch).toHaveBeenCalledTimes(1);
    const [path, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(path).toBe('/api/v1/submissions/submission/status');
    expect(init.method).toBe('POST');
    expect(JSON.parse(String(init.body))).toEqual({ version: 3, status });
    finish(Response.json({ ...submission, status, version: 4 }));
    await waitFor(() => expect(invalidate).toHaveBeenCalled());
  });

  it('refreshes queries and shows feedback for a stale decision', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ error: { code: 'stale_version' } }, { status: 409 })),
    );
    const { invalidate } = show();
    fireEvent.click(screen.getByRole('button', { name: 'Annehmen' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('inzwischen geändert');
    expect(invalidate).toHaveBeenCalled();
  });

  it('renders quotes and photos without exposing profile JSON', () => {
    const view = show({ collection: { ...category, kind: 'quote' } });
    expect(screen.getByText('Eine lange Busfahrt.').closest('blockquote')).toBeInTheDocument();
    expect(screen.getByText('Klassenfahrt').closest('cite')).toBeInTheDocument();
    view.invalidate.mockRestore();
    cleanup();
    show({
      collection: { ...category, kind: 'steckbrief' },
      item: { ...submission, body: '{"name":"Mia","leistungskurs":"Mathematik"}' },
    });
    expect(screen.getByText('Steckbrief ansehen')).toBeInTheDocument();
    expect(screen.queryByText(/"leistungskurs"/)).not.toBeInTheDocument();
    expect(screen.getByText('Mathematik')).toBeInTheDocument();
  });

  it('links to the editorial detail and uses the private gallery for photos', () => {
    show({
      collection: { ...category, kind: 'photo' },
      item: {
        ...submission,
        attachments: [
          {
            id: 'photo',
            filename: 'photo.png',
            caption: 'Sommerfest',
            mime_type: 'image/png',
            size_bytes: 10,
            url: '/photo',
            preview_url: '/preview',
          },
        ],
      },
    });
    expect(screen.getByRole('region', { name: 'Fotogalerie' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Details' })).toHaveAttribute('href', '/redaktion/beitraege/submission');
  });
});
