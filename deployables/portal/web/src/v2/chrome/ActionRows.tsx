/* Actions at the bottom of a page, as grouped rows like iOS (design-drafts/polls.js actionRows): plain actions,
   a row that opens a page shows its value and a chevron, one that opens a menu shows its value and ⇅, deleting
   is red on its own. */
import { Icon } from '../lib/icons';

export type Action = {
  label: string;
  fn: (e: React.MouseEvent<HTMLButtonElement>) => void;
  detail?: string;
  nav?: boolean;
  menu?: boolean;
  destructive?: boolean;
  disabled?: boolean;
};

export function ActionRows({ groups }: { groups: Action[][] }) {
  return (
    <>
      {groups
        .filter((g) => g.length)
        .map((g, gi) => (
          <div className="grp acts" key={gi}>
            {g.map((a) => (
              <button
                key={a.label}
                type="button"
                className={`row f-row act${a.destructive ? ' danger' : ''}${a.nav || a.menu ? ' nav' : ''}`}
                disabled={a.disabled}
                onClick={(e) => a.fn(e)}
              >
                <span className="f-k">{a.label}</span>
                {a.detail != null && <span className="f-v">{a.detail}</span>}
                {a.nav ? <Icon.chevRight /> : a.menu ? <Icon.chevs /> : null}
              </button>
            ))}
          </div>
        ))}
    </>
  );
}
