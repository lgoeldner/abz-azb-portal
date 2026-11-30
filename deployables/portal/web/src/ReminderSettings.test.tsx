import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Preference } from './ReminderSettings';
it('changes only reminder delivery', async () => {
  let enabled = true;
  const fetcher = vi.fn(async (_url: unknown, options?: RequestInit) => {
    if (options?.method === 'PATCH') enabled = JSON.parse(String(options.body)).enabled;
    return Response.json({ enabled });
  });
  vi.stubGlobal('fetch', fetcher);
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <Preference />
    </QueryClientProvider>,
  );
  const reminders = await screen.findByRole('switch', { name: 'Erinnerungen an offene Abgaben' });
  expect(reminders).toBeChecked();
  fireEvent.click(reminders);
  await waitFor(() =>
    expect(fetcher).toHaveBeenCalledWith(
      '/api/v1/me/email-reminders',
      expect.objectContaining({ method: 'PATCH', body: '{"enabled":false}' }),
    ),
  );
  await waitFor(() => expect(reminders).not.toBeChecked());
});
