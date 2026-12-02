/* The Steckbrief (design-drafts/steckbrief.html, beitraege.js steckbriefHTML/renderSteckbrief): photos Heute and
   Damals, then the three parts of the standard template. Schüler fill in theirs (one per person, changeable
   until the Sammlung ends); the Redaktion reads it in the same layout. */
import { useRef, useState } from 'react';
import { api, json, type Submission } from '../../api';
import { useSession } from '../session';
import { useOverlays } from '../chrome/overlays';
import { PageFrame } from '../chrome/PageFrame';
import { SectionTitle } from '../chrome/SectionTitle';
import { deadline, isOpen, useCategories, useSubmissions, uuid } from '../data';
import { DOODLES, Doodle } from '../lib/ink';
import { S } from '../lib/icons';
import {
  Photo,
  SLOTS,
  TEMPLATE,
  filled,
  parseAnswers,
  serializeAnswers,
  stamp,
  totalFields,
  useRefreshSubs,
  type Answers,
  type SbField,
} from './model';

const Camera = () => (
  <S size={26} strokeWidth={1.7}>
    <path d="M4.5 8.5A2 2 0 0 1 6.5 6.5h1.8l1.4-2h4.6l1.4 2h1.8a2 2 0 0 1 2 2v8.5a2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2z" />
    <circle cx="12" cy="12.5" r="3.4" />
  </S>
);

const slotPhotos = (s?: Submission) => Object.fromEntries((s?.attachments ?? []).map((a) => [a.caption, a]));

// Read only (the Redaktion's reader): only what is filled in
export function SteckbriefView({ s }: { s: Submission }) {
  const a = parseAnswers(s.body);
  const pics = slotPhotos(s);
  return (
    <>
      <div className="sb-photos">
        {SLOTS.map((sl) => {
          const p = pics[sl.k];
          return (
            <div key={sl.k} className={`sb-slot${p ? ' has' : ''}`}>
              {p ? (
                <Photo src={p.preview_url} id={p.id} ratio={0.8} />
              ) : (
                <span className="sb-empty">
                  <Camera />
                </span>
              )}
              <span className="sb-slot-l">{sl.label}</span>
            </div>
          );
        })}
      </div>
      {TEMPLATE.map((sec) => {
        const rows = sec.fields.filter((x) => (a[x.k] || '').trim() || x.pick);
        if (!rows.some((x) => (a[x.k] || '').trim())) return null;
        return (
          <div key={sec.title}>
            <h4 className="sub-head">{sec.title}</h4>
            <div className="grp sb-group">
              {rows.map((x) =>
                x.pick ? (
                  <div key={x.k} className="row sb-row">
                    <span className="sb-k">{x.label}</span>
                    <span className="pick" role="radiogroup" aria-label={x.label}>
                      {x.pick.map((o) => (
                        <button
                          key={o}
                          type="button"
                          className="pick-w"
                          role="radio"
                          aria-checked={a[x.k] === o}
                          disabled
                        >
                          {o}
                        </button>
                      ))}
                    </span>
                  </div>
                ) : (
                  <div key={x.k} className="row sb-row">
                    <span className="sb-k">{x.label}</span>
                    <span className="sb-v">{a[x.k]}</span>
                  </div>
                ),
              )}
            </div>
          </div>
        );
      })}
    </>
  );
}

type Chosen = { file: File; url: string } | null; // null: remove the stored one

