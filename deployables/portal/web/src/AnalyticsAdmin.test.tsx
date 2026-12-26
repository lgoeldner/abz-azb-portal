import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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
const filterPeople = [
  people[0],
  {
    ...people[1],
    first_sign_in_at: '2025-12-31T23:00:00Z',
    last_sign_in_at: '2026-03-29T21:59:59Z',
  },
  people[2],
  {
    ...people[0],
    user_id: 'd',
    name: 'Dora',
    first_sign_in_at: '2025-12-31T22:59:59Z',
    last_sign_in_at: '2026-03-29T22:00:00Z',
    sign_in_count: 3,
  },
  {
    ...people[0],
    user_id: 'e',
    name: 'Lena',
    first_sign_in_at: '2025-12-31T23:00:00Z',
    last_sign_in_at: '2026-03-29T22:00:00Z',
  },
];

function setup(empty = false, roster = people) {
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
        people: empty
          ? []
          : roster.map((person) =>
              url.endsWith('?days=7') && person.user_id === 'b' ? { ...person, sign_in_count: 0 } : person,
            ),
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

async function setupFilters() {
  setup(false, filterPeople);
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Anmeldungen' }));
  await screen.findByRole('rowheader', { name: 'Bela' });
  return {
    user,
    chip: (name: RegExp) => user.click(screen.getByRole('button', { name })),
    rows: () =>
      within(screen.getByRole('table'))
        .queryAllByRole('rowheader')
        .map((header) => header.textContent),
  };
}

describe('Statistiken', () => {
  it('omits participation data on the overview and keeps it available in the Abstimmungen tab', async () => {
    setup();
    await screen.findByText('Aktive Personen');
    expect(screen.queryByRole('heading', { name: 'Beteiligung an Abstimmungen' })).not.toBeInTheDocument();
    expect(screen.queryByText(/Lieblingsfach/)).not.toBeInTheDocument();
    expect(vi.mocked(fetch).mock.calls.some(([input]) => String(input).includes('/participation'))).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Abstimmungen' }));
    expect(await screen.findByRole('button', { name: 'Lieblingsfach' })).toBeInTheDocument();
  });

  it('distinguishes missing historical sign-ins and resets paginated history for a new range', async () => {
    setup();
    await screen.findByText('Aktive Personen');
    fireEvent.click(screen.getByRole('button', { name: 'Anmeldungen' }));
    expect(screen.getByText(/frühere Anmeldung unbekannt/)).toBeInTheDocument();
    fireEvent.click(within(screen.getByRole('row', { name: /Ada/ })).getByRole('button', { name: 'Verlauf' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Weiter' }));
    expect(await screen.findByText('Seite 2')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Zeitraum'), { target: { value: '7' } });
    expect(await screen.findByText('Seite 1')).toBeInTheDocument();
    expect(within(screen.getByRole('row', { name: /Ada/ })).getByRole('button', { name: 'Schließen' })).toBeVisible();
  });
  it('preserves disabled votes outside the active denominator and links to the audit', async () => {
    setup();
    await screen.findByText('Aktive Personen');
    fireEvent.click(screen.getByRole('button', { name: 'Abstimmungen' }));
    expect(within(await screen.findByRole('row', { name: /Bela/ })).getByText('Abgestimmt')).toBeInTheDocument();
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
    await screen.findByText('Aktive Personen');
    expect(screen.queryByText('Noch keine veröffentlichten Abstimmungen.')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Abstimmungen' }));
    expect(await screen.findByText('Keine passenden Personen.')).toBeInTheDocument();
  });

  it('combines the name search with one-click groups', async () => {
    const { user, chip, rows } = await setupFilters();
    await chip(/^Nie angemeldet 1$/);
    expect(rows()).toEqual(['Ada']);
    await chip(/^Deaktiviert/);
    expect(rows()).toEqual(['Bela']);
    await user.type(screen.getByRole('searchbox', { name: 'Person suchen' }), 'DOR');
    expect(rows()).toEqual([]);
    expect(screen.getByText('Keine passenden Personen.')).toBeInTheDocument();
    await chip(/^Alle 1$/);
    expect(rows()).toEqual(['Dora']);
  });

  it('follows the selected period for people without a sign-in in it', async () => {
    const { user, chip, rows } = await setupFilters();
    await chip(/^Nicht im Zeitraum/);
    expect(rows()).toEqual(['Ada', 'Lena']);
    await user.selectOptions(screen.getByLabelText('Zeitraum', { exact: true }), '7');
    await screen.findByRole('button', { name: /^Nicht im Zeitraum 2$/ });
    expect(rows()).toEqual(['Ada', 'Lena']);
  });

  it('sorts by a column header in both directions and reports the direction', async () => {
    const { chip, rows } = await setupFilters();
    await chip(/^Im Zeitraum$/);
    expect(rows().slice(0, 2)).toEqual(['Dora', 'Bela']);
    expect(screen.getByRole('columnheader', { name: /Im Zeitraum/ })).toHaveAttribute('aria-sort', 'descending');
    await chip(/^Im Zeitraum$/);
    expect(rows().slice(-2)).toEqual(['Bela', 'Dora']);
    expect(screen.getByRole('columnheader', { name: /Im Zeitraum/ })).toHaveAttribute('aria-sort', 'ascending');
  });
});
