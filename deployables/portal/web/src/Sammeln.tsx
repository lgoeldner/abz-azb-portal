// The student's page per kind of contribution (design: Luca Bovelli's Sammeln): the form on a card with
// its button at the foot, and what the student already handed in under "Von dir" directly below.
// Memories and ideas share one text field; pills above it pick the open Sammlung (its description is the prompt).
// Photos carry an optional Stichwort; "Von dir" groups them by it.
import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState, type DragEvent, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { api, date, day, json, type Category, type Submission } from './api';
import { LocalThumb, PhotoGallery, captionHint, captionPlaceholder, photosFromSubmissions } from './PhotoGallery';
import { Arrow, Empty, btn, heading, kindLabel, notice, studentStatusLabel, useAction } from './ui';

type SelectedImage = { file: File; caption: string; captionOpen?: boolean };

const MAX_PHOTOS = 10;
const MAX_TAG = 60;

export function photoValidationError(files: File[], alreadyAttached = 0) {
  if (files.length + alreadyAttached > MAX_PHOTOS) return 'Bitte wähle höchstens 10 Bilder aus.';
  if (files.some((file) => file.size > 20 * 1024 * 1024)) return 'Jedes Bild darf höchstens 20 MiB groß sein.';
  const extensions: Record<string, string[]> = {
    'image/jpeg': ['jpg', 'jpeg'],
    'image/png': ['png'],
    'image/webp': ['webp'],
  };
  if (
    files.some((file) => {
      const extension = file.name.split('.').pop()?.toLowerCase();
      const supported = extensions[file.type];
      return !supported || !extension || !supported.includes(extension);
    })
  )
    return 'Bitte wähle nur JPEG-, PNG- oder WebP-Bilder aus.';
  return '';
}

/** The title is required by the API; memories and ideas have one text field, so the title is its first line. */
export function titleFromText(text: string, fallback: string) {
  const line = text
    .split('\n')
    .map((part) => part.replace(/\s+/g, ' ').trim())
    .find(Boolean);
  if (!line) return fallback;
  if (line.length <= 80) return line;
  const cut = line.slice(0, 80);
  const space = cut.lastIndexOf(' ');
  return `${(space > 40 ? cut.slice(0, space) : cut).replace(/[\s.,;:!?-]+$/, '')}…`;
}

/** Why a collection takes no new entry from this student (null: it does). */
export function addBlock(category: Category, own: Submission[]): 'closed' | 'filled' | null {
  if (category.status !== 'open') return 'closed';
  if (category.repeatable) return null;
  const entry = own.find((s) => s.category_id === category.id);
  if (!entry) return null;
  return category.kind === 'photo' && entry.status === 'pending' ? null : 'filled';
}

export function BlockedMessage({
  reason,
  category,
  own,
}: {
  reason: 'closed' | 'filled';
  category: Category;
  own: Submission[];
}) {
  const existing = own.find((s) => s.category_id === category.id);
  return reason === 'closed' ? (
    <Empty>Neue Beiträge können nur in offenen Abstimmungen eingereicht werden.</Empty>
  ) : (
    <Empty>
      Du hast bereits einen Beitrag in dieser Abstimmung.{' '}
      {existing && <Link to={`/beitraege/${existing.id}`}>Zum gespeicherten Beitrag</Link>}
    </Empty>
  );
}

const fieldBase =
  'block w-full border-2 border-line bg-white px-4 text-[15px] text-ink placeholder:text-muted focus:border-ink disabled:opacity-60';
// Radii by depth: the card is the inner radius plus its padding, everything inside takes the inner radius or is a capsule.
const cardClass =
  'min-w-0 space-y-5 bg-soft p-5 sm:p-6 rounded-[calc(var(--radius-ui)+1.25rem)] sm:rounded-[calc(var(--radius-ui)+1.5rem)]';