function Field({ x, v, onChange }: { x: SbField; v: string; onChange: (v: string) => void }) {
  if (x.pick)
    return (
      <div className="row sb-row">
        <span className="sb-k">{x.label}</span>
        <span className="pick" role="radiogroup" aria-label={x.label}>
          {x.pick.map((o) => (
            <button
              key={o}
              type="button"
              className="pick-w"
              role="radio"
              aria-checked={v === o}
              onClick={() => onChange(v === o ? '' : o)}
            >
              {o}
            </button>
          ))}
        </span>
      </div>
    );
  const grow = (t: HTMLTextAreaElement | null) => {
    if (!t) return;
    t.style.height = 'auto';
    t.style.height = `${t.scrollHeight}px`;
  };
  return (
    <label className="row sb-row">
      <span className="sb-k">{x.label}</span>
      {x.long ? (
        <textarea
          className="f-in sb-in"
          rows={1}
          placeholder={x.ph ?? ''}
          maxLength={x.max ?? 2000}
          value={v}
          ref={grow}
          onChange={(e) => (onChange(e.target.value), grow(e.target))}
        />
      ) : (
        <input
          className="f-in sb-in"
          type="text"
          placeholder={x.ph ?? ''}
          maxLength={x.max ?? 2000}
          value={v}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </label>
  );
}

function Slot({
  k,
  label,
  stored,
  chosen,
  onPick,
}: {
  k: string;
  label: string;
  stored?: { preview_url: string; id: string };
  chosen: Chosen | undefined;
  onPick: (f: File) => void;
}) {
  const [over, setOver] = useState(false);
  const depth = useRef(0);
  const src = chosen ? chosen.url : chosen === null ? undefined : stored?.preview_url;
  const input = (
    <input
      type="file"
      accept="image/jpeg,image/png,image/webp"
      hidden
      onChange={(e) => {
        const f = e.target.files?.[0];
        if (f) onPick(f);
        e.target.value = '';
      }}
    />
  );
  const drag = {
    onDragEnter: (e: React.DragEvent) => {
      e.preventDefault();
      depth.current++;
      setOver(true);
    },
    onDragLeave: () => {
      if (--depth.current <= 0) {
        depth.current = 0;
        setOver(false);
      }
    },
    onDragOver: (e: React.DragEvent) => e.preventDefault(),
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      depth.current = 0;
      setOver(false);
      const f = e.dataTransfer.files[0];
      if (f && /^image\//.test(f.type)) onPick(f);
    },
  };
  if (!src)
    return (
      <label className={`sb-slot drop${over ? ' over' : ''}`} {...drag}>
        <span className="drop-art">
          <Doodle spec={DOODLES.upload()} />
        </span>
        <span className="drop-t">{label}</span>
        <span className="drop-s">
          <span className="on-fine">Foto hierher ziehen</span>
          <span className="on-touch">Foto auswählen</span>
        </span>
        {input}
      </label>
    );
  return (
    <label className={`sb-slot has${over ? ' over' : ''}`} {...drag}>
      <Photo src={src} id={stored?.id ?? k} ratio={0.8} />
      <span className="sb-slot-l">{label}</span>
      {input}
    </label>
  );
}

// Schüler: fill in your Steckbrief
export function SteckbriefPage() {
  const { user } = useSession();
  const cats = useCategories();
  const subs = useSubmissions();
  const c = cats.data?.find((x) => x.kind === 'steckbrief' && x.status !== 'draft');
  const own = subs.data?.find((s) => s.category_id === c?.id && s.author_id === user.id && s.status !== 'withdrawn');
  if (cats.isPending || subs.isPending)
    return (
      <PageFrame title="Steckbrief" mode="schueler" back="/">
        {null}
      </PageFrame>
    );
  if (!c)
    return (
      <PageFrame title="Steckbrief" mode="schueler" back="/">
        <p className="sec-foot">Gerade gibt es keinen Steckbrief.</p>
      </PageFrame>
    );
  return <SteckbriefForm key={own?.id ?? 'new'} cid={c.id} own={own} />;
}

function SteckbriefForm({ cid, own }: { cid: string; own?: Submission }) {
  const ov = useOverlays();
  const refresh = useRefreshSubs();
  const cats = useCategories();
  const c = cats.data!.find((x) => x.id === cid)!;
  const [saved, setSaved] = useState(own);
  const [a, setA] = useState<Answers>(() => parseAnswers(own?.body));
  const [chosen, setChosen] = useState<Record<string, Chosen>>({});
  const [busy, setBusy] = useState(false);
  const key = useRef(uuid());
  const pics = slotPhotos(saved);
  const open = isOpen(c);
  const sub = `${deadline(c)} · ${filled(a)} von ${totalFields} ausgefüllt${saved ? ` · abgegeben ${stamp(saved.created_at)}` : ''}`;
  const save = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const body = serializeAnswers(a);
      const text = { title: 'Steckbrief', body, context: '' };
      let rec: Submission = saved
        ? serializeAnswers(parseAnswers(saved.body)) === body
          ? saved
          : await api<Submission>(
              `/submissions/${saved.id}`,
              json('PATCH', { version: saved.version, category_id: cid, ...text }),
            )
        : await api<Submission>(
            '/submissions',
            json('POST', { idempotency_key: key.current, category_id: cid, ...text }),
          );
      // Every write bumps the version, so photo changes chain on the latest record one by one
      for (const [slot, ch] of Object.entries(chosen)) {
        if (ch) {
          const form = new FormData();
          form.set('file', ch.file);
          form.set('version', String(rec.version));
          form.set('caption', slot);
          rec = await api<Submission>(`/submissions/${rec.id}/attachments`, { method: 'POST', body: form });
          URL.revokeObjectURL(ch.url);
        } else {
          const old = rec.attachments.find((x) => x.caption === slot);
          if (old)
            rec = await api<Submission>(
              `/submissions/${rec.id}/attachments/${old.id}`,
              json('DELETE', { version: rec.version }),
            );
        }
      }
      setSaved(rec);
      setChosen({});
      refresh();
      ov.toast('Steckbrief gesichert');
    } catch (e) {
      ov.toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <PageFrame title="Steckbrief" sub={sub} mode="schueler" back="/">
      <div className="sb-photos">
        {SLOTS.map((sl) => (
          <Slot
            key={sl.k}
            k={sl.k}
            label={sl.label}
            stored={pics[sl.k]}
            chosen={chosen[sl.k]}
            onPick={(file) => {
              if (file.size > 20 * 1024 * 1024) {
                ov.toast('Höchstens 20 MB pro Foto.');
                return;
              }
              setChosen((p) => ({ ...p, [sl.k]: { file, url: URL.createObjectURL(file) } }));
            }}
          />
        ))}
      </div>
      {TEMPLATE.map((sec) => (
        <section className="sec" key={sec.title}>
          <div className="sec-head">
            <SectionTitle>{sec.title}</SectionTitle>
          </div>
          <div className="ig sb-group">
            {sec.fields.map((x) => (
              <Field key={x.k} x={x} v={a[x.k] ?? ''} onChange={(v) => setA((p) => ({ ...p, [x.k]: v }))} />
            ))}
          </div>
        </section>
      ))}
      <section className="sec">
        <button type="button" className={`card-cta${open && !busy ? '' : ' off'}`} disabled={!open} onClick={save}>
          {saved ? 'Änderungen sichern' : 'Steckbrief abgeben'}
        </button>
        <p className="sec-foot">
          {open
            ? 'Alles ist freiwillig. Bis die Sammlung endet, kannst du deinen Steckbrief ändern.'
            : 'Die Sammlung ist beendet.'}
        </p>
      </section>
    </PageFrame>
  );
}
