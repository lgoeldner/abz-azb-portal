import { ChevronLeft, ChevronRight, Download, Ellipsis, ExternalLink, Pencil, Trash2, X } from 'lucide-react';
import { type CSSProperties, useMemo, useRef, useState } from 'react';

import type { Attachment, Submission } from './api';
import './PhotoGallery.css';

function ConfirmRemove({
  warning,
  busy,
  onCancel,
  onConfirm,
}: {
  warning?: string;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div role="group" aria-label="Entfernen bestätigen" className="confirm-pill">
      <p>Foto wirklich entfernen? {warning}</p>
      <div className="confirm-pill__buttons">
        <button type="button" disabled={busy} onClick={onCancel}>
          Abbrechen
        </button>
        <button
          type="button"
          className="confirm-pill__danger"
          aria-label="Entfernen"
          title="Entfernen"
          disabled={busy}
          onClick={onConfirm}
        >
          <Trash2 aria-hidden size={22} />
        </button>
      </div>
    </div>
  );
}

export type GalleryPhoto = Attachment & {
  href?: string;
  author_name?: string;
};

export const captionPlaceholder = 'Wer ist drauf? Welcher Anlass, wo, wann? z. B. „Lena und Tim beim Sommerfest 2026“';
export const captionHint = 'Namen, Anlass, Ort oder Datum helfen der Redaktion, das Foto einzuordnen.';

/** Local preview of a picked file before it is uploaded. */
export function LocalThumb({ file }: { file: File }) {
  const url = useMemo(() => URL.createObjectURL(file), [file]);
  // ponytail: revoke once decoded; the img keeps its pixels. A never-loaded file leaks one blob URL until reload.
  return (
    <img className="photo-thumb" src={url} alt={`Vorschau von ${file.name}`} onLoad={() => URL.revokeObjectURL(url)} />
  );
}

export function photosFromSubmissions(
  submissions: Submission[],
  hrefFor?: (submission: Submission) => string,
): GalleryPhoto[] {
  return submissions.flatMap((submission) =>
    (submission.attachments ?? []).map((attachment) => ({
      ...attachment,
      href: hrefFor?.(submission),
      author_name: submission.author_name,
    })),
  );
}

function Preview({
  photo,
  detail = false,
  onRatio,
}: {
  photo: GalleryPhoto;
  detail?: boolean;
  onRatio?: (ratio: number) => void;
}) {
  const [failed, setFailed] = useState(false);
  return (
    <img
      className={detail ? 'photo-lightbox__image' : 'photo-gallery__image'}
      src={failed || !photo.preview_url ? photo.url : photo.preview_url}
      alt={photo.caption || 'Foto'}
      loading={detail ? 'eager' : 'lazy'}
      onLoad={({ currentTarget: image }) => {
        if (image.naturalHeight) onRatio?.(image.naturalWidth / image.naturalHeight);
      }}
      onError={() => setFailed(true)}
    />
  );
}

type GalleryProps = {
  photos: GalleryPhoto[];
  allowCaptionEdit?: boolean | ((photo: GalleryPhoto) => boolean);
  canRemove?: (photo: GalleryPhoto) => boolean;
  busy?: boolean;
  onSaveCaption?: (attachmentId: string, caption: string) => Promise<unknown>;
  onRemove?: (photo: GalleryPhoto) => void;
  /** Extra sentence shown in the remove confirmation, e.g. when removal withdraws the whole batch. */
  removeWarning?: (photo: GalleryPhoto) => string | undefined;
};

