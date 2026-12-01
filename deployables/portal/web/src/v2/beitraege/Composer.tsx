/* The form for a contribution (design-drafts/beitraege.js openComposer): a new one on its card, or yours while
   it is Eingereicht on its page. Quotes: the quote and who said it. Memories and ideas: one text field whose
   placeholder is the Sammlung's prompt. Photos: a drop field, the chosen photos in a strip, a Stichwort (one
   of the Sammlung's or your own). The page or card shows the button: onState says when it may be pressed,
   ctl.current.submit() sends. */
import { useEffect, useImperativeHandle, useRef, useState } from 'react';
import { api, json, type Attachment, type Category, type Submission } from '../../api';
import { shake, useOverlays } from '../chrome/overlays';
import { KIND_INFO, uuid, type ContribKind } from '../data';
import { DOODLES, Doodle } from '../lib/ink';
import { Photo } from './model';

export type ComposerCtl = { submit: () => Promise<Submission | null>; addFiles: (f: File[]) => void };
type Picked = { file: File; url: string; key: string };

const MAX = 10;
const TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const XS = () => (
  <svg
    width="13"
    height="13"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.6"
    strokeLinecap="round"
    aria-hidden="true"
  >
    <path d="M7 7l10 10M17 7 7 17" />
  </svg>
);

export function Pick({
  label,
  items,
  value,
  onPick,
}: {
  label: string;
  items: { id: string; text: string }[];
  value: string;
  onPick: (id: string) => void;
}) {
  return (
    <div className="pick" role="radiogroup" aria-label={label}>
      {items.map((x) => (
        <button
          key={x.id}
          type="button"
          className="pick-w"
          role="radio"
          aria-checked={x.id === value}
          onClick={() => onPick(x.id)}
        >
          {x.text}
        </button>
      ))}
    </div>
  );
}

