import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Attachment, Category, Submission } from './api';
import { PeerQuestions, peerLabels, Steckbrief } from './Steckbrief';

const category = { id: 'steckbrief', name: 'Steckbrief', kind: 'steckbrief', template: 'standard' } as Category;
const attachment = (caption: string): Attachment => ({
  id: 'photo-' + caption,
  caption,
  filename: 'photo.png',
  mime_type: 'image/png',
  size_bytes: 10,
  url: '/photo/' + caption,
  preview_url: '/preview/' + caption,
});
const record = (change: Partial<Submission> = {}): Submission => ({
  id: 'mine',
  category_id: category.id,
  author_id: 'mia',
  author_name: 'Mia',
  title: 'Steckbrief',
  body: '{"name":"Mia"}',
  context: '',
  status: 'pending',
  version: 1,
  created_at: '2026-11-01T10:00:00Z',
  updated_at: '2026-11-01T10:00:00Z',
  attachments: [],
  ...change,
});

type Call = { method: string; path: string; body: unknown };
function stubApi(respond: (call: Call) => Submission | Response) {
  const calls: Call[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = new URL(String(input), window.location.origin).pathname.replace('/api/v1', '');
      const body =
        init?.body instanceof FormData
          ? Object.fromEntries(init.body)
          : init?.body
            ? JSON.parse(String(init.body))
            : undefined;
      const call = { method: init?.method ?? 'GET', path, body };
      calls.push(call);
      const response = respond(call);
      return response instanceof Response ? response : Response.json(response);
    }),
  );
  return calls;
}
const show = (submission?: Submission, readOnly = false) => {
  const client = new QueryClient();
  const tree = (next?: Submission) => (
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <Routes>
          <Route path="/" element={<Steckbrief category={category} submission={next} readOnly={readOnly} />} />
          <Route path="/beitraege/:id" element={<p>Gespeicherter Steckbrief</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
  const view = render(tree(submission));
  return { ...view, refresh: (next: Submission) => view.rerender(tree(next)) };
};
const choose = (label: string, name: string) =>
  fireEvent.change(screen.getByLabelText(label), {
    target: { files: [new File(['x'], name, { type: 'image/png' })] },
  });
const save = () => fireEvent.click(screen.getAllByRole('button', { name: /abgeben|Änderungen speichern/ })[0]);

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Steckbrief', () => {
  it('creates one submission with only filled answers, including the optional LK', async () => {
    const calls = stubApi(() => record());
    const view = show();
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: ' Mia ' } });
    fireEvent.change(screen.getByLabelText('Spitzname'), { target: { value: '  ' } });
    const lk = screen.getByLabelText('Leistungskurs');
    expect(lk).toHaveAttribute('maxlength', '60');
    expect(lk).toHaveAccessibleDescription(/Jahrgang sichtbar.*Sortieren/);
    fireEvent.change(lk, { target: { value: 'Mathematik' } });
    fireEvent.click(within(screen.getByRole('group', { name: 'Morgens bin ich' })).getByText('hellwach'));
    fireEvent.submit(view.container.querySelector('form')!);

    expect(await screen.findByText('Gespeicherter Steckbrief')).toBeInTheDocument();
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ method: 'POST', path: '/submissions' });
    expect(calls[0].body).toMatchObject({ category_id: category.id, title: 'Steckbrief', context: '' });
    expect(JSON.parse((calls[0].body as { body: string }).body)).toEqual({
      name: 'Mia',
      leistungskurs: 'Mathematik',
      typ_morgen: 'hellwach',
    });
  });

  it('chains photo uploads on the latest version without rewriting unchanged answers', async () => {
    vi.stubGlobal(
      'URL',
      Object.assign(class extends URL {}, {
        createObjectURL: vi.fn((file: File) => 'blob:' + file.name),
        revokeObjectURL: vi.fn(),
      }),
    );
    const calls = stubApi(() => record({ version: calls.length + 4 }));
    show(record({ version: 4 }));
    expect(screen.getAllByRole('button', { name: 'Gespeichert' })[0]).toBeDisabled();
    choose('Heute wählen', 'today.png');
    choose('Damals wählen', 'kind.png');
    save();

    await waitFor(() => expect(calls).toHaveLength(2));
    expect(calls[0]).toMatchObject({ method: 'POST', path: '/submissions/mine/attachments' });
    expect(calls[0].body).toMatchObject({ caption: 'foto', version: '4' });
    expect(calls[1].body).toMatchObject({ caption: 'kinderfoto', version: '5' });
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Gespeichert' })[0]).toBeDisabled());
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:today.png');
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:kind.png');
  });

  it('keeps unsaved photos and answers after a failed upload and retries only the remaining slot', async () => {
    vi.stubGlobal(
      'URL',
      Object.assign(class extends URL {}, {
        createObjectURL: vi.fn((file: File) => 'blob:' + file.name),
        revokeObjectURL: vi.fn(),
      }),
    );
    let fail = true;
    const calls = stubApi((call) => {
      if (call.path === '/submissions') return record({ body: '{"name":"Mia"}' });
      if ((call.body as { caption: string }).caption === 'kinderfoto' && fail) {
        fail = false;
        return Response.json({ error: { message: 'Upload fehlgeschlagen' } }, { status: 500 });
      }
      return record({ version: calls.length, attachments: [attachment('foto')] });
    });
    show();
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Mia' } });
    choose('Heute wählen', 'today.png');
    choose('Damals wählen', 'kind.png');
    save();
    expect(await screen.findByRole('alert')).toHaveTextContent('Upload fehlgeschlagen');
    expect(screen.getByLabelText('Name')).toHaveValue('Mia');
    expect(screen.getByLabelText('Damals tauschen')).toBeInTheDocument();
    save();
    await waitFor(() => expect(calls).toHaveLength(4));
    expect(calls[3].body).toMatchObject({ caption: 'kinderfoto', version: '2' });
    expect(calls.filter((call) => call.path === '/submissions')).toHaveLength(1);
  });

  it('deletes an existing photo using its current version', async () => {
    const calls = stubApi(() => record({ version: 8 }));
    show(record({ version: 7, attachments: [attachment('foto')] }));
    fireEvent.click(screen.getByRole('button', { name: 'Entfernen' }));
    save();
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toEqual({
      method: 'DELETE',
      path: '/submissions/mine/attachments/photo-foto',
      body: { version: 7 },
    });
  });

  it('keeps edits when loading a newer version after a conflict', async () => {
    let conflict = true;
    const calls = stubApi((call) => {
      if (call.method === 'GET') return record({ version: 3, body: '{"name":"Mia","spitzname":"Mimi"}' });
      if (conflict) {
        conflict = false;
        return Response.json({ error: { code: 'stale_version', message: 'Konflikt' } }, { status: 409 });
      }
      return record({ version: 4, body: '{"name":"Mia","leistungskurs":"Mathematik"}' });
    });
    show(record({ version: 2 }));
    fireEvent.change(screen.getByLabelText('Leistungskurs'), { target: { value: 'Mathematik' } });
    save();
    fireEvent.click(await screen.findByRole('button', { name: /Aktuelle Version laden/ }));
    await waitFor(() => expect(calls).toHaveLength(2));
    await waitFor(() => expect(screen.getAllByRole('button', { name: /Änderungen speichern/ })[0]).toBeEnabled());
    expect(screen.getByLabelText('Leistungskurs')).toHaveValue('Mathematik');
    expect(screen.getByLabelText('Spitzname')).toHaveValue('Mimi');
    save();
    await waitFor(() => expect(calls).toHaveLength(3));
    expect(calls[2]).toMatchObject({ method: 'PATCH', path: '/submissions/mine', body: { version: 3 } });
    expect(JSON.parse((calls[2].body as { body: string }).body)).toEqual({
      name: 'Mia',
      spitzname: 'Mimi',
      leistungskurs: 'Mathematik',
    });
  });

  it('pins the displayed version while dirty even when a newer submission arrives', async () => {
    const calls = stubApi(() => Response.json({ error: { code: 'stale_version' } }, { status: 409 }));
    const view = show(record({ version: 1 }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Mia L.' } });
    view.refresh(record({ version: 2, body: '{"name":"Mia","spitzname":"Mimi"}' }));
    expect(screen.getByLabelText('Name')).toHaveValue('Mia L.');
    expect(screen.getByLabelText('Spitzname')).toHaveValue('');
    save();
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toMatchObject({ method: 'PATCH', body: { version: 1 } });
  });

  it('updates the read-only profile and photos when the submission refreshes', () => {
    const view = show(record({ version: 1 }), true);
    view.refresh(record({ version: 2, body: '{"name":"Mia L."}', attachments: [attachment('foto')] }));
    expect(screen.getByText('Mia L.')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Heute' })).toHaveAttribute('src', '/preview/foto');
    expect(screen.queryByText('Mia')).not.toBeInTheDocument();
  });

  it('renders the same questions and photos without editing controls in read-only mode', () => {
    show(
      record({
        body: '{"name":"Mia","leistungskurs":"Mathematik","typ_morgen":"hellwach"}',
        attachments: [attachment('foto')],
      }),
      true,
    );
    expect(screen.getByText('Mia')).toBeInTheDocument();
    expect(screen.getByText('Mathematik')).toBeInTheDocument();
    expect(screen.getByText('hellwach')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Heute' })).toHaveAttribute('src', '/preview/foto');
    expect(screen.getByText('Kein Foto')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Und sonst so?' })).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
  });
});

describe('PeerQuestions', () => {
  it('renders the complete profile without a form, uploads, or submit controls', () => {
    const set = vi.fn();
    const view = render(<PeerQuestions answers={{}} set={set} busy={false} />);
    expect(Object.keys(peerLabels)).toHaveLength(13);
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(3);
    for (const [key, label] of Object.entries(peerLabels)) {
      if (key === 'gruppenarbeit') expect(screen.getByRole('group', { name: label })).toBeInTheDocument();
      else expect(screen.getByLabelText(label)).toBeInTheDocument();
    }
    expect(view.container.querySelector('form')).toBeNull();
    expect(view.container.querySelector('input[type="file"]')).toBeNull();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Unsere schönste Erinnerung')).toHaveAttribute('maxlength', '1000');
    expect(screen.getByLabelText('Mein Wunsch für dich')).toHaveAttribute('maxlength', '1000');
    fireEvent.change(screen.getByLabelText('Drei Worte'), { target: { value: 'Mutig, lustig, fair' } });
    expect(set).toHaveBeenCalledWith('drei_worte', 'Mutig, lustig, fair');
    fireEvent.click(screen.getByRole('radio', { name: 'sammelt Ideen' }));
    expect(set).toHaveBeenCalledWith('gruppenarbeit', 'sammelt Ideen');
  });

  it('keeps choices controlled and lets the caller disable editing', () => {
    function Example({ busy }: { busy: boolean }) {
      const [answers, update] = useState<Record<string, string>>({});
      return (
        <PeerQuestions
          answers={answers}
          set={(key, value) => update((old) => ({ ...old, [key]: value }))}
          busy={busy}
        />
      );
    }
    const view = render(<Example busy={false} />);
    const choice = screen.getByRole('radio', { name: 'organisiert' });
    fireEvent.click(choice);
    expect(choice).toBeChecked();
    fireEvent.click(choice);
    expect(choice).not.toBeChecked();
    view.rerender(<Example busy />);
    expect(screen.getByLabelText('Drei Worte')).toBeDisabled();
    expect(choice).toBeDisabled();
  });
});
