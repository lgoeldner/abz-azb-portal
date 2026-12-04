// The Google section of the settings (ported from the old GoogleAccount on dev): a fresh login is asked for when the
// session is too old, the return from Google is reported, and unlinking empties the list.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import type { Me } from '../../api';
import { OverlayProvider } from '../chrome/overlays';
import { Session } from '../session';
import { SettingsPage } from './Settings';

const me = {
  user: {
    id: 'u1',
    name: 'Mia Weber',
    role: 'student',
    status: 'active',
    category_ids: [],
    created_at: '',
    email: 'mia@example.test',
  },
  csrf_token: 'csrf',
  consent_required: false,
  contact_email: 'test@abizeitbetrug.de',
} as Me;

function setup(
  options: {
    accounts?: { id: string; email: string | null; created_at: string }[];
    link?: Response;
    path?: string;
  } = {},
) {
  let accounts = options.accounts ?? [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: unknown) => {
      const path = String(url);
      if (path === '/api/auth/list-accounts') return Response.json(accounts);
      if (path === '/api/auth/link-social')
        return options.link ?? Response.json({ url: 'https://accounts.google.com/x' });
      if (path === '/api/auth/unlink-account') {
        accounts = [];
        return new Response(null, { status: 204 });
      }
      if (path.startsWith('/api/auth/passkey/')) return Response.json([]);
      if (path === '/api/v1/me/email-reminders') return Response.json({ enabled: false });
      if (path === '/api/v1/me/consent')
        return Response.json({ version: '1', draft: false, text: [], accepted_at: null });
      throw new Error('unexpected ' + path);
    }),
  );
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[options.path ?? '/einstellungen']}>
        <Session.Provider value={me}>
          <OverlayProvider>
            <SettingsPage />
          </OverlayProvider>
        </Session.Provider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

it('asks for a fresh login when the session is older than an hour', async () => {
  setup({ link: Response.json({ error: 'session_not_fresh' }, { status: 403 }) });
  fireEvent.click(await screen.findByRole('button', { name: 'Google verknüpfen' }));
  expect(await screen.findByText(/älter als eine Stunde/)).toBeInTheDocument();
});

it('reports the return from Google and unlinks after confirmation', async () => {
  setup({
    accounts: [{ id: 'a1', email: 'ich@gmail.com', created_at: '2026-11-20T10:00:00Z' }],
    path: '/einstellungen?google=linked',
  });
  expect(await screen.findByText('ich@gmail.com')).toBeInTheDocument();
  expect(await screen.findByText(/Google ist verknüpft/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Entfernen: Google-Verknüpfung' }));
  const dialog = await screen.findByRole('alertdialog').catch(() => screen.findByRole('dialog'));
  fireEvent.click(within(dialog).getByRole('button', { name: 'Entfernen' }));
  expect(await screen.findByRole('button', { name: 'Google verknüpfen' })).toBeInTheDocument();
});
