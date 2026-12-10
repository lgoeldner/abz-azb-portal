import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Category, Me } from './api';
import { BallotForm } from './BallotForm';
import { Session } from './ui';

const student: Me['user'] = {
  id: 'student-1',
  name: 'Mia Beispiel',
  role: 'student',
  status: 'active' as const,
  category_ids: [],
  created_at: '2026-09-01T00:00:00Z',
};

function poll(overrides: Partial<Category> = {}): Category {
  return {
    id: 'poll-1',
    name: 'Abimotto',
    description: '',
    kind: 'proposal',
    repeatable: false,
    ongoing: true,
    closes_at: null,
    status: 'open',
    hidden: false,
    allow_self_vote: false,
    options: [
      { id: 'option-1', label: 'Zusammen' },
      { id: 'option-2', label: 'Einmalig' },
      { id: 'option-3', label: 'Für immer' },
    ],
    my_option_id: null,
    my_option_ids: [],
    all_people: false,
    allow_phrases: false,
    duo: false,
    exact_choices: false,
    max_choices: 2,
    version: 1,
    created_at: '2026-10-01T00:00:00Z',
    opened_at: '2026-10-02T00:00:00Z',
    ballot_count: null,
    participation: null,
    ...overrides,
  };
}

function mockFetch(status = 200) {
  const response =
    status < 400
      ? { option_ids: ['option-1'], option_id: 'option-1' }
      : { error: { message: 'Die Stimme konnte nicht gespeichert werden.' } };
  const fetchMock = vi.fn(async () => Response.json(response, { status }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function renderForm({
  ballot = poll(),
  user = student,
  choices = [],
  onSaved = vi.fn(),
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } }),
}: {
  ballot?: Category;
  user?: Me['user'];
  choices?: string[];
  onSaved?: () => void;
  client?: QueryClient;
} = {}) {
  function ControlledForm() {
    const [selected, setSelected] = useState(choices);
    return <BallotForm poll={ballot} choices={selected} onChoicesChange={setSelected} onSaved={onSaved} />;
  }
  const view = render(
    <QueryClientProvider client={client}>
      <Session.Provider
        value={{ user, consent_required: false, contact_email: 'test@abizeitbetrug.de', csrf_token: 'csrf' }}
      >
        <MemoryRouter>
          <ControlledForm />
        </MemoryRouter>
      </Session.Provider>
    </QueryClientProvider>,
  );
  return { ...view, client, onSaved };
}

afterEach(() => vi.unstubAllGlobals());