const textarea = `${fieldBase} rounded-ui py-3 h-40 resize-none overflow-y-auto sm:h-44`;
const input = `${fieldBase} min-h-12 rounded-full py-2`;
const smallLabel = 'block text-sm font-bold';

export function Pills({
  label,
  items,
  value,
  onPick,
  disabled,
}: {
  label: string;
  items: { id: string; text: string }[];
  value: string;
  onPick: (id: string) => void;
  disabled?: boolean;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
      {items.map((item) => {
        const picked = item.id === value;
        return (
          <button
            key={item.id}
            type="button"
            role="radio"
            aria-checked={picked}
            disabled={disabled}
            onClick={() => onPick(item.id)}
            className={`min-h-11 max-w-full break-words rounded-full border-2 px-4 py-1.5 text-left text-sm font-semibold transition-colors disabled:opacity-60 ${
              picked ? 'border-ink bg-ink text-white' : 'border-line bg-white text-ink hover:border-ink'
            }`}
          >
            {item.text}
          </button>
        );
      })}
    </div>
  );
}

export function Sammeln({
  category,
  categories,
  own,
}: {
  category: Category;
  categories: Category[];
  own: Submission[];
}) {
  const kind = category.kind;
  const isPhoto = kind === 'photo';
  const isQuote = kind === 'quote';
  const picksCollection = kind === 'memory' || kind === 'idea';
  const action = useAction();
  const key = useRef(crypto.randomUUID());
  const [saved, setSaved] = useState<Submission | null>(null);
  const [sel, setSel] = useState(category.id);
  const [body, setBody] = useState('');
  const [source, setSource] = useState('');
  const [context, setContext] = useState('');
  const [images, setImages] = useState<SelectedImage[]>([]);
  const [tag, setTag] = useState(() =>
    isPhoto ? (own.find((s) => s.category_id === category.id && !category.repeatable)?.tag ?? '') : '',
  );
  const [ownTag, setOwnTag] = useState(false);
  const [over, setOver] = useState(false);

  const choices = picksCollection
    ? categories.filter((c) => c.kind === kind && !addBlock(c, own))
    : addBlock(category, own)
      ? []
      : [category];
  const current = choices.find((c) => c.id === sel) ?? choices[0] ?? (saved ? category : undefined);
  const blocked = addBlock(category, own);
  const existing =
    isPhoto && current && !current.repeatable ? own.find((s) => s.category_id === current.id) : undefined;

  const earlierTags: string[] = [];
  for (const s of [...own].sort((a, b) => b.updated_at.localeCompare(a.updated_at)))
    if (s.category_id === current?.id && s.tag && s.status !== 'withdrawn' && !earlierTags.includes(s.tag))
      earlierTags.push(s.tag);

  function reset() {
    key.current = crypto.randomUUID();
    setSaved(null);
    setBody('');
    setSource('');
    setContext('');
    setImages([]);
    setTag('');
    setOwnTag(false);
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!current) return;
    await action.run(
      async () => {
        if (isPhoto) {
          const files = images.map((image) => image.file);
          const invalid = photoValidationError(files, saved?.attachments.length ?? existing?.attachments.length ?? 0);
          if (invalid) throw new Error(invalid);
          if (!saved && !images.length) throw new Error('Bitte wähle mindestens ein Foto aus.');
          const stichwort = tag.trim();
          let entry: Submission | null = saved ?? existing ?? null;
          let remaining = [...images];
          if (!entry) {
            const first = remaining.shift()!;
            const create = new FormData();
            create.set('category_id', current.id);
            create.set('idempotency_key', key.current);
            create.set('file', first.file);
            if (stichwort) create.set('tag', stichwort);
            if (first.caption.trim()) create.set('caption', first.caption);
            entry = await api<Submission>('/submissions', { method: 'POST', body: create });
            setSaved(entry);
            setImages([...remaining]);
          } else if (!saved && (entry.tag ?? '') !== stichwort) {
            // Adding to an existing batch: its Stichwort is changed first so the uploads pick up the new version.
            entry = await api<Submission>(
              `/submissions/${entry.id}`,
              json('PATCH', {
                version: entry.version,
                category_id: entry.category_id,
                title: entry.title,
                body: entry.body,
                context: entry.context,
                tag: stichwort,
              }),
            );
          }
          for (const image of remaining) {
            const upload = new FormData();
            upload.set('file', image.file);
            upload.set('version', String(entry.version));
            if (image.caption.trim()) upload.set('caption', image.caption);
            entry = await api<Submission>(`/submissions/${entry.id}/attachments`, { method: 'POST', body: upload });
            setSaved(entry);
            remaining = remaining.slice(1);
            setImages([...remaining]);
          }
        } else {
          const text = body.trim();
          await api<Submission>(
            '/submissions',
            json('POST', {
              idempotency_key: key.current,
              category_id: current.id,
              title: isQuote ? source.trim() : titleFromText(text, current.name),
              body: text,
              context: isQuote ? context : '',
            }),
          );
        }
        reset();
      },
      isPhoto ? 'Hochgeladen. Danke!' : 'Eingereicht. Danke!',
    );
  }

  const addFiles = (files: File[]) => {
    const picked = files.map((file) => ({ file, caption: '' }));
    if (picked.length) setImages((now) => [...now, ...picked]);
  };
  const drop = isPhoto
    ? {
        onDragOver: (e: DragEvent) => {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'copy';
          setOver(true);
        },
        onDragLeave: () => setOver(false),
        onDrop: (e: DragEvent) => {
          e.preventDefault();
          setOver(false);
          addFiles([...e.dataTransfer.files].filter((file) => file.type.startsWith('image/')));
        },
      }
    : {};
  const ready = isPhoto ? images.length > 0 || !!saved : isQuote ? !!body.trim() && !!source.trim() : !!body.trim();

  return (
    <div className="min-w-0 space-y-10">
      {!current ? (
        <BlockedMessage reason={blocked ?? 'closed'} category={category} own={own} />
      ) : (
        <form className={cardClass} onSubmit={submit}>
          {picksCollection && choices.length > 1 && (
            <div className="space-y-2">
              <p className={smallLabel}>Welche Art?</p>
              <Pills
                label="Welche Art?"
                items={choices.map((c) => ({ id: c.id, text: c.name }))}
                value={current.id}
                disabled={action.busy}
                onPick={(id) => {
                  if (id === current.id) return;
                  // What was written stays; a failed send under the old Sammlung is not retried under the new one.
                  key.current = crypto.randomUUID();
                  setSel(id);
                }}
              />
            </div>
          )}
          {picksCollection && (
            <label className="block">
              <span className="sr-only">Dein Beitrag</span>
              <textarea
                className={textarea}
                name="body"
                placeholder={current.description || current.name}
                maxLength={20000}
                value={body}
                disabled={action.busy}
                onChange={(e) => setBody(e.target.value)}
              />
            </label>
          )}
          {isQuote && (
            <div className="space-y-4">
              <label className={smallLabel}>
                Dein Zitat
                <textarea
                  className={`${textarea} mt-1.5 font-serif text-xl`}
                  name="body"
                  placeholder="Dieser eine Satz …"
                  maxLength={20000}
                  value={body}
                  disabled={action.busy}
                  onChange={(e) => setBody(e.target.value)}
                />
              </label>
              <label className={smallLabel}>
                Zitat von
                <input
                  className={`${input} mt-1.5`}
                  name="title"
                  placeholder="Name oder Quelle"
                  maxLength={200}
                  required
                  value={source}
                  disabled={action.busy}
                  onChange={(e) => setSource(e.target.value)}
                />
              </label>
              <label className={smallLabel}>
                Kontext & Hinweise <small className="font-normal text-muted">optional</small>
                <textarea
                  className={`${fieldBase} mt-1.5 h-20 resize-none overflow-y-auto rounded-ui py-3`}
                  name="context"
                  placeholder="Wer, wann, wo?"
                  maxLength={5000}
                  value={context}
                  disabled={action.busy}
                  onChange={(e) => setContext(e.target.value)}
                />
              </label>
            </div>
          )}
          {isPhoto && (
            <>
              <label
                {...drop}
                className={`flex min-w-0 cursor-pointer flex-col items-center gap-1 rounded-ui border-2 border-dashed px-4 py-6 text-center transition-colors ${
                  over ? 'border-ink bg-white' : 'border-ink/30 bg-white/60 hover:border-ink'
                }`}
              >
                <span className="text-[15px] font-bold">Fotos hierher ziehen oder auswählen</span>
                <small className="max-w-prose break-words font-normal text-muted">
                  Mindestens ein Foto. JPEG, PNG oder WebP, höchstens 10 Bilder, je 20 MiB und höchstens 24 Megapixel.
                  Pro Bild passt ein Bildtext.
                </small>
                <input
                  className="sr-only"
                  type="file"
                  multiple
                  accept="image/jpeg,image/png,image/webp"
                  disabled={action.busy}
                  onChange={(e) => {
                    addFiles(Array.from(e.target.files ?? []));
                    e.currentTarget.value = '';
                  }}
                />
              </label>
              {!!images.length && (
                <>
                  <p id="new-caption-hint" className="text-sm text-muted">
                    {captionHint}
                  </p>
                  <ul className="grid min-w-0 items-start gap-3 sm:grid-cols-2" aria-label="Ausgewählte Fotos">
                    {images.map((image, index) => (
                      <li
                        key={`${image.file.name}-${image.file.size}-${image.file.lastModified}-${index}`}
                        className="min-w-0 rounded-ui bg-white p-3"
                      >
                        <LocalThumb file={image.file} />
                        <div className="mt-2 flex items-center justify-between gap-2">
                          <strong className="min-w-0 truncate text-sm" title={image.file.name}>
                            {image.file.name}
                          </strong>
                          <button
                            type="button"
                            className={btn.text}
                            disabled={action.busy}
                            onClick={() => setImages((now) => now.filter((_, i) => i !== index))}
                          >
                            Entfernen
                          </button>
                        </div>
                        {!image.captionOpen && !image.caption ? (
                          <button
                            type="button"
                            className={`${btn.text} mt-2`}
                            disabled={action.busy}
                            onClick={() =>
                              setImages((now) => now.map((c, i) => (i === index ? { ...c, captionOpen: true } : c)))
                            }
                          >
                            + Bildtext ergänzen
                          </button>
                        ) : (
                          <label className={`${smallLabel} mt-3`}>
                            Bildtext <small className="font-normal text-muted">optional</small>
                            <textarea
                              className={`${fieldBase} mt-1.5 rounded-ui py-2`}
                              autoFocus={!image.caption}
                              rows={3}
                              maxLength={2000}
                              placeholder={captionPlaceholder}
                              aria-describedby="new-caption-hint"
                              value={image.caption}
                              disabled={action.busy}
                              onChange={(e) =>
                                setImages((now) =>
                                  now.map((c, i) => (i === index ? { ...c, caption: e.target.value } : c)),
                                )
                              }
                            />
                          </label>
                        )}
                      </li>
                    ))}
                  </ul>
                </>
              )}
              <div className="space-y-2">
                <p className={smallLabel}>
                  Stichwort <small className="font-normal text-muted">optional</small>
                </p>
                {earlierTags.length > 0 && (
                  <Pills
                    label="Stichwort wählen"
                    items={earlierTags.map((t) => ({ id: t, text: t }))}
                    value={ownTag ? '' : tag.trim()}
                    disabled={action.busy}
                    onPick={(t) => {
                      // Picking the chosen pill again clears it.
                      setOwnTag(false);
                      setTag(t === tag.trim() && !ownTag ? '' : t);
                    }}
                  />
                )}
                <input
                  className={input}
                  type="text"
                  aria-label="Eigenes Stichwort"
                  placeholder={earlierTags.length ? 'Oder ein neues Stichwort' : 'Zum Beispiel Mottowoche'}
                  maxLength={MAX_TAG}
                  value={ownTag ? tag : ''}
                  disabled={action.busy}
                  onChange={(e) => {
                    // Typing picks your own word and unpicks a pill; emptying the field picks nothing.
                    setOwnTag(!!e.target.value.trim());
                    setTag(e.target.value);
                  }}
                />
              </div>
              <small className="block text-muted">
                Bitte lade nur Bilder hoch, die du für unsere Abizeitung verwenden darfst.
              </small>
            </>
          )}
          {saved && isPhoto && (
            <p className={notice}>
              Das erste Foto ist gespeichert. Noch ausstehende Fotos kannst du erneut hochladen.{' '}
              <button type="button" className="font-semibold underline" onClick={reset}>
                Ohne weitere Fotos fortfahren
              </button>
            </p>
          )}
          {action.feedback}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="min-w-0 text-sm text-muted">
              {current.closes_at && !current.ongoing ? `Bis ${day(current.closes_at)}` : ''}
            </span>
            <button className={btn.primary} disabled={action.busy || !ready}>
              {action.busy
                ? 'Wird gespeichert …'
                : isPhoto
                  ? saved
                    ? 'Weitere Fotos hochladen'
                    : 'Fotos einreichen'
                  : 'Beitrag einreichen'}{' '}
              <Arrow />
            </button>
          </div>
        </form>
      )}
      <OwnEntries category={current ?? category} categories={categories} own={own} />
    </div>
  );
}

