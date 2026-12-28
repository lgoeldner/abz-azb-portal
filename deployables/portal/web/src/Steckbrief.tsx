import { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Baby, UserRound, type LucideIcon } from 'lucide-react';
import { toast } from 'sonner';
import { api, ApiError, json, type Category, type Submission, type Suggestion } from './api';
import { btn, useAction } from './ui';
import './Steckbrief.css';

// A Steckbrief is one ordinary submission: body = JSON object of answers, photos = attachments whose
// caption is the slot name. The server only checks that shape; the questions live here.
//
// ponytail: templates are hardcoded JSX (at most three will ever exist). To add one: write another
// Template below from the Line/Lines/Pick/Photo building blocks (or any JSX), register it in templates,
// and add its id and photo slots on the Go side (steckbriefSlots, the template enums in types.go and
// contract.go, then node scripts/check-contract.mjs --write).

type Answers = Record<string, string>;
type Paper = {
  answers: Answers;
  set: (key: string, value: string) => void;
  photos: Record<string, string | undefined>;
  pick: (slot: string, file: File | null) => void;
  readOnly: boolean;
  busy: boolean;
};
const PaperContext = createContext<Paper>(null!);

/** A short answer in the profile. */
export function Line({
  k,
  label,
  placeholder,
  max = 80,
  wide = false,
  hint,
}: {
  k: string;
  label: string;
  placeholder?: string;
  max?: number;
  wide?: boolean;
  hint?: string;
}) {
  const paper = useContext(PaperContext);
  const hintId = useId();
  const className = 'sb-line' + (wide ? ' sb-wide' : '');
  if (paper.readOnly)
    return (
      <div className={className}>
        <span className="sb-label">{label}</span>
        <span className="sb-value">{paper.answers[k] || '—'}</span>
      </div>
    );
  return (
    <div className={className}>
      <label className="sb-label" htmlFor={hintId + '-input'}>
        {label}
      </label>
      <input
        id={hintId + '-input'}
        className="sb-input"
        value={paper.answers[k] ?? ''}
        maxLength={max}
        placeholder={placeholder}
        aria-describedby={hint ? hintId : undefined}
        disabled={paper.busy}
        onChange={(e) => paper.set(k, e.target.value)}
      />
      {hint && (
        <span className="sb-hint" id={hintId}>
          {hint}
        </span>
      )}
    </div>
  );
}

/** A longer answer in the profile. */
export function Lines({
  k,
  label,
  placeholder,
  rows = 2,
  max = 300,
}: {
  k: string;
  label: string;
  placeholder?: string;
  rows?: number;
  max?: number;
}) {
  const paper = useContext(PaperContext);
  if (paper.readOnly)
    return (
      <div className="sb-line sb-wide">
        <span className="sb-label">{label}</span>
        <span className="sb-value sb-multiline">{paper.answers[k] || '—'}</span>
      </div>
    );
  return (
    <label className="sb-line sb-wide">
      <span className="sb-label">{label}</span>
      <textarea
        className="sb-textarea"
        rows={rows}
        value={paper.answers[k] ?? ''}
        maxLength={max}
        placeholder={placeholder}
        disabled={paper.busy}
        onChange={(e) => paper.set(k, e.target.value)}
      />
    </label>
  );
}

/** Select one answer; selecting it again clears the choice. */
export function Pick({ k, label, options }: { k: string; label: string; options: string[] }) {
  const paper = useContext(PaperContext);
  const name = useId();
  const chosen = paper.answers[k];
  if (paper.readOnly)
    return (
      <div className="sb-pick sb-wide">
        <span className="sb-label">{label}</span>
        <span className="sb-value">{chosen || '—'}</span>
      </div>
    );
  return (
    <fieldset className="sb-pick sb-wide" disabled={paper.busy}>
      <legend className="sb-label">{label}</legend>
      <span className="sb-options">
        {options.map((option) => (
          <label className="sb-option" data-on={chosen === option || undefined} key={option}>
            <input
              className="sr-only"
              type="radio"
              name={name}
              checked={chosen === option}
              onChange={() => paper.set(k, option)}
              onClick={() => chosen === option && paper.set(k, '')}
            />
            {option}
          </label>
        ))}
      </span>
    </fieldset>
  );
}

