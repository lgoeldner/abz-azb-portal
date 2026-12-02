/* A searchable list of people to tick (design-drafts/polls.js peoplePicker); search appears from ten people on. */
import { useRef, useState } from 'react';
import { useScrollFade } from '../lib/edges';
import { Icon } from '../lib/icons';
import { Sheet, useModal } from './overlays';

type Person = { id: string; name: string };
const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter((w) => /^\p{L}/u.test(w)) // "Pat (Gast)": P, not P(
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

export function PeoplePicker({
  title,
  note,
  people,
  selected,
  cta,
  onDone,
}: {
  title: string;
  note?: string;
  people: Person[];
  selected: Iterable<string>;
  cta: string;
  onDone: (sel: Set<string>) => void | Promise<void>;
}) {
  const { close } = useModal();
  const [sel, setSel] = useState(() => new Set(selected));
  const [q, setQ] = useState('');
  const sc = useRef<HTMLDivElement>(null);
  useScrollFade(sc, {}, [q, people.length]);
  const v = q.trim().toLowerCase();
  return (
    <Sheet
      title={title}
      cta={cta}
      onOk={async () => {
        await onDone(sel);
        close();
      }}
    >
      {people.length >= 10 && (
        <label className="f-search">
          <Icon.search />
          <input
            type="search"
            placeholder="Suchen"
            aria-label="Suchen"
            autoComplete="off"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </label>
      )}
      <div className="scroll-fade sheet-scroll" ref={sc}>
        <div className="grp f-pick">
          {people.map((p) => (
            <button
              key={p.id}
              type="button"
              className={`row f-person${sel.has(p.id) ? ' sel' : ''}`}
              hidden={!!v && !p.name.toLowerCase().includes(v)}
              onClick={() => {
                const n = new Set(sel);
                if (n.has(p.id)) n.delete(p.id);
                else n.add(p.id);
                setSel(n);
              }}
            >
              <span className="av">{initials(p.name)}</span>
              <span className="f-person-n">{p.name}</span>
              <span className="f-check">
                <Icon.checkSmall />
              </span>
            </button>
          ))}
        </div>
        {note && <p className="f-note">{note}</p>}
      </div>
    </Sheet>
  );
}
