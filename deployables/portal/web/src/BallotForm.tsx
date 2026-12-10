import { useId, useState, type CSSProperties, type FormEvent, type KeyboardEvent } from 'react';
import type { Category } from './api';
import { api, json } from './api';
import './BallotForm.css';
import { PeoplePicker } from './PeoplePicker';
import { Arrow, notice, useAction, useSession } from './ui';

const pendingBallots = new Map<string, { id: string; selectionKey: string }>();

function ballotKey(userId: string, pollId: string) {
  return JSON.stringify([userId, pollId]);
}

function pendingBallotId(userId: string, pollId: string, selectionKey: string) {
  const key = ballotKey(userId, pollId);
  const pending = pendingBallots.get(key);
  const id = pending?.selectionKey === selectionKey ? pending.id : crypto.randomUUID();
  pendingBallots.set(key, { id, selectionKey });
  return id;
}

function clearPendingBallot(userId: string, pollId: string, id: string) {
  const key = ballotKey(userId, pollId);
  if (pendingBallots.get(key)?.id === id) pendingBallots.delete(key);
}

function BallotProgressButton({
  selected,
  target,
  label,
  disabled,
  actionable,
}: {
  selected: number;
  target: number;
  label: string;
  disabled: boolean;
  actionable: boolean;
}) {
  const progress = target > 0 ? Math.min(selected / target, 1) : 0;
  const complete = target > 0 && selected >= target;
  const showAction = complete || actionable;
  return (
    <button
      type="submit"
      className={`ballot-save-button${complete ? ' is-complete' : ''}`}
      style={{ '--ballot-progress': `${progress * 100}%` } as CSSProperties}
      disabled={disabled}
    >
      <span className="ballot-save-fill" aria-hidden="true" />
      <span className="ballot-save-content">
        <span aria-live="polite">{showAction ? label : `${selected} von ${target}`}</span>
        {showAction && !complete && (
          <>
            {' '}
            <span className="ballot-save-count">
              {selected} von {target}
            </span>
          </>
        )}
        <Arrow />
      </span>
    </button>
  );
}

// Shown on Redaktion pages only; students are not burdened with it.
export function BallotPrivacyNotice() {
  return (
    <p className="text-sm text-muted">
      Namentliche Abstimmung: Die Administration kann Stimmen und Änderungen zuordnen. Ergebnisse sind für Schüler:innen
      nicht sichtbar.
    </p>
  );
}

export function BallotForm({
  poll,
  choices,
  onChoicesChange,
  onSaved,
  onBusyChange,
  disabled = false,
}: {
  poll: Category;
  choices: string[];
  onChoicesChange: (ids: string[]) => void;
  onSaved?: () => void;
  onBusyChange?: (busy: boolean) => void;
  disabled?: boolean;
}) {
  const { user } = useSession();
  const action = useAction();
  const [submitted, setSubmitted] = useState(false);
  const savedChoices = poll.my_option_ids?.length ? poll.my_option_ids : poll.my_option_id ? [poll.my_option_id] : [];
  const eligible = user.status === 'active' && !poll.hidden;
  const disabledUserIds = poll.kind === 'person' && !poll.allow_self_vote ? [user.id] : [];
  const selectableOptionIds = new Set(
    poll.options
      .filter((option) => !option.user_id || !disabledUserIds.includes(option.user_id))
      .map((option) => option.id),
  );
  const requiredCount = poll.duo ? 2 : poll.exact_choices ? poll.max_choices : null;
  const progressTarget = requiredCount ?? Math.min(poll.max_choices, Math.max(selectableOptionIds.size, 1));
  const selectedCount = new Set(choices.filter((choice) => selectableOptionIds.has(choice))).size;
  const proposalNeedsFullSelection = poll.kind === 'proposal' && (poll.repeatable || savedChoices.length === 0);
  const meetsSelectionRequirement =
    requiredCount !== null
      ? selectedCount === requiredCount
      : !proposalNeedsFullSelection || (progressTarget > 0 && selectedCount >= progressTarget);
  const validChoices =
    poll.status === 'open' &&
    eligible &&
    choices.length > 0 &&
    choices.length <= poll.max_choices &&
    new Set(choices).size === choices.length &&
    choices.every((choice) => selectableOptionIds.has(choice));
  const canSubmit = validChoices && meetsSelectionRequirement && !action.busy && !disabled;

  if (poll.kind === 'words') {
    return (
      <WordsBallotForm
        poll={poll}
        words={choices}
        onWordsChange={onChoicesChange}
        onSaved={onSaved}
        onBusyChange={onBusyChange}
        disabled={disabled}
      />
    );
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit) return;
    const submittedChoices = poll.repeatable ? choices.toSorted() : choices;
    const ballotId = poll.repeatable ? pendingBallotId(user.id, poll.id, JSON.stringify(submittedChoices)) : undefined;
    onBusyChange?.(true);
    void action
      .run(async () => {
        await api(
          `/categories/${poll.id}/ballot`,
          json('PUT', { option_ids: submittedChoices, ...(ballotId ? { ballot_id: ballotId } : {}) }),
        );
        if (ballotId) {
          clearPendingBallot(user.id, poll.id, ballotId);
          setSubmitted(true);
        }
        onSaved?.();
      }, 'Deine Stimme wurde gespeichert.')
      .finally(() => {
        onBusyChange?.(false);
      });
  }

  const actionLabel = poll.repeatable
    ? savedChoices.length || submitted
      ? 'Erneut abstimmen'
      : 'Stimme speichern'
    : savedChoices.length
      ? 'Stimme ändern'
      : 'Stimme speichern';
  const selectionLabel =
    requiredCount === null
      ? `${poll.kind === 'person' ? 'Personen' : 'Optionen'} auswählen`
      : poll.duo
        ? 'Wähle zwei Personen'
        : `Wähle genau ${requiredCount} ${requiredCount === 1 ? 'Person' : 'Personen'}`;

  return (
    <>
      {action.feedback}
      <form className="ballot-form" onSubmit={submit}>
        {requiredCount !== null && <p className="text-sm text-muted">{selectionLabel}</p>}
        <PeoplePicker
          mode="ballot"
          avatars={poll.kind === 'person'}
          legend={selectionLabel}
          searchLabel={poll.kind === 'person' ? 'Person suchen' : 'Option suchen'}
          options={poll.options.map((option) => ({
            id: option.id,
            name: option.label,
            user_id: option.user_id,
          }))}
          selectedIds={choices}
          onChange={onChoicesChange}
          maxSelected={poll.max_choices}
          disabledUserIds={disabledUserIds}
          disabled={disabled || poll.status !== 'open' || !eligible || action.busy}
        />
        {poll.status === 'open' && (
          <BallotProgressButton
            selected={selectedCount}
            target={progressTarget}
            label={actionLabel}
            disabled={!canSubmit}
            actionable={validChoices && meetsSelectionRequirement && !disabled}
          />
        )}
        {poll.exact_choices && eligible && poll.status === 'open' && selectableOptionIds.size < progressTarget && (
          <p className={notice}>Für diese Abstimmung stehen dir aktuell zu wenige Personen zur Auswahl.</p>
        )}
        {!eligible && <p className={notice}>Nur freigegebene Mitglieder des Jahrgangs dürfen abstimmen.</p>}
      </form>
    </>
  );
}