/** A named photo print. Slots must match the template's slots on the server. */
export function Photo({
  slot,
  label,
  icon: Icon = UserRound,
}: {
  slot: string;
  label: string;
  tilt?: number;
  fix?: 'tape' | 'clip';
  icon?: LucideIcon;
}) {
  const paper = useContext(PaperContext);
  const id = useId();
  const url = paper.photos[slot];
  const picture = url ? (
    <img src={url} alt={label} />
  ) : (
    <span className="sb-photo-empty">
      <Icon aria-hidden="true" strokeWidth={1.5} />
      <span>{paper.readOnly ? 'Kein Foto' : 'Foto wählen'}</span>
    </span>
  );
  return (
    <figure className="sb-photo">
      {paper.readOnly ? (
        <span className="sb-photo-frame">{picture}</span>
      ) : (
        <label className="sb-photo-frame" htmlFor={id}>
          {picture}
          <input
            id={id}
            className="sr-only"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            aria-label={label + (url ? ' tauschen' : ' wählen')}
            disabled={paper.busy}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.currentTarget.value = '';
              if (file) paper.pick(slot, file);
            }}
          />
        </label>
      )}
      <figcaption>{label}</figcaption>
      {!paper.readOnly && url && (
        <div className="sb-photo-actions">
          <label htmlFor={id} className="sb-photo-change" aria-hidden="true">
            Tauschen
          </label>
          <button type="button" className={btn.text} disabled={paper.busy} onClick={() => paper.pick(slot, null)}>
            Entfernen
          </button>
        </div>
      )}
    </figure>
  );
}

const Stamp = () => (
  <svg className="sb-stamp" viewBox="0 0 80 80" aria-hidden="true">
    <circle cx="40" cy="40" r="36" />
    <circle cx="40" cy="40" r="31" />
    <path d="M22 30h36M22 51h36" />
    <text x="40" y="45" textAnchor="middle">
      ABI 27
    </text>
  </svg>
);

function ProfileSection({ title, index, children }: { title: string; index: number; children: ReactNode }) {
  return (
    <section className="sb-section">
      <header className="sb-section-head">
        <span className="sb-number" aria-hidden="true">
          {index + 1}
        </span>
        <h2>{title}</h2>
        {index === 0 && <Stamp />}
      </header>
      {children}
    </section>
  );
}

export const peerLabels = {
  spitzname: 'Spitzname',
  drei_worte: 'Drei Worte',
  erkennungszeichen: 'Erkennungszeichen',
  talent: 'Besonderes Talent',
  spruch: 'Typischer Spruch',
  pausenort: 'Lieblingsort in der Pause',
  gruppenarbeit: 'Rolle in der Gruppenarbeit',
  superlativ: 'Wofür bist du ungeschlagen?',
  erinnerung: 'Unsere schönste Erinnerung',
  dank: 'Danke für …',
  in_zehn_jahren: 'In zehn Jahren bist du …',
  vermissen: 'Das wirst du vermissen',
  wunsch: 'Mein Wunsch für dich',
} as const satisfies Record<Suggestion['question'], string>;

