import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Session } from './ui';
import { EmailAdmin } from './EmailAdmin';

const admin = {
  user: {
    id: 'a',
    name: 'Admin',
    role: 'admin' as const,
    status: 'active' as const,
    category_ids: [],
    created_at: '2026-10-29T00:00:00Z',
  },
  consent_required: false,
  contact_email: 'test@abizeitbetrug.de',
  csrf_token: 'x',
};
const status = {
  policy: { version: 4, paused: false, pause_all: false, daily_limit: 40, reminder_limit: 10, login_reserve: 8 },
  usage: { day: '2026-10-29', used: 3, reserved: 1, login: 2, reminder: 1, remaining: 36 },
  provider: { name: 'Brevo', configured: true, credits: null, observed_at: null, error: null },
  health: { last_worker_run: null, pending: 0, failed: 0 },
};
function renderPage(role: 'admin' | 'student' = 'admin') {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <Session.Provider value={{ ...admin, user: { ...admin.user, role } }}>
        <EmailAdmin />
      </Session.Provider>
    </QueryClientProvider>,
  );
}

describe('email administration', () => {
  it('sends policy version, warns on pause all, and distinguishes accepted from delivered', async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        calls.push({ url, init });
        if (url.endsWith('/admin/email/status')) return Response.json(status);
        if (url.includes('/admin/email/messages?'))
          return Response.json({
            items: [
              {
                id: 'm',
                created_at: '2026-10-29T12:00:00Z',
                user_id: null,
                user_name: '',
                recipient_email: 'marie@example.org',
                recipient_masked: 'm***@example.org',
                kind: 'login',
                status: 'delivered',
                provider_message_id: null,
                attempts: 1,
                failure_code: null,
              },
            ],
            next_cursor: null,
          });
        return Response.json(status);
      }),
    );
    renderPage();
    await screen.findByRole('cell', { name: 'marie@example.org' });
    expect(screen.queryByText('m***@example.org')).not.toBeInTheDocument();
    expect(screen.getByRole('cell', { name: 'Zugestellt' })).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Alle E-Mails pausieren'));
    expect(screen.getByRole('alert')).toHaveTextContent('stoppt auch Anmelde-E-Mails');
    fireEvent.click(screen.getByRole('button', { name: 'Einstellungen speichern' }));
    await waitFor(() => expect(calls.some((c) => c.url.endsWith('/admin/email/settings'))).toBe(true));
    const body = JSON.parse(calls.find((c) => c.url.endsWith('/admin/email/settings'))!.init!.body as string);
    expect(body.version).toBe(4);
    expect(body.pause_all).toBe(true);
  });

  it('keeps filters while paging and opens the full original destination in details', async () => {
    const message = {
      id: 'm',
      kind: 'login',
      status: 'accepted',
      created_at: '2026-10-29T12:00:00Z',
      attempts: 1,
      recipient_email: 'alex+2027@example.org',
      recipient_masked: 'a•••@example.org',
    };
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = new URL(String(input), 'http://localhost');
        if (url.pathname.endsWith('/messages/m')) return Response.json({ message, events: [] });
        if (!url.pathname.endsWith('/messages')) return Response.json(status);
        const q = url.searchParams;
        if (q.get('kind') !== 'login' || q.get('status') !== 'accepted')
          return Response.json({ items: [], next_cursor: null });
        if (q.get('cursor') === 'more')
          return Response.json({
            items: [{ ...message, id: 'b', recipient_email: 'ben@example.org' }],
            next_cursor: null,
          });
        return Response.json({ items: [message], next_cursor: 'more' });
      }),
    );
    renderPage();
    fireEvent.change(await screen.findByLabelText('Nachrichtenart'), { target: { value: 'login' } });
    fireEvent.change(screen.getByLabelText('Versandstatus'), { target: { value: 'accepted' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Weitere laden' }));
    await screen.findByRole('cell', { name: 'ben@example.org' });
    expect(screen.getAllByRole('cell', { name: 'Angenommen' })).toHaveLength(2);
    expect(screen.getByRole('cell', { name: message.recipient_email })).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: /Details/ })[0]);
    expect(await screen.findByRole('dialog', { name: 'Versanddetails' })).toHaveTextContent(message.recipient_email);
  });
});