describe('BallotForm', () => {
  it('submits the selected options, invalidates cached queries, and calls onSaved', async () => {
    const fetchMock = mockFetch();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    const onSaved = vi.fn();
    renderForm({ client, onSaved });

    fireEvent.click(screen.getByRole('button', { name: 'Zusammen' }));
    expect(screen.getByRole('button', { name: '1 von 2' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Einmalig' }));
    fireEvent.click(screen.getByRole('button', { name: 'Stimme speichern' }));

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/v1/categories/poll-1/ballot',
        expect.objectContaining({ method: 'PUT', body: JSON.stringify({ option_ids: ['option-1', 'option-2'] }) }),
      ),
    );
    await waitFor(() => expect(invalidate).toHaveBeenCalled());
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it('submits a Duo vote only with exactly two people and never offers a third', async () => {
    const fetchMock = mockFetch();
    renderForm({
      ballot: poll({
        kind: 'person',
        duo: true,
        max_choices: 2,
        options: [
          { id: 'option-1', label: 'Alice Beispiel', user_id: 'user-alice' },
          { id: 'option-2', label: 'Bob Beispiel', user_id: 'user-bob' },
          { id: 'option-3', label: 'Cara Beispiel', user_id: 'user-cara' },
          { id: 'option-4', label: 'Mia Beispiel', user_id: student.id },
        ],
      }),
    });

    expect(screen.getByRole('group', { name: 'Wähle zwei Personen' })).toBeInTheDocument();
    expect(screen.getByText('Wähle zwei Personen', { selector: 'p' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '0 von 2' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Alice Beispiel' }));
    expect(screen.getByRole('button', { name: '1 von 2' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Bob Beispiel' }));
    expect(screen.getByRole('button', { name: /Cara Beispiel/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Mia Beispiel.*Eigene Stimme nicht erlaubt/ })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Stimme speichern' }));

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/v1/categories/poll-1/ballot',
        expect.objectContaining({ method: 'PUT', body: JSON.stringify({ option_ids: ['option-1', 'option-2'] }) }),
      ),
    );
  });

  it('does not let a single remaining person of a saved Duo vote be submitted', () => {
    renderForm({
      ballot: poll({
        kind: 'person',
        duo: true,
        max_choices: 2,
        my_option_ids: ['option-1'],
        options: [
          { id: 'option-1', label: 'Alice Beispiel', user_id: 'user-alice' },
          { id: 'option-2', label: 'Bob Beispiel', user_id: 'user-bob' },
        ],
      }),
      choices: ['option-1'],
    });
    expect(screen.getByRole('button', { name: '1 von 2' })).toBeDisabled();
  });

  it('requires the full configured individual selection before letting a voter submit', async () => {
    const fetchMock = mockFetch();
    renderForm({ ballot: poll({ kind: 'person', exact_choices: true, max_choices: 2 }) });

    expect(screen.getByRole('group', { name: 'Wähle genau 2 Personen' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Zusammen' }));
    expect(screen.getByRole('button', { name: '1 von 2' })).toBeDisabled();
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Einmalig' }));
    expect(screen.getByRole('button', { name: /Für immer/ })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Stimme speichern' }));

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/v1/categories/poll-1/ballot',
        expect.objectContaining({ body: JSON.stringify({ option_ids: ['option-1', 'option-2'] }) }),
      ),
    );
  });

  it('keeps the exact target if a voter no longer has enough eligible options', () => {
    renderForm({
      ballot: poll({
        kind: 'person',
        exact_choices: true,
        max_choices: 2,
        options: [
          { id: 'option-1', label: 'Alice Beispiel', user_id: 'user-alice' },
          { id: 'option-2', label: student.name, user_id: student.id },
        ],
      }),
      choices: ['option-1'],
    });

    expect(screen.getByRole('button', { name: '1 von 2' })).toBeDisabled();
    expect(screen.getByText('Für diese Abstimmung stehen dir aktuell zu wenige Personen zur Auswahl.')).toBeVisible();
  });

  it('shows accessible proposal rows, removable chips, and progress until the full selection is ready', () => {
    renderForm();

    const emptyProgress = screen.getByRole('button', { name: '0 von 2' });
    expect(emptyProgress).toBeDisabled();
    expect(emptyProgress.style.getPropertyValue('--ballot-progress')).toBe('0%');
    expect(screen.queryByText('0 von 2 ausgewählt')).toBeNull();
    expect(screen.getByRole('button', { name: 'Zusammen' })).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(screen.getByRole('button', { name: 'Zusammen' }));
    const partialProgress = screen.getByRole('button', { name: '1 von 2' });
    expect(partialProgress).toBeDisabled();
    expect(partialProgress.style.getPropertyValue('--ballot-progress')).toBe('50%');
    expect(screen.getByRole('button', { name: 'Zusammen entfernen' })).toBeInTheDocument();
    expect(screen.queryByText('1 von 2 ausgewählt')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Zusammen entfernen' }));
    expect(screen.getByRole('button', { name: 'Zusammen' })).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(screen.getByRole('button', { name: 'Zusammen' }));
    fireEvent.click(screen.getByRole('button', { name: 'Einmalig' }));
    const ready = screen.getByRole('button', { name: 'Stimme speichern' });
    expect(ready).toBeEnabled();
    expect(ready.style.getPropertyValue('--ballot-progress')).toBe('100%');
  });

  it('uses the available option count when it is below max_choices', () => {
    const ballot = poll({
      max_choices: 5,
      options: [
        { id: 'option-1', label: 'Zusammen' },
        { id: 'option-2', label: 'Einmalig' },
      ],
    });
    renderForm({ ballot });

    expect(screen.getByRole('button', { name: '0 von 2' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Zusammen' }));
    expect(screen.getByRole('button', { name: '1 von 2' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Einmalig' }));
    expect(screen.getByRole('button', { name: 'Stimme speichern' })).toBeEnabled();
  });

  it('keeps the empty option target finite when a poll has no available options', () => {
    renderForm({ ballot: poll({ options: [] }) });

    expect(screen.getByText('Keine Auswahlmöglichkeiten gefunden.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '0 von 1' })).toBeDisabled();
  });

  it('keeps a saved underfilled proposal ballot editable', async () => {
    const fetchMock = mockFetch();
    const ballot = poll({ max_choices: 3, my_option_ids: ['option-1'] });
    renderForm({ ballot, choices: ['option-1'] });

    const save = screen.getByRole('button', { name: /Stimme ändern/ });
    expect(save).toBeEnabled();
    expect(save).toHaveAccessibleName('Stimme ändern 1 von 3');
    fireEvent.click(save);

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/v1/categories/poll-1/ballot',
        expect.objectContaining({ method: 'PUT', body: JSON.stringify({ option_ids: ['option-1'] }) }),
      ),
    );
  });

  it('keeps partial person and word ballots saveable while showing progress', async () => {
    const fetchMock = mockFetch();
    const personBallot = poll({
      kind: 'person',
      max_choices: 2,
      options: [
        { id: 'person-1', label: 'Luca Bovelli', user_id: 'person-user-1' },
        { id: 'person-2', label: 'Mia Beispiel', user_id: 'person-user-2' },
      ],
    });
    const view = renderForm({ ballot: personBallot, choices: ['person-1'] });
    const personSave = screen.getByRole('button', { name: 'Stimme speichern 1 von 2' });
    expect(personSave).toBeEnabled();
    fireEvent.click(personSave);

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/v1/categories/poll-1/ballot',
        expect.objectContaining({ body: JSON.stringify({ option_ids: ['person-1'] }) }),
      ),
    );
    view.unmount();

    const wordsFetch = mockFetch();
    const wordBallot = poll({ kind: 'words', options: [], max_choices: 3 });
    renderForm({ ballot: wordBallot, choices: ['zusammenhalt'] });
    const wordSave = screen.getByRole('button', { name: 'Stimme speichern 1 von 3' });
    expect(wordSave).toBeEnabled();
    fireEvent.click(wordSave);

    await waitFor(() =>
      expect(wordsFetch).toHaveBeenCalledWith(
        '/api/v1/categories/poll-1/ballot',
        expect.objectContaining({ body: JSON.stringify({ words: ['zusammenhalt'] }) }),
      ),
    );
  });

  it('keeps changed choices when saving fails', async () => {
    mockFetch(500);
    const onSaved = vi.fn();
    renderForm({ onSaved });

    fireEvent.click(screen.getByRole('button', { name: 'Zusammen' }));
    fireEvent.click(screen.getByRole('button', { name: 'Einmalig' }));
    fireEvent.click(screen.getByRole('button', { name: 'Stimme speichern' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Die Stimme konnte nicht gespeichert werden.');
    expect(screen.getByRole('button', { name: 'Zusammen' })).toHaveAttribute('aria-pressed', 'true');
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('uses a fresh ballot id for each deliberate repeatable vote', async () => {
    const requests: Record<string, unknown>[] = [];
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      requests.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      return Response.json({ ballot_id: 'saved', option_ids: ['option-1'] });
    });
    vi.stubGlobal('fetch', fetchMock);
    renderForm({ ballot: poll({ repeatable: true }) });

    fireEvent.click(screen.getByRole('button', { name: 'Zusammen' }));
    fireEvent.click(screen.getByRole('button', { name: 'Einmalig' }));
    fireEvent.click(screen.getByRole('button', { name: 'Stimme speichern' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(screen.queryByText(/Namentliche Abstimmung/)).toBeNull();
    const reVote = await screen.findByRole('button', { name: 'Erneut abstimmen' });
    fireEvent.click(reVote);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));

    const firstId = requests[0].ballot_id;
    expect(firstId).toEqual(expect.any(String));
    expect(requests[0].option_ids).toEqual(['option-1', 'option-2']);
    expect(requests[1].option_ids).toEqual(['option-1', 'option-2']);
    expect(requests[1].ballot_id).not.toBe(firstId);
  });

  it('reuses the ballot id for a failed retry of the same selection', async () => {
    const requests: Record<string, unknown>[] = [];
    let attempt = 0;
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      requests.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      attempt += 1;
      return attempt === 1
        ? Response.json({ error: { message: 'Bitte erneut versuchen.' } }, { status: 500 })
        : Response.json({ ballot_id: 'saved', option_ids: ['option-1'] });
    });
    vi.stubGlobal('fetch', fetchMock);
    renderForm({ ballot: poll({ repeatable: true }) });

    fireEvent.click(screen.getByRole('button', { name: 'Zusammen' }));
    fireEvent.click(screen.getByRole('button', { name: 'Einmalig' }));
    fireEvent.click(screen.getByRole('button', { name: 'Stimme speichern' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Bitte erneut versuchen.');
    fireEvent.click(screen.getByRole('button', { name: 'Stimme speichern' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));

    expect(requests[0].ballot_id).toEqual(expect.any(String));
    expect(requests[1].ballot_id).toBe(requests[0].ballot_id);
  });

  it('replaces the pending ballot id if the selection changes after a failure', async () => {
    const requests: Record<string, unknown>[] = [];
    let attempt = 0;
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      requests.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      attempt += 1;
      return attempt === 1
        ? Response.json({ error: { message: 'Bitte erneut versuchen.' } }, { status: 500 })
        : Response.json({ ballot_id: 'saved', option_ids: ['option-1', 'option-2'] });
    });
    vi.stubGlobal('fetch', fetchMock);
    renderForm({ ballot: poll({ repeatable: true }) });

    fireEvent.click(screen.getByRole('button', { name: 'Zusammen' }));
    fireEvent.click(screen.getByRole('button', { name: 'Einmalig' }));
    fireEvent.click(screen.getByRole('button', { name: 'Stimme speichern' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Bitte erneut versuchen.');
    fireEvent.click(screen.getByRole('button', { name: 'Zusammen' }));
    expect(screen.getByRole('button', { name: '1 von 2' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Für immer' }));
    fireEvent.click(screen.getByRole('button', { name: 'Stimme speichern' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));

    expect(requests[0].ballot_id).not.toBe(requests[1].ballot_id);
    expect(requests[0].option_ids).toEqual(['option-1', 'option-2']);
    expect(requests[1].option_ids).toEqual(['option-2', 'option-3']);
  });

  it('reuses a repeatable word ballot id across remounts and creates a new id after success', async () => {
    const requests: Record<string, unknown>[] = [];
    let attempt = 0;
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      requests.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      attempt += 1;
      return attempt === 1
        ? Response.json({ error: { message: 'Bitte erneut versuchen.' } }, { status: 500 })
        : Response.json({ ballot_id: 'saved', words: ['apple', 'zebra'] });
    });
    vi.stubGlobal('fetch', fetchMock);
    const ballot = poll({ kind: 'words', repeatable: true, options: [], max_choices: 2 });
    const first = renderForm({ ballot, choices: ['zebra', 'apple'] });

    fireEvent.click(screen.getByRole('button', { name: 'Stimme speichern' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Bitte erneut versuchen.');
    first.unmount();

    renderForm({ ballot, choices: ['apple', 'zebra'] });
    fireEvent.click(screen.getByRole('button', { name: 'Stimme speichern' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(requests[0]).toEqual({ words: ['apple', 'zebra'], ballot_id: expect.any(String) });
    expect(requests[1]).toEqual({ ...requests[0] });
    expect(requests[1]).not.toHaveProperty('option_ids');

    fireEvent.click(await screen.findByRole('button', { name: 'Erneut abstimmen' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    expect(requests[2].ballot_id).not.toBe(requests[1].ballot_id);
  });

  it('submits a comma containing phrase as one entry when phrase mode is enabled', async () => {
    const fetchMock = mockFetch();
    renderForm({ ballot: poll({ kind: 'words', options: [], allow_phrases: true, max_choices: 3 }) });

    fireEvent.change(screen.getByLabelText(/Phrasen eingeben/), {
      target: { value: '  Zusammenhalt, der verbindet!  ' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Phrase hinzufügen' }));

    expect(screen.getByText('zusammenhalt, der verbindet!')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Stimme speichern 1 von 3' }));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/v1/categories/poll-1/ballot',
        expect.objectContaining({ body: JSON.stringify({ words: ['zusammenhalt, der verbindet!'] }) }),
      ),
    );
  });

  it.each([
    {
      reason: 'an ineligible voter',
      ballot: poll(),
      user: { ...student, status: 'disabled' as const },
      choices: ['option-1'],
    },
    { reason: 'a closed poll', ballot: poll({ status: 'closed' }), user: student, choices: ['option-1'] },
    { reason: 'an empty selection', ballot: poll(), user: student, choices: [] },
    {
      reason: 'a new proposal selection below its required count',
      ballot: poll(),
      user: student,
      choices: ['option-1'],
    },
    { reason: 'too many choices', ballot: poll({ max_choices: 1 }), user: student, choices: ['option-1', 'option-2'] },
    { reason: 'an unknown choice', ballot: poll(), user: student, choices: ['missing-option'] },
    { reason: 'a duplicate choice', ballot: poll(), user: student, choices: ['option-1', 'option-1'] },
    {
      reason: 'a forbidden self-vote',
      ballot: poll({ kind: 'person', options: [{ id: 'self', label: 'Mia Beispiel', user_id: student.id }] }),
      user: student,
      choices: ['self'],
    },
  ])('does not submit $reason even when the form is submitted directly', ({ ballot, user, choices }) => {
    const fetchMock = mockFetch();
    const { container } = renderForm({ ballot, user, choices });
    const form = container.querySelector('form');

    expect(form).not.toBeNull();
    fireEvent.submit(form!);

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('ignores another direct submit while a ballot request is pending', async () => {
    let finishRequest: (response: Response) => void = () => {};
    const fetchMock = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          finishRequest = resolve;
        }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const { container } = renderForm({ ballot: poll({ max_choices: 1 }), choices: ['option-1'] });
    const form = container.querySelector('form');

    fireEvent.submit(form!);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Stimme speichern' })).toBeDisabled());
    fireEvent.submit(form!);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    finishRequest(Response.json({ option_ids: ['option-1'], option_id: 'option-1' }));
  });
});