/** Questions for a profile written about another person. The caller owns the answers and saving. */
export function PeerQuestions({ answers, set, busy }: { answers: Answers; set: Paper['set']; busy: boolean }) {
  return (
    <div className="sb">
      <PaperContext.Provider value={{ answers, set, busy, readOnly: false, photos: {}, pick: () => undefined }}>
        <div className="sb-sections">
          <ProfileSection title="So kenne ich dich" index={0}>
            <div className="sb-grid">
              <Line k="spitzname" label={peerLabels.spitzname} />
              <Line k="drei_worte" label={peerLabels.drei_worte} />
              <Line k="erkennungszeichen" label={peerLabels.erkennungszeichen} />
              <Line k="talent" label={peerLabels.talent} />
            </div>
          </ProfileSection>
          <ProfileSection title="Unser Schulalltag" index={1}>
            <div className="sb-grid">
              <Line k="spruch" label={peerLabels.spruch} wide />
              <Line k="pausenort" label={peerLabels.pausenort} wide />
              <Pick
                k="gruppenarbeit"
                label={peerLabels.gruppenarbeit}
                options={['organisiert', 'sammelt Ideen', 'schreibt mit', 'präsentiert']}
              />
              <Line k="superlativ" label={peerLabels.superlativ} wide />
            </div>
          </ProfileSection>
          <ProfileSection title="Erinnerungen und Wünsche" index={2}>
            <div className="sb-grid">
              <Lines k="erinnerung" label={peerLabels.erinnerung} rows={3} max={1000} />
              <Lines k="dank" label={peerLabels.dank} max={500} />
              <Lines k="in_zehn_jahren" label={peerLabels.in_zehn_jahren} max={500} />
              <Lines k="vermissen" label={peerLabels.vermissen} max={500} />
              <Lines k="wunsch" label={peerLabels.wunsch} rows={3} max={1000} />
            </div>
          </ProfileSection>
        </div>
      </PaperContext.Provider>
    </div>
  );
}

type Template = { sections: { title: string; content: ReactNode }[] };

// Photo slots here must match steckbriefSlots["standard"] in categories.go.
const standard: Template = {
  sections: [
    {
      title: 'Das bin ich',
      content: (
        <div className="sb-intro">
          <div className="sb-photos">
            <Photo slot="foto" label="Heute" />
            <Photo slot="kinderfoto" label="Damals" icon={Baby} />
          </div>
          <div className="sb-grid">
            <Line k="name" label="Name" placeholder="Wie du in der Zeitung stehen willst" wide />
            <Line k="spitzname" label="Spitzname" placeholder="So nennt mich jeder" />
            <Line k="geburtstag" label="Geburtstag" placeholder="TT.MM." max={20} />
            <Line
              k="leistungskurs"
              label="Leistungskurs"
              placeholder="Optional"
              max={60}
              hint="Dein LK ist für den Jahrgang sichtbar und hilft beim Sortieren der Steckbriefe."
              wide
            />
            <Line k="fehltage" label="Fehltage (geschätzt)" placeholder="Ehrlich bleiben" max={40} />
            <Line k="verspaetungen" label="Davon verschlafen" placeholder="Ungefähr …" max={40} />
          </div>
        </div>
      ),
    },
    {
      title: 'Lieblingsdinge',
      content: (
        <div className="sb-grid">
          <Line k="lieblingsfach" label="Lieblingsfach" placeholder="Pause zählt nicht" />
          <Line k="hassfach" label="Hassfach" placeholder="Nie wieder" />
          <Line k="lieblingsessen" label="Lieblingsessen" placeholder="Am liebsten jeden Tag" />
          <Line k="pausensnack" label="Pausensnack" placeholder="Bäcker oder Brotdose?" />
          <Line k="lieblingsort" label="Lieblingsort in der Schule" placeholder="Wo man mich findet" wide />
          <Line k="song" label="Soundtrack meiner Schulzeit" placeholder="Song und Interpret" wide />
          <Pick k="typ_morgen" label="Morgens bin ich" options={['hellwach', 'körperlich anwesend', 'noch im Bett']} />
          <Pick k="typ_reihe" label="Mein Platz" options={['erste Reihe', 'goldene Mitte', 'letzte Reihe']} />
          <Pick
            k="typ_hausaufgaben"
            label="Hausaufgaben"
            options={['gemacht', 'im Bus gemacht', 'welche Hausaufgaben?']}
          />
        </div>
      ),
    },
    {
      title: 'Und sonst so?',
      content: (
        <div className="sb-grid">
          <Lines k="in_zehn_jahren" label="In zehn Jahren bin ich …" placeholder="Träum ruhig groß" />
          <Lines k="ohne" label="Ohne … hätte ich das Abi nie geschafft" placeholder="Person, Getränk, App …" />
          <Lines k="ausrede" label="Meine beste Ausrede" placeholder="Der Bus war es natürlich nie" />
          <Lines k="vermissen" label="Das werde ich vermissen" />
          <Lines k="nicht_vermissen" label="Das garantiert nicht" />
          <Lines k="letzte_worte" label="Letzte Worte an den Jahrgang" rows={3} max={400} />
          <Line k="unterschrift" label="Unterschrift" placeholder="Hier unterschreiben" max={60} wide />
        </div>
      ),
    },
  ],
};
const templates: Record<string, Template> = { standard };

