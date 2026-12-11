import { useId, useState } from 'react';
import { Avatar, field, label } from './ui';

export type PeoplePickerOption = {
  id: string;
  name: string;
  user_id?: string | null;
};

type PeoplePickerMode = 'candidate' | 'ballot';

/** Searchable, keyboard-operable people selection shared by candidate setup and voting. */
export function PeoplePicker({
  legend,
  options,
  selectedIds,
  onChange,
  maxSelected,
  disabledUserIds = [],
  disabled = false,
  searchLabel = 'Person suchen',
  mode = 'candidate',
  avatars = false,
}: {
  legend: string;
  options: PeoplePickerOption[];
  selectedIds: string[];
  onChange: (ids: string[]) => void;
  maxSelected?: number;
  disabledUserIds?: string[];
  disabled?: boolean;
  searchLabel?: string;
  mode?: PeoplePickerMode;
  /** Ballot rows show profile pictures instead of crosses. */
  avatars?: boolean;
}) {
  const [search, setSearch] = useState('');
  const inputId = useId();
  const selected = new Set(selectedIds);
  const searchable = options.length >= 5;
  const ballot = mode === 'ballot';
  const matching = options.filter(
    (option) => !searchable || option.name.toLocaleLowerCase('de').includes(search.trim().toLocaleLowerCase('de')),
  );
  const atLimit = maxSelected !== undefined && selectedIds.length >= maxSelected;

  function toggle(option: PeoplePickerOption) {
    if (!selected.has(option.id)) setSearch('');
    if (selected.has(option.id)) {
      onChange(selectedIds.filter((id) => id !== option.id));
    } else if (maxSelected === 1) {
      onChange([option.id]);
    } else if (maxSelected === undefined || selectedIds.length < maxSelected) {
      onChange([...selectedIds, option.id]);
    }
  }

  const chips = (
    <ul
      className={ballot ? `ballot-selected-chips${selectedIds.length ? ' no-drag' : ''}` : 'flex flex-wrap gap-2'}
      aria-label="Ausgewählt"
      aria-hidden={selectedIds.length === 0 ? true : undefined}
    >
      {selectedIds.map((id) => {
        const option = options.find((item) => item.id === id);
        if (!option) return null;
        return (
          <li key={id} className="max-w-full">
            <button
              type="button"
              className="inline-flex min-h-10 max-w-full items-center gap-2 rounded-full bg-pop px-3 text-sm font-semibold text-ink hover:bg-pill focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
              aria-label={`${option.name} entfernen`}
              disabled={disabled}
              onClick={() => toggle(option)}
            >
              <span className={ballot ? 'min-w-0 truncate' : 'min-w-0 break-words'}>{option.name}</span>{' '}
              <span className="shrink-0" aria-hidden="true">
                ×
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
  const searchInput = (
    <input
      id={inputId}
      className={ballot ? undefined : field}
      type="search"
      maxLength={200}
      disabled={disabled}
      placeholder={searchLabel === 'Person suchen' ? 'Name suchen' : 'Option suchen'}
      value={search}
      onChange={(event) => setSearch(event.target.value)}
    />
  );

  const pickerContent = (
    <>
      {ballot && searchable ? (
        // Chips and search share one field. The label stays outside so chip text never names the searchbox.
        <div className="ballot-search no-drag">
          <label className="sr-only" htmlFor={inputId}>
            {searchLabel}
          </label>
          {selectedIds.length > 0 && chips}
          {searchInput}
        </div>
      ) : (
        <>
          {(selectedIds.length > 0 || ballot) && chips}
          {searchable && (
            <label className={label} htmlFor={inputId}>
              {searchLabel}
              {searchInput}
            </label>
          )}
        </>
      )}
      <ul
        className={
          ballot
            ? `ballot-choice-list${avatars ? '' : ' is-roomy'}`
            : 'max-h-64 space-y-1 overflow-y-auto rounded-ui bg-white p-2'
        }
        aria-label={`${legend}: Suchergebnisse`}
      >
        {matching.map((option) => {
          const isSelected = selected.has(option.id);
          const isSelf = option.user_id ? disabledUserIds.includes(option.user_id) : false;
          const isAtLimit = atLimit && !isSelected && maxSelected !== 1;
          const unavailable = isSelf || isAtLimit;
          return (
            <li key={option.id}>
              <button
                type="button"
                className={
                  ballot
                    ? `ballot-choice-row${unavailable && !isSelected ? ' is-unavailable' : ''}`
                    : `flex min-h-11 w-full items-center justify-between gap-3 rounded-ui px-3 text-left text-[15px] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ink ${unavailable ? 'cursor-not-allowed text-muted' : 'hover:bg-soft'}`
                }
                aria-pressed={isSelected}
                disabled={disabled || unavailable}
                onClick={() => toggle(option)}
              >
                {ballot &&
                  (avatars ? (
                    // Keyed on the user id so the colour matches this person's avatar everywhere else.
                    <Avatar user={{ id: option.user_id ?? option.id, name: option.name }} className="size-7 text-xs" />
                  ) : (
                    <BallotMark checked={isSelected} />
                  ))}
                <span className="min-w-0 grow break-words [overflow-wrap:anywhere]">{option.name}</span>
                {isSelf ? (
                  <small className="max-w-28 shrink-0 whitespace-normal text-right text-xs leading-tight sm:max-w-none">
                    Eigene Stimme nicht erlaubt
                  </small>
                ) : !ballot && isSelected ? (
                  <span className="shrink-0" aria-hidden="true">
                    Ausgewählt
                  </span>
                ) : null}
              </button>
            </li>
          );
        })}
        {matching.length === 0 && (
          <li className="px-3 py-2 text-sm text-muted" role="status">
            Keine Auswahlmöglichkeiten gefunden.
          </li>
        )}
      </ul>
    </>
  );

  if (ballot) {
    // Chromium wraps fieldset contents in an anonymous box that prevents choices from filling dashboard cards.
    return (
      <div className="ballot-picker" role="group" aria-label={legend}>
        {pickerContent}
      </div>
    );
  }

  return (
    <fieldset className="min-w-0 space-y-3" disabled={disabled}>
      <legend className={label}>{legend}</legend>
      <p className="text-sm text-muted" aria-live="polite">
        {maxSelected === undefined
          ? `${selectedIds.length} ausgewählt`
          : `${selectedIds.length} von ${maxSelected} ausgewählt`}
      </p>
      {pickerContent}
    </fieldset>
  );
}

function BallotMark({ checked }: { checked: boolean }) {
  return (
    <svg className="ballot-choice-mark" viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <circle cx="16" cy="16" r="12" />
      {checked && <path d="M5 5.5Q15 16 27 26.5M26.6 5Q15 16 5.6 27" />}
    </svg>
  );
}
