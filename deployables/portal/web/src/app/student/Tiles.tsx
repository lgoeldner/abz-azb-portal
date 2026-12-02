/* The four kinds of contribution as tiles (design-drafts/beitraege.js tilesHTML) and the Steckbrief row under
   them. Schüler: how many are yours, and what you can do (Hochladen, Schreiben, Ansehen). Redaktion: how many
   came in. */
import { Link } from 'react-router-dom';
import type { Category, Submission } from '../../api';
import { CONTRIB_KINDS, KIND_INFO, canAdd, countAll, countMine, ofKind, type ContribKind } from '../data';
import { Icon } from '../lib/icons';

const KIND_ICON: Record<ContribKind, () => React.ReactNode> = {
  photo: Icon.photo,
  quote: Icon.quote,
  memory: Icon.sparkle,
  idea: Icon.bulb,
};
const plusSmall = (
  <svg
    width="15"
    height="15"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeLinecap="round"
    strokeLinejoin="round"
    strokeWidth="2.4"
    aria-hidden="true"
  >
    <path d="M12 5.5v13M5.5 12h13" />
  </svg>
);

export function Tiles({
  mode,
  cats,
  subs,
  me,
}: {
  mode: 'schueler' | 'redaktion';
  cats: Category[];
  subs: Submission[];
  me: string;
}) {
  const red = mode === 'redaktion';
  return (
    <div className={`tiles${red ? '' : ' tiles-add'}`}>
      {CONTRIB_KINDS.map((k) => {
        const v = KIND_INFO[k];
        const IconK = KIND_ICON[k];
        const open = ofKind(cats, k).some((c) => c.status !== 'draft' && canAdd(c, subs, me));
        return (
          <Link className="tile" data-kind={k} key={k} to={red ? `/beitraege/${k}` : `/sammeln/${k}`}>
            <span className="tile-icon" style={{ ['--c' as string]: v.color }}>
              <IconK />
            </span>
            <span className="tile-count" aria-label={red ? 'Beiträge' : 'von dir'}>
              {red ? countAll(cats, subs, k) : countMine(cats, subs, me, k)}
            </span>
            <span className="tile-label">{v.label}</span>
            {!red && (
              <span className="tile-add">
                {plusSmall}
                <span>{open ? (k === 'photo' ? 'Hochladen' : 'Schreiben') : 'Ansehen'}</span>
              </span>
            )}
          </Link>
        );
      })}
    </div>
  );
}

// The Steckbrief row under the tiles: yours (Schüler) or how many are in (Redaktion)
export function SteckbriefRow({
  mode,
  cats,
  subs,
  me,
  eligible,
}: {
  mode: 'schueler' | 'redaktion';
  cats: Category[];
  subs: Submission[];
  me: string;
  eligible?: number;
}) {
  const sb = cats.find((c) => c.kind === 'steckbrief' && c.status !== 'draft');
  if (!sb) return null;
  const red = mode === 'redaktion';
  const all = subs.filter((s) => s.category_id === sb.id && s.status !== 'withdrawn');
  const done = all.some((s) => s.author_id === me);
  return (
    <div className="ig after-list">
      <Link className="irow vrow" to={red ? `/sammlungen/${sb.id}` : '/steckbrief'}>
        <span className="picon">
          <Icon.steckbrief />
        </span>
        <span className="v-label">{red ? 'Steckbriefe' : 'Steckbrief'}</span>
        {red ? (
          <span className="nav-val">
            {all.length}
            {eligible ? ` von ${eligible}` : ''}
          </span>
        ) : done ? (
          <span className="nav-val">Abgegeben</span>
        ) : (
          <span className="nav-val badge-val">Offen</span>
        )}
        <Icon.chevRight />
      </Link>
    </div>
  );
}