function normalizeWord(value: string) {
  return value.trim().toLowerCase().normalize('NFC');
}

function WordsBallotForm({
  poll,
  words,
  onWordsChange,
  onSaved,
  onBusyChange,
  disabled = false,
}: {
  poll: Category;
  words: string[];
  onWordsChange: (words: string[]) => void;
  onSaved?: () => void;
  onBusyChange?: (busy: boolean) => void;
  disabled?: boolean;
}) {
  const { user } = useSession();
  const fieldId = useId();
  const action = useAction();
  const savedWords = poll.my_words ?? [];
  const [input, setInput] = useState('');
  const [inputError, setInputError] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const eligible = user.status === 'active' && !poll.hidden;
  const allowPhrases = poll.allow_phrases === true;
  const entryLabel = allowPhrases ? 'Einträge' : 'Wörter';
  const readOnly = poll.status !== 'open' || disabled || !eligible;
  const validWords =
    words.length > 0 &&
    words.length <= poll.max_choices &&
    new Set(words).size === words.length &&
    words.every(
      (word) =>
        word.length > 0 &&
        normalizeWord(word) === word &&
        (allowPhrases || !/\s/u.test(word)) &&
        !/\p{Cc}/u.test(word) &&
        Array.from(word).length <= 64,
    );
  const canSubmit = poll.status === 'open' && eligible && validWords && !action.busy && !disabled;

  function addWords(raw = input) {
    if (readOnly || action.busy) return;
    const candidates = (allowPhrases ? [raw] : raw.split(',')).map(normalizeWord).filter(Boolean);
    if (!candidates.length) {
      setInputError(allowPhrases ? 'Gib eine Phrase ein.' : 'Gib ein Wort ein.');
      return;
    }
    const next = [...words];
    let error = '';
    for (const word of candidates) {
      if ((!allowPhrases && /\s/u.test(word)) || /\p{Cc}/u.test(word)) {
        error ||= allowPhrases
          ? 'Der Eintrag darf keine Steuerzeichen enthalten.'
          : 'Jeder Eintrag muss aus genau einem Wort ohne Steuerzeichen bestehen.';
        continue;
      }
      if (Array.from(word).length > 64) {
        error ||= allowPhrases
          ? 'Eine Phrase darf höchstens 64 Zeichen lang sein.'
          : 'Ein Wort darf höchstens 64 Zeichen lang sein.';
        continue;
      }
      if (next.includes(word)) continue;
      if (next.length >= poll.max_choices) {
        error ||= `Du kannst höchstens ${poll.max_choices} ${entryLabel} auswählen.`;
        continue;
      }
      next.push(word);
    }
    onWordsChange(next);
    setInputError(error);
    if (!error) setInput('');
  }

  function onWordKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if ((event.key === 'Enter' && !event.nativeEvent.isComposing) || (!allowPhrases && event.key === ',')) {
      event.preventDefault();
      addWords();
    }
  }

  function removeWord(word: string) {
    onWordsChange(words.filter((item) => item !== word));
    setInputError('');
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit) return;
    const submittedWords = poll.repeatable ? words.toSorted() : words;
    const ballotId = poll.repeatable ? pendingBallotId(user.id, poll.id, JSON.stringify(submittedWords)) : undefined;
    onBusyChange?.(true);
    void action
      .run(async () => {
        await api(
          `/categories/${poll.id}/ballot`,
          json('PUT', { words: submittedWords, ...(ballotId ? { ballot_id: ballotId } : {}) }),
        );
        if (ballotId) {
          clearPendingBallot(user.id, poll.id, ballotId);
          setSubmitted(true);
        }
        onSaved?.();
      }, `Deine ${entryLabel} wurden gespeichert.`)
      .finally(() => {
        onBusyChange?.(false);
      });
  }

  const actionLabel = poll.repeatable
    ? savedWords.length || submitted
      ? 'Erneut abstimmen'
      : 'Stimme speichern'
    : savedWords.length
      ? 'Stimme ändern'
      : 'Stimme speichern';

  return (
    <>
      {action.feedback}
      <form className="ballot-form ballot-form--words" onSubmit={submit}>
        {poll.status === 'open' && (
          <>
            <label className="block text-sm font-bold" htmlFor={`${fieldId}-word-input`}>
              {allowPhrases ? 'Phrasen' : 'Wörter'} eingeben (bis zu {poll.max_choices})
              <span className="sr-only">
                ,{' '}
                {allowPhrases ? 'eine Phrase mit Enter hinzufügen' : 'jeweils ein Wort mit Enter oder Komma hinzufügen'}
              </span>
              <input
                id={`${fieldId}-word-input`}
                className="mt-1.5 block min-h-12 w-full rounded-ui border-2 border-line bg-white px-4 py-2 text-[15px] font-normal text-ink placeholder:text-muted focus:border-ink"
                value={input}
                maxLength={256}
                disabled={readOnly || words.length >= poll.max_choices || action.busy}
                placeholder={allowPhrases ? 'z. B. Zusammenhalt, der verbindet!' : 'z. B. Zusammenhalt'}
                onChange={(event) => {
                  setInput(event.target.value);
                  setInputError('');
                }}
                onKeyDown={onWordKeyDown}
                aria-describedby={`${fieldId}-word-help`}
              />
            </label>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p id={`${fieldId}-word-help`} className="text-sm text-muted">
                {allowPhrases
                  ? 'Eine Phrase pro Eintrag, höchstens 64 Zeichen.'
                  : 'Ein Wort pro Eintrag, höchstens 64 Zeichen.'}
              </p>
              <button
                className="rounded-full bg-pop px-4 py-2 text-sm font-bold text-ink transition-colors hover:bg-pill disabled:cursor-not-allowed disabled:opacity-50"
                type="button"
                disabled={readOnly || !input.trim() || action.busy}
                onClick={() => addWords()}
              >
                {allowPhrases ? 'Phrase hinzufügen' : 'Wort hinzufügen'}
              </button>
            </div>
            {inputError && (
              <p className="text-sm text-bad" role="alert">
                {inputError}
              </p>
            )}
          </>
        )}
        {words.length > 0 ? (
          <ul
            className="ballot-word-chips no-drag"
            aria-label={poll.status === 'open' ? `Ausgewählte ${entryLabel}` : `Deine gespeicherten ${entryLabel}`}
          >
            {words.map((word) => (
              <li key={word} className="ballot-word-chip">
                <span>{word}</span>
                {poll.status === 'open' && !readOnly && (
                  <button
                    type="button"
                    className="rounded-full px-1 text-base leading-none text-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                    aria-label={`${allowPhrases ? 'Eintrag' : 'Wort'} ${word} entfernen`}
                    disabled={action.busy}
                    onClick={() => removeWord(word)}
                  >
                    ×
                  </button>
                )}
              </li>
            ))}
          </ul>
        ) : null}
        {poll.status === 'open' && !readOnly && (
          <BallotProgressButton
            selected={words.length}
            target={poll.max_choices}
            label={actionLabel}
            disabled={!canSubmit}
            actionable={poll.status === 'open' && eligible && validWords && !disabled}
          />
        )}
        {!eligible && <p className={notice}>Nur freigegebene Mitglieder des Jahrgangs dürfen abstimmen.</p>}
      </form>
    </>
  );
}
