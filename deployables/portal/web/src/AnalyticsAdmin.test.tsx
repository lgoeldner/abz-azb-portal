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
    open: async (name: string) => {
      const current = screen.queryByRole('dialog', { name });
      if (current) return within(current);
      await user.click(screen.getByRole('button', { name }));
      return within(await screen.findByRole('dialog', { name }));
    },
    close: () => user.keyboard('{Escape}'),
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

  it('shares Person and Status filters with the toolbar and combines them until reset', async () => {
    const { user, open, close, rows } = await setupFilters();
    const toolbarName = screen.getByRole('textbox', { name: 'Person suchen' });
    const toolbarStatus = screen.getByRole('combobox', { name: 'Status' });

    await user.type(toolbarName, 'or');
    let panel = await open('Person filtern');
    const name = panel.getByRole('textbox', { name: 'Person suchen' });
    expect(name).toHaveValue('or');
    await user.clear(name);
    await user.type(name, 'DOR');
    expect(toolbarName).toHaveValue('DOR');
    expect(rows()).toEqual(['Dora']);
    await close();

    panel = await open('Status filtern');
    const status = panel.getByRole('combobox', { name: 'Status' });
    await user.selectOptions(status, panel.getByRole('option', { name: 'Deaktiviert' }));
    expect(toolbarStatus).toHaveValue('disabled');
    expect(rows()).toEqual([]);
    expect(screen.getByText('Keine passenden Personen.')).toBeInTheDocument();
    await user.click(panel.getByRole('button', { name: 'Filter zurücksetzen' }));
    expect(rows()).toEqual(['Dora']);
    expect(toolbarName).toHaveValue('DOR');
    await close();

    await user.selectOptions(toolbarStatus, within(toolbarStatus).getByRole('option', { name: 'Aktiv' }));
    panel = await open('Status filtern');
    expect(panel.getByRole('combobox', { name: 'Status' })).toHaveValue('active');
    await close();
    await user.click(screen.getByRole('button', { name: 'Alle Filter zurücksetzen' }));
    expect(toolbarName).toHaveValue('');
    expect(toolbarStatus).toHaveValue('');
    expect(rows()).toEqual(['Ada', 'Bela', 'Caro', 'Dora', 'Lena']);
  });

  it('uses inclusive Berlin dates for first and latest sign-ins and can show only missing dates', async () => {
    const { user, open, close, rows } = await setupFilters();
    let panel = await open('Erste erfasste Anmeldung filtern');
    fireEvent.change(panel.getByLabelText('Von', { exact: true }), { target: { value: '2026-01-01' } });
    fireEvent.change(panel.getByLabelText('Bis', { exact: true }), { target: { value: '2026-01-01' } });
    expect(rows()).toEqual(['Bela', 'Lena']);
    await close();

    panel = await open('Letzte erfasste Anmeldung filtern');
    fireEvent.change(panel.getByLabelText('Von', { exact: true }), { target: { value: '2026-03-29' } });
    fireEvent.change(panel.getByLabelText('Bis', { exact: true }), { target: { value: '2026-03-29' } });
    expect(rows()).toEqual(['Bela']);
    await close();

    panel = await open('Erste erfasste Anmeldung filtern');
    await user.click(panel.getByRole('button', { name: 'Filter zurücksetzen' }));
    expect(rows()).toEqual(['Bela']);
    await close();

    panel = await open('Letzte erfasste Anmeldung filtern');
    await user.click(panel.getByRole('button', { name: 'Filter zurücksetzen' }));
    panel = await open('Letzte erfasste Anmeldung filtern');
    await user.selectOptions(
      panel.getByRole('combobox', { name: 'Erfasste Anmeldung' }),
      panel.getByRole('option', { name: 'Ohne erfasste Anmeldung' }),
    );
    expect(rows()).toEqual(['Ada', 'Caro']);
    await close();
  });

  it('counts only the selected-period sign-ins and filters zero using count bounds or history status', async () => {
    const { user, open, close, rows } = await setupFilters();
    let panel = await open('Im Zeitraum filtern');
    fireEvent.change(panel.getByRole('spinbutton', { name: 'Mindestens' }), { target: { value: '1' } });
    fireEvent.change(panel.getByRole('spinbutton', { name: 'Höchstens' }), { target: { value: '1' } });
    expect(rows()).toEqual(['Bela']);
    fireEvent.change(panel.getByRole('spinbutton', { name: 'Mindestens' }), { target: { value: '0' } });
    fireEvent.change(panel.getByRole('spinbutton', { name: 'Höchstens' }), { target: { value: '0' } });
    expect(rows()).toEqual(['Ada', 'Caro', 'Lena']);
    await close();

    panel = await open('Verlauf filtern');
    const history = panel.getByRole('combobox', { name: 'Anmeldungen im Zeitraum' });
    await user.selectOptions(history, panel.getByRole('option', { name: 'Mit Anmeldungen' }));
    expect(rows()).toEqual([]);
    await close();
    panel = await open('Im Zeitraum filtern');
    await user.click(panel.getByRole('button', { name: 'Filter zurücksetzen' }));
    expect(rows()).toEqual(['Bela', 'Dora']);
    await close();
    panel = await open('Verlauf filtern');
    await user.selectOptions(
      panel.getByRole('combobox', { name: 'Anmeldungen im Zeitraum' }),
      panel.getByRole('option', { name: 'Ohne Anmeldungen' }),
    );
    expect(rows()).toEqual(['Ada', 'Caro', 'Lena']);
    await close();
    await user.selectOptions(screen.getByLabelText('Zeitraum', { exact: true }), '7');
    await screen.findByRole('rowheader', { name: 'Bela' });
    expect(rows()).toEqual(['Ada', 'Bela', 'Caro', 'Lena']);
    expect(vi.mocked(fetch).mock.calls.some(([input]) => String(input).includes('/sign-ins?'))).toBe(false);
  });

  it('sorts the count column in both directions and reports the active direction', async () => {
    const { user, open, rows } = await setupFilters();
    let panel = await open('Im Zeitraum filtern');
    await user.click(panel.getByRole('button', { name: 'Absteigend' }));
    expect(rows().slice(0, 2)).toEqual(['Dora', 'Bela']);
    expect(screen.getByRole('columnheader', { name: /Im Zeitraum/ })).toHaveAttribute('aria-sort', 'descending');

    panel = await open('Im Zeitraum filtern');
    await user.click(panel.getByRole('button', { name: 'Aufsteigend' }));
    expect(rows().slice(-2)).toEqual(['Bela', 'Dora']);
    expect(screen.getByRole('columnheader', { name: /Im Zeitraum/ })).toHaveAttribute('aria-sort', 'ascending');
  });
});
