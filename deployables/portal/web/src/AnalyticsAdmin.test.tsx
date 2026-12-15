import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { AnalyticsAdmin } from './AnalyticsAdmin';

const people = [
  {
    user_id: 'a',
    name: 'Ada',
    status: 'active',
    created_at: '2025-01-01T00:00:00Z',
    first_sign_in_at: null,
    last_sign_in_at: null,
    sign_in_count: 0,
  },
  {
    user_id: 'b',
    name: 'Bela',
    status: 'disabled',
    created_at: '2025-01-01T00:00:00Z',
    first_sign_in_at: '2026-01-01T00:00:00Z',
    last_sign_in_at: '2026-01-01T00:00:00Z',
    sign_in_count: 1,
  },
  {
    user_id: 'c',
    name: 'Caro',
    status: 'commissioned',
    created_at: '2026-01-01T00:00:00Z',
    first_sign_in_at: null,
    last_sign_in_at: null,
    sign_in_count: 0,
  },
];
function setup(empty = false) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/sign-ins?')) return Response.json({ timestamps: ['2026-01-01T12:00:00Z'], has_more: true });
      if (url.includes('/participation'))
        return Response.json({
          polls: empty ? [] : [{ id: 'p', name: 'Lieblingsfach', status: 'closed', hidden: true }],
          votes: empty ? [] : [{ user_id: 'b', poll_id: 'p', last_voted_at: '2026-01-01T12:00:00Z' }],
        });
      return Response.json({
        tracking_started_at: '2025-06-01T00:00:00Z',
        people: empty ? [] : people,
        daily: [{ date: '2026-01-01', sign_ins: 1, people: 1 }],
      });
    }),
  );
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <AnalyticsAdmin />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
describe('Statistiken', () => {
  it('distinguishes missing historical sign-ins and resets paginated history for a new range', async () => {
    setup();
    await screen.findByText('Aktive Personen');
    fireEvent.click(screen.getByRole('button', { name: 'Anmeldungen' }));
    expect(screen.getByText(/frühere Anmeldung unbekannt/)).toBeInTheDocument();
    fireEvent.click(within(screen.getByRole('row', { name: /Ada/ })).getByRole('button', { name: 'Verlauf' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Weiter' }));
    expect(await screen.findByText('Seite 2')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Zeitraum'), { target: { value: '7' } });
    fireEvent.click(
      await within(await screen.findByRole('row', { name: /Ada/ })).findByRole('button', { name: 'Verlauf' }),
    );
    expect(await screen.findByText('Seite 1')).toBeInTheDocument();
  });
  it('preserves disabled votes outside the active denominator and links to the audit', async () => {
    setup();
    await screen.findByText('Aktive Personen');
    fireEvent.click(screen.getByRole('button', { name: 'Abstimmungen' }));
    expect(within(screen.getByRole('row', { name: /Bela/ })).getByText('Abgestimmt')).toBeInTheDocument();
    expect(within(screen.getByRole('row', { name: /Ada/ })).getByText('Nicht verfügbar')).toBeInTheDocument();
    expect(within(screen.getByRole('row', { name: /Aktive Teilnahmen/ })).getByText('0/1')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Lieblingsfach' }));
    expect(screen.getByText(/Bela.*Deaktiviert.*zuletzt/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Stimmprotokoll/ })).toHaveAttribute(
      'href',
      '/redaktion/sammlungen/p#stimmprotokoll',
    );
  });
  it('renders empty results', async () => {
    setup(true);
    expect(await screen.findByText('Noch keine veröffentlichten Abstimmungen.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Abstimmungen' }));
    expect(screen.getByText('Keine passenden Personen.')).toBeInTheDocument();
  });
});