function parse(body?: string): Answers {
  try {
    const value: unknown = JSON.parse(body || '{}');
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    return Object.fromEntries(
      Object.entries(value).filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
    );
  } catch {
    return {};
  }
}
// Stable key order and no empty answers, so an unchanged sheet serializes identically.
const serialize = (answers: Answers) =>
  JSON.stringify(
    Object.fromEntries(
      Object.entries(answers)
        .map(([key, value]) => [key, value.trim()] as const)
        .filter(([, value]) => value)
        .sort(([a], [b]) => a.localeCompare(b)),
    ),
  );

// Retain local edits while adopting fields that were only changed on the server.
function mergeAnswers(base: Answers, local: Answers, latest: Answers): Answers {
  const merged = { ...latest };
  for (const key of new Set([...Object.keys(base), ...Object.keys(local)])) {
    if ((local[key] ?? '') !== (base[key] ?? '')) merged[key] = local[key] ?? '';
  }
  return merged;
}

export function Steckbrief({
  category,
  submission,
  readOnly = false,
}: {
  category: Category;
  submission?: Submission;
  readOnly?: boolean;
}) {
  const template = templates[category.template || 'standard'] ?? standard;
  const navigate = useNavigate();
  const action = useAction();
  const idempotencyKey = useRef(crypto.randomUUID());
  // The displayed answers and their version advance together. Dirty forms keep their base.
  const [base, setBase] = useState(submission);
  const current = readOnly ? submission : base;
  const [answers, setAnswers] = useState(() => parse(submission?.body));
  const [picked, setPicked] = useState<Record<string, { file: File; url: string } | null>>({});
  const previews = useRef(new Set<string>());
  const [dirty, setDirty] = useState(false);
  const feedback = useRef<HTMLDivElement>(null);

  if (!dirty && submission && (!base || submission.id !== base.id || submission.version > base.version)) {
    setBase(submission);
    setAnswers(parse(submission.body));
  }

  useEffect(() => {
    if (action.error) feedback.current?.focus();
  }, [action.error]);

  useEffect(() => {
    const urls = previews.current;
    return () => {
      for (const url of urls) URL.revokeObjectURL(url);
      urls.clear();
    };
  }, []);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const photos: Record<string, string | undefined> = {};
  for (const attachment of current?.attachments ?? []) photos[attachment.caption] = attachment.preview_url;
  for (const [slot, choice] of Object.entries(picked)) photos[slot] = choice?.url;

  const releasePreview = (url?: string) => {
    if (!url) return;
    URL.revokeObjectURL(url);
    previews.current.delete(url);
  };
  const paper: Paper = {
    answers: readOnly ? parse(submission?.body) : answers,
    photos,
    readOnly,
    busy: action.busy,
    set: (key, value) => {
      setAnswers((previous) => ({ ...previous, [key]: value }));
      setDirty(true);
    },
    pick: (slot, file) => {
      if (file && !['image/jpeg', 'image/png', 'image/webp'].includes(file.type))
        return void toast.error('Bitte ein JPEG, PNG oder WebP wählen.');
      if (file && file.size > 20 * 1024 * 1024) return void toast.error('Das Foto darf höchstens 20 MiB groß sein.');
      releasePreview(picked[slot]?.url);
      const choice = file ? { file, url: URL.createObjectURL(file) } : null;
      if (choice) previews.current.add(choice.url);
      setPicked((previous) => ({ ...previous, [slot]: choice }));
      setDirty(true);
    },
  };

  const save = () =>
    action.run(async () => {
      const body = serialize(answers);
      const text = { title: 'Steckbrief', body, context: '' };
      let record: Submission = current
        ? serialize(parse(current.body)) === body
          ? current
          : await api<Submission>(
              '/submissions/' + current.id,
              json('PATCH', { version: current.version, category_id: current.category_id, ...text }),
            )
        : await api<Submission>(
            '/submissions',
            json('POST', { idempotency_key: idempotencyKey.current, category_id: category.id, ...text }),
          );
      setBase(record);
      // Every write bumps the version, so photo changes chain on the latest record one by one.
      for (const [slot, choice] of Object.entries(picked)) {
        if (choice) {
          const upload = new FormData();
          upload.set('file', choice.file);
          upload.set('version', String(record.version));
          upload.set('caption', slot);
          record = await api<Submission>('/submissions/' + record.id + '/attachments', {
            method: 'POST',
            body: upload,
          });
        } else {
          const old = record.attachments.find((attachment) => attachment.caption === slot);
          if (old)
            record = await api<Submission>(
              '/submissions/' + record.id + '/attachments/' + old.id,
              json('DELETE', { version: record.version }),
            );
        }
        setBase(record);
        releasePreview(choice?.url);
        setPicked((previous) => Object.fromEntries(Object.entries(previous).filter(([key]) => key !== slot)));
      }
      setDirty(false);
      if (!submission) navigate('/beitraege/' + record.id, { replace: true });
    }, 'Steckbrief gespeichert.');

  const saveButton = (
    <button className={btn.primary} disabled={action.busy || (!!current && !dirty)}>
      {action.busy
        ? 'Wird gespeichert …'
        : !current
          ? 'Steckbrief abgeben'
          : dirty
            ? 'Änderungen speichern'
            : 'Gespeichert'}
    </button>
  );

  return (
    <PaperContext.Provider value={paper}>
      <form
        className={'sb' + (readOnly ? ' sb-read' : '')}
        onSubmit={(e) => {
          e.preventDefault();
          if (!readOnly && !action.busy) void save();
        }}
      >
        {!readOnly && (
          <div className="sb-toolbar">
            <p>Alle Angaben und Fotos sind freiwillig.</p>
            {saveButton}
          </div>
        )}
        {!readOnly && action.error && (
          <div className="sb-feedback" ref={feedback} tabIndex={-1}>
            {action.feedback}
            {current && action.error instanceof ApiError && action.error.status === 409 && (
              <button
                type="button"
                className={btn.text}
                disabled={action.busy}
                onClick={() =>
                  void action.run(async () => {
                    const latest = await api<Submission>('/submissions/' + current.id);
                    setAnswers((local) => mergeAnswers(parse(current.body), local, parse(latest.body)));
                    setBase(latest);
                  })
                }
              >
                Aktuelle Version laden (Eingaben behalten)
              </button>
            )}
            {current && action.error instanceof ApiError && action.error.status === 409 && (
              <p>
                Unveränderte Felder werden aktualisiert. Deine Änderungen bleiben bei abweichenden Angaben erhalten.
              </p>
            )}
          </div>
        )}
        <div className="sb-sections">
          {template.sections.map((section, index) => (
            <ProfileSection title={section.title} index={index} key={section.title}>
              {section.content}
            </ProfileSection>
          ))}
        </div>
        {!readOnly && <div className="sb-toolbar sb-toolbar-end">{saveButton}</div>}
      </form>
    </PaperContext.Provider>
  );
}