function OwnEntries({ category, categories, own }: { category: Category; categories: Category[]; own: Submission[] }) {
  const kind = category.kind;
  const picksCollection = kind === 'memory' || kind === 'idea';
  const ids = new Set(
    categories.filter((c) => (picksCollection ? c.kind === kind : c.id === category.id)).map((c) => c.id),
  );
  const mine = own.filter((s) => ids.has(s.category_id)).sort((a, b) => b.created_at.localeCompare(a.created_at));
  if (!mine.length) return null;
  const nameOf = (id: string) => categories.find((c) => c.id === id)?.name ?? 'Beitrag';
  return (
    <section aria-labelledby="own-entries" className="min-w-0 space-y-4">
      <h2 id="own-entries" className={heading}>
        Von dir
      </h2>
      {kind === 'photo' ? (
        <OwnPhotos entries={mine} />
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-ui border-2 border-line bg-white">
          {mine.map((s) => (
            <li key={s.id} className="min-w-0">
              <Link className="block px-4 py-3.5 transition-colors hover:bg-pop/30" to={`/beitraege/${s.id}`}>
                {picksCollection && (
                  <small className="mb-1 block text-xs font-bold uppercase tracking-wide text-muted">
                    {nameOf(s.category_id)}
                  </small>
                )}
                <EntryText s={s} kind={kind} />
                <small className="mt-1 block text-[13px] text-muted">
                  {studentStatusLabel(s.status)} · {date(s.created_at)}
                </small>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function EntryText({ s, kind }: { s: Submission; kind: Category['kind'] }): ReactNode {
  if (kind === 'quote')
    return (
      <>
        <span className="line-clamp-3 block whitespace-pre-wrap break-words font-serif text-lg leading-snug">
          „{s.body}“
        </span>
        <cite className="mt-0.5 block break-words text-sm not-italic text-muted">{s.title}</cite>
      </>
    );
  // Entries from before the single text field have a title of their own; newer ones start their text with it.
  const own = !!s.body && !s.body.startsWith(s.title.replace(/…$/, ''));
  return (
    <>
      {(own || !s.body) && <strong className="block break-words text-[15px] font-semibold">{s.title}</strong>}
      {s.body && <span className="line-clamp-3 block whitespace-pre-wrap break-words text-[15px]">{s.body}</span>}
    </>
  );
}

/** The student's own photo batches of one collection, grouped by Stichwort; withdrawn batches are gone from the view. */
function OwnPhotos({ entries }: { entries: Submission[] }) {
  const queryClient = useQueryClient();
  const action = useAction();
  const live = entries.filter((s) => s.status !== 'withdrawn');
  const ownerByPhoto = new Map(live.flatMap((entry) => entry.attachments.map((photo) => [photo.id, entry] as const)));
  const withoutPhotos = live.filter((entry) => !entry.attachments.length);
  const groups = new Map<string, Submission[]>();
  for (const entry of live.filter((s) => s.attachments.length)) {
    const batch = groups.get(entry.tag ?? '') ?? [];
    batch.push(entry);
    groups.set(entry.tag ?? '', batch);
  }
  // Newest group first, the untagged one last.
  const ordered = [...groups.entries()].sort(([a, x], [b, y]) =>
    !a ? 1 : !b ? -1 : y[0]!.created_at.localeCompare(x[0]!.created_at),
  );
  return (
    <div className="min-w-0 space-y-8">
      {ordered.map(([tag, batches]) => {
        const photos = photosFromSubmissions(batches);
        return (
          <section key={tag || 'ohne'} aria-label={tag || 'Ohne Stichwort'} className="min-w-0 space-y-3">
            <h3 className="break-words text-sm font-bold">
              {tag || 'Ohne Stichwort'} <small className="font-normal text-muted">({photos.length})</small>
            </h3>
            <PhotoGallery
              photos={photos}
              busy={action.busy}
              allowCaptionEdit={(photo) => ownerByPhoto.get(photo.id)?.status === 'pending'}
              onSaveCaption={async (attachmentId, caption) => {
                const entry = ownerByPhoto.get(attachmentId)!;
                try {
                  await api(
                    `/submissions/${entry.id}/attachments/${attachmentId}`,
                    json('PATCH', { version: entry.version, caption }),
                  );
                } finally {
                  await queryClient.invalidateQueries();
                }
              }}
              canRemove={(photo) => ownerByPhoto.get(photo.id)!.status === 'pending'}
              removeWarning={(photo) =>
                ownerByPhoto.get(photo.id)!.attachments.length === 1
                  ? 'Es ist das letzte Foto dieser Einreichung, sie wird damit zurückgezogen.'
                  : undefined
              }
              onRemove={(photo) => {
                const entry = ownerByPhoto.get(photo.id)!;
                // A batch always keeps its last photo, so removing that one withdraws the whole batch.
                if (entry.attachments.length === 1)
                  return void action.run(
                    () =>
                      api(
                        `/submissions/${entry.id}/status`,
                        json('POST', { version: entry.version, status: 'withdrawn' }),
                      ),
                    'Foto entfernt.',
                  );
                void action.run(
                  () =>
                    api(`/submissions/${entry.id}/attachments/${photo.id}`, json('DELETE', { version: entry.version })),
                  'Foto entfernt.',
                );
              }}
            />
          </section>
        );
      })}
      {action.feedback}
      {withoutPhotos.length > 0 && (
        <ul className="overflow-hidden rounded-ui border-2 border-line bg-white" aria-label="Einträge ohne Foto">
          {withoutPhotos.map((entry) => (
            <li key={entry.id} className="border-b border-line last:border-b-0">
              <Link className="block px-4 py-3.5 hover:bg-pop/30" to={`/beitraege/${entry.id}`}>
                <strong className="block break-words text-[15px] font-semibold">{entry.title}</strong>
                <span className="mt-1 block text-sm text-muted">
                  {entry.status === 'pending' ? 'Noch ohne Foto. Foto ergänzen' : 'Älterer Eintrag ohne Foto'}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export const sammelnHeading = (category: Category) =>
  category.kind === 'memory' || category.kind === 'idea' ? kindLabel[category.kind] : category.name;