export function Composer({
  c,
  s,
  carry = '',
  onState,
  onText,
  ctl,
}: {
  c: Category;
  s?: Submission;
  carry?: string;
  onState: (ok: boolean) => void;
  onText?: (t: string) => void;
  ctl: React.RefObject<ComposerCtl | null>;
}) {
  const ov = useOverlays();
  const k = c.kind as ContribKind;
  const host = useRef<HTMLDivElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const key = useRef(uuid());
  const [title, setTitle] = useState(s?.title ?? '');
  const [body, setBody] = useState(s ? s.body : carry);
  const [tag, setTag] = useState(s?.tag ?? '');
  const [ownTag, setOwnTag] = useState(!!s?.tag && !c.photo_tags.includes(s.tag));
  const [kept, setKept] = useState<Attachment[]>(s?.attachments ?? []);
  const [picked, setPicked] = useState<Picked[]>([]);
  const [busy, setBusy] = useState(false);
  const count = kept.length + picked.length;

  const valid =
    k === 'photo' ? count > 0 && !!tag.trim() : k === 'quote' ? !!body.trim() && !!title.trim() : !!body.trim();
  const changed = s
    ? title.trim() !== s.title ||
      body.trim() !== s.body ||
      (k === 'photo' && (tag.trim() !== s.tag || picked.length > 0 || kept.length !== s.attachments.length))
    : true;
  const ok = valid && changed && !busy;

  const addFiles = (list: File[]) => {
    const good = list.filter((f) => TYPES.includes(f.type) && f.size <= 20 * 1024 * 1024);
    if (good.length < list.length) ov.toast('Nur JPEG, PNG oder WebP bis 20 MB.');
    const room = MAX - count;
    if (good.length > room) ov.toast(`Höchstens ${MAX} Fotos auf einmal.`);
    const add = good.slice(0, Math.max(0, room)).map((file) => ({ file, url: URL.createObjectURL(file), key: uuid() }));
    if (!add.length) return;
    setPicked((p) => [...p, ...add]);
    requestAnimationFrame(() => strip.current && (strip.current.scrollLeft = strip.current.scrollWidth)); // the newest in view
  };

  const submit = async (): Promise<Submission | null> => {
    if (!valid) {
      shake(host.current);
      return null;
    }
    if (!changed || busy) return null;
    setBusy(true);
    try {
      let cur: Submission;
      const text = {
        title: k === 'quote' ? title.trim() : (s?.title ?? ''),
        body: k === 'photo' ? '' : body.trim(),
        context: s?.context ?? '',
      };
      let rest = [...picked];
      if (s) {
        cur = s;
        const fieldsChanged = text.title !== s.title || text.body !== s.body || (k === 'photo' && tag.trim() !== s.tag);
        if (fieldsChanged)
          cur = await api<Submission>(
            `/submissions/${s.id}`,
            json('PATCH', { version: cur.version, category_id: c.id, ...text, tag: k === 'photo' ? tag.trim() : '' }),
          );
        // new photos first, so the batch is never left without one
        for (const p of rest) cur = await addPhoto(cur, p.file);
        rest = [];
        for (const a of s.attachments.filter((x) => !kept.some((y) => y.id === x.id)))
          cur = await api<Submission>(
            `/submissions/${cur.id}/attachments/${a.id}`,
            json('DELETE', { version: cur.version }),
          );
      } else if (k === 'photo') {
        const [first, ...more] = rest;
        const form = new FormData();
        form.set('category_id', c.id);
        form.set('idempotency_key', key.current);
        form.set('tag', tag.trim());
        form.set('file', first.file);
        cur = await api<Submission>('/submissions', { method: 'POST', body: form });
        for (const p of more) cur = await addPhoto(cur, p.file);
      } else {
        cur = await api<Submission>(
          '/submissions',
          json('POST', { idempotency_key: key.current, category_id: c.id, ...text }),
        );
      }
      picked.forEach((p) => URL.revokeObjectURL(p.url));
      if (!s) {
        key.current = uuid();
        setTitle('');
        setBody('');
        setPicked([]);
        setTag('');
        setOwnTag(false);
      } else {
        setPicked([]);
        setKept(cur.attachments);
      }
      ov.toast(s ? 'Änderung gesichert' : k === 'photo' ? 'Hochgeladen. Danke!' : 'Eingereicht. Danke!');
      return cur;
    } catch (e) {
      ov.toast((e as Error).message);
      return null;
    } finally {
      setBusy(false);
    }
  };
  useImperativeHandle(ctl, () => ({ submit, addFiles }));
  useEffect(() => onState(ok), [ok, onState]);

  const fileInput = (
    <input
      type="file"
      accept={TYPES.join(',')}
      multiple
      hidden
      onChange={(e) => {
        addFiles([...(e.target.files ?? [])]);
        e.target.value = '';
      }}
    />
  );
  return (
    <div className="compose-fields bc" ref={host}>
      {k === 'quote' ? (
        <div className="grp">
          <div className="row f-field quote-field">
            <textarea
              className="f-in f-fixed f-quote"
              placeholder="Zitat"
              aria-label="Zitat"
              value={body}
              onChange={(e) => (setBody(e.target.value), onText?.(e.target.value))}
            />
          </div>
          <div className="row f-field">
            <input
              className="f-in"
              type="text"
              placeholder="Name oder Quelle"
              aria-label="Name oder Quelle"
              maxLength={200}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>
        </div>
      ) : k === 'photo' ? (
        <>
          <label className={`drop${count ? '' : ' solo'}`}>
            <span className="drop-art">
              <Doodle spec={DOODLES.upload()} />
            </span>
            <span className="drop-t">
              <span className="on-fine">Fotos hierher ziehen</span>
              <span className="on-touch">Fotos auswählen</span>
            </span>
            <span className="drop-s">
              {count ? (
                `${count} von ${MAX} ausgewählt`
              ) : (
                <>
                  <span className="on-fine">oder klicken · </span>bis zu zehn, je 20 MB
                </>
              )}
            </span>
            {fileInput}
          </label>
          {count > 0 && (
            <div className="ph-strip" ref={strip}>
              {kept.map((a) => (
                <div className="ph-strip-item" key={a.id}>
                  <Photo src={a.preview_url} id={a.id} />
                  {kept.length + picked.length > 1 && (
                    <button
                      type="button"
                      className="ph-rm hit"
                      aria-label="Foto entfernen"
                      onClick={() => setKept(kept.filter((x) => x.id !== a.id))}
                    >
                      <XS />
                    </button>
                  )}
                </div>
              ))}
              {picked.map((p) => (
                <div className="ph-strip-item" key={p.key}>
                  <Photo src={p.url} id={p.key} />
                  <button
                    type="button"
                    className="ph-rm hit"
                    aria-label="Foto entfernen"
                    onClick={() => {
                      URL.revokeObjectURL(p.url);
                      setPicked(picked.filter((x) => x.key !== p.key));
                    }}
                  >
                    <XS />
                  </button>
                </div>
              ))}
            </div>
          )}
          <div className="tag-pick">
            <p className="pick-label">Wozu gehören die Fotos?</p>
            {c.photo_tags.length > 0 && (
              <Pick
                label="Wozu gehören die Fotos?"
                items={c.photo_tags.map((t) => ({ id: t, text: t }))}
                value={ownTag ? '' : tag}
                onPick={(t) => {
                  setOwnTag(false);
                  setTag(t);
                }}
              />
            )}
            <div className="grp">
              <div className="row f-field">
                <input
                  className="f-in"
                  type="text"
                  placeholder={
                    c.photo_tags.length ? 'Oder ein eigenes Stichwort' : 'Stichwort, zum Beispiel Mottowoche'
                  }
                  aria-label="Eigenes Stichwort"
                  maxLength={60}
                  value={ownTag ? tag : ''}
                  onChange={(e) => {
                    // typing your own word picks it (and unpicks a preset); emptying it picks nothing
                    setOwnTag(!!e.target.value.trim());
                    setTag(e.target.value);
                  }}
                />
              </div>
            </div>
          </div>
          <p className="f-note">
            Nur Fotos, die du verwenden darfst und mit denen die Abgebildeten einverstanden sind.
          </p>
        </>
      ) : (
        <div className="grp">
          <div className="row f-field">
            <textarea
              className="f-in f-fixed f-tall"
              placeholder={c.prompt || c.description || 'Dein Text …'}
              aria-label={c.short_name || KIND_INFO[k].one}
              value={body}
              onChange={(e) => (setBody(e.target.value), onText?.(e.target.value))}
            />
          </div>
        </div>
      )}
    </div>
  );
}

async function addPhoto(cur: Submission, file: File) {
  const form = new FormData();
  form.set('file', file);
  form.set('version', String(cur.version));
  return api<Submission>(`/submissions/${cur.id}/attachments`, { method: 'POST', body: form });
}