function PhotoActions({
  photo,
  allowCaptionEdit,
  canRemove,
  busy = false,
  onSaveCaption,
  onRemove,
  removeWarning,
}: Omit<GalleryProps, 'photos'> & { photo: GalleryPhoto }) {
  const [mode, setMode] = useState<'actions' | 'edit' | 'remove' | null>(null);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const trigger = useRef<HTMLButtonElement>(null);
  const editable = typeof allowCaptionEdit === 'function' ? allowCaptionEdit(photo) : allowCaptionEdit;
  const removable = canRemove?.(photo) && onRemove;
  if (!(editable && onSaveCaption) && !removable) return null;

  async function save() {
    if (!onSaveCaption) return;
    setSaving(true);
    setError('');
    try {
      await onSaveCaption(photo.id, draft);
      setMode(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Der Bildtext konnte nicht gespeichert werden.');
    } finally {
      setSaving(false);
    }
  }

  const editLabel = photo.caption ? 'Bildtext bearbeiten' : 'Bildtext ergänzen';
  return (
    <div
      className="photo-actions"
      onBlur={(event) => {
        if (mode === 'actions' && !event.currentTarget.contains(event.relatedTarget)) setMode(null);
      }}
      onKeyDown={(event) => {
        if (mode === 'actions' && event.key === 'Escape') {
          event.preventDefault();
          setMode(null);
          trigger.current?.focus();
        }
      }}
    >
      <button
        type="button"
        ref={trigger}
        aria-label="Fotoaktionen"
        title="Fotoaktionen"
        aria-expanded={mode === 'actions'}
        disabled={busy || saving}
        onClick={(event) => {
          event.currentTarget.focus();
          setMode(mode === 'actions' ? null : 'actions');
        }}
      >
        <Ellipsis aria-hidden size={21} />
      </button>
      {mode === 'actions' && (
        <div
          className="photo-actions__options"
          role="group"
          aria-label="Foto bearbeiten oder entfernen"
          onMouseDown={(event) => event.preventDefault()}
        >
          {editable && onSaveCaption && (
            <button
              type="button"
              aria-label={editLabel}
              title={editLabel}
              onClick={() => {
                setDraft(photo.caption);
                setError('');
                setMode('edit');
              }}
            >
              <Pencil aria-hidden size={19} />
            </button>
          )}
          {removable && (
            <button
              type="button"
              aria-label="Foto entfernen"
              title="Foto entfernen"
              className="photo-actions__delete"
              onClick={() => {
                setError('');
                setMode('remove');
              }}
            >
              <Trash2 aria-hidden size={19} />
            </button>
          )}
        </div>
      )}
      {(mode === 'edit' || mode === 'remove') && (
        <dialog
          className="photo-prompt"
          aria-label={mode === 'edit' ? editLabel : 'Foto entfernen'}
          ref={(dialog) => {
            if (dialog && !dialog.open) dialog.showModal();
          }}
          onCancel={(event) => {
            if (saving) event.preventDefault();
          }}
          onClose={() => setMode(null)}
          onKeyDown={(event) => event.stopPropagation()}
        >
          {mode === 'edit' ? (
            <form
              className="photo-gallery__caption-form"
              onSubmit={(event) => {
                event.preventDefault();
                void save();
              }}
            >
              <label htmlFor={`caption-${photo.id}`}>Bildtext</label>
              <textarea
                id={`caption-${photo.id}`}
                value={draft}
                maxLength={2000}
                rows={3}
                placeholder={captionPlaceholder}
                aria-describedby={`caption-hint-${photo.id}`}
                autoFocus
                disabled={busy || saving}
                onChange={(event) => setDraft(event.target.value)}
              />
              <small id={`caption-hint-${photo.id}`} className="photo-gallery__hint">
                {captionHint}
              </small>
              <div className="photo-gallery__caption-actions">
                <button type="button" disabled={busy || saving} onClick={() => setMode(null)}>
                  Abbrechen
                </button>
                <button type="submit" disabled={busy || saving}>
                  {saving ? 'Speichert …' : 'Bildtext speichern'}
                </button>
              </div>
            </form>
          ) : (
            removable && (
              <ConfirmRemove
                warning={removeWarning?.(photo)}
                busy={busy}
                onCancel={() => setMode(null)}
                onConfirm={() => {
                  setMode(null);
                  removable(photo);
                }}
              />
            )
          )}
          {error && (
            <p role="alert" className="photo-gallery__error">
              {error}
            </p>
          )}
        </dialog>
      )}
    </div>
  );
}

function PhotoTile({
  photo,
  actions,
  open,
}: {
  photo: GalleryPhoto;
  actions: Omit<GalleryProps, 'photos'>;
  open: () => void;
}) {
  const [ratio, setRatio] = useState(1);
  return (
    <figure className="photo-gallery__item" style={{ '--ratio': ratio } as CSSProperties}>
      <button
        type="button"
        className="photo-gallery__image-link"
        aria-label={`${photo.caption || 'Foto'} vergrößern`}
        onClick={open}
      >
        <Preview photo={photo} onRatio={setRatio} />
      </button>
      <PhotoActions photo={photo} {...actions} />
      {photo.href && (
        <figcaption className="photo-gallery__caption">
          {photo.caption && <p>{photo.caption}</p>}
          {photo.author_name && <p className="photo-gallery__source">{photo.author_name}</p>}
          <a href={photo.href}>Beitrag öffnen</a>
        </figcaption>
      )}
    </figure>
  );
}

export function PhotoGallery({ photos, ...actions }: GalleryProps) {
  const [viewingId, setViewingId] = useState<string | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const strip = useRef<HTMLDivElement>(null);
  const index = photos.findIndex((photo) => photo.id === viewingId);
  const viewing = photos[index];
  function adjacent(delta: number) {
    return photos[(index + delta + photos.length) % photos.length];
  }

  function move(delta: number, drag = 0) {
    const track = strip.current;
    if (!track || photos.length < 2) return;
    start.current = null;
    track.style.transform = '';
    // Recenter on the new photo, then animate from the position at release.
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      track.animate?.(
        [{ transform: `translateX(${delta * track.clientWidth + drag}px)` }, { transform: 'translateX(0)' }],
        { duration: 240, easing: 'cubic-bezier(.22,.7,.25,1)' },
      );
    }
    setViewingId(adjacent(delta).id);
  }

  if (!photos.length) return null;
  return (
    <section className="photo-gallery" aria-label="Fotogalerie">
      {photos.map((photo) => (
        <PhotoTile key={photo.id} photo={photo} actions={actions} open={() => setViewingId(photo.id)} />
      ))}
      {viewing && (
        <dialog
          className="photo-lightbox"
          aria-label={viewing.caption || 'Foto'}
          ref={(dialog) => {
            if (dialog && !dialog.open) dialog.showModal();
          }}
          onClose={(event) => {
            if (event.target === event.currentTarget) setViewingId(null);
          }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowLeft') move(-1);
            if (event.key === 'ArrowRight') move(1);
          }}
          onClick={(event) => {
            if (event.target === event.currentTarget) event.currentTarget.close();
          }}
        >
          <div className="photo-lightbox__bar">
            <button
              type="button"
              aria-label="Schließen"
              onClick={(event) => event.currentTarget.closest('dialog')?.close()}
            >
              <X aria-hidden />
            </button>
            <span aria-live="polite">
              {index + 1} / {photos.length}
            </span>
            {viewing.href && (
              <a href={viewing.href} aria-label="Beitrag öffnen">
                <ExternalLink aria-hidden size={20} />
              </a>
            )}
            <a
              href={viewing.url}
              download={viewing.filename}
              aria-label="Original herunterladen"
              title="Original herunterladen"
            >
              <Download aria-hidden size={20} />
            </a>
            <PhotoActions
              key={viewing.id}
              photo={viewing}
              {...actions}
              onRemove={
                actions.onRemove &&
                ((photo) => {
                  setViewingId(null);
                  actions.onRemove?.(photo);
                })
              }
            />
          </div>
          <div className="photo-lightbox__stage">
            <div
              className="photo-lightbox__strip"
              ref={strip}
              onTouchStart={({ touches }) => {
                if (photos.length < 2) return;
                if (touches.length !== 1) {
                  move(0);
                  return;
                }
                start.current = { x: touches[0].clientX, y: touches[0].clientY };
              }}
              onTouchMove={({ touches, currentTarget }) => {
                if (!start.current) return;
                const dx = touches[0].clientX - start.current.x;
                const dy = touches[0].clientY - start.current.y;
                if (Math.abs(dx) > Math.abs(dy)) currentTarget.style.transform = `translateX(${dx}px)`;
              }}
              onTouchCancel={() => move(0)}
              onTouchEnd={({ changedTouches }) => {
                if (!start.current) return;
                const dx = changedTouches[0].clientX - start.current.x;
                const dy = changedTouches[0].clientY - start.current.y;
                if (Math.abs(dx) <= Math.abs(dy)) move(0);
                else move(Math.abs(dx) > 50 ? (dx < 0 ? 1 : -1) : 0, dx);
              }}
            >
              {(photos.length > 1 ? [-1, 0, 1] : [0]).map((offset) => (
                <div
                  key={photos.length === 2 && offset === -1 ? 'duplicate-' + adjacent(offset).id : adjacent(offset).id}
                  className="photo-lightbox__slide"
                  aria-hidden={offset !== 0}
                  style={{ transform: `translateX(${offset * 100}%)` }}
                >
                  <Preview photo={adjacent(offset)} detail />
                </div>
              ))}
            </div>
            {photos.length > 1 && (
              <>
                <button type="button" aria-label="Vorheriges Foto" onClick={() => move(-1)}>
                  <ChevronLeft aria-hidden />
                </button>
                <button type="button" aria-label="Nächstes Foto" onClick={() => move(1)}>
                  <ChevronRight aria-hidden />
                </button>
              </>
            )}
          </div>
          {viewing.caption && <p className="photo-lightbox__caption">{viewing.caption}</p>}
        </dialog>
      )}
    </section>
  );
}
