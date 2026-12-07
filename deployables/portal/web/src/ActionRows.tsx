/* Actions at the end of a detail page as grouped rows (design-drafts/polls.js actionRows): common actions first, a row
   that opens something shows its value and a chevron, final or destructive actions sit in their own group below
   (red when they delete). Never behind a menu. */
import { ChevronRight } from 'lucide-react';

export type Action = {
  label: string;
  onClick?: () => void;
  /** A link instead of a button (downloads). */
  href?: string;
  /** Current value shown at the right, e.g. the end date. */
  detail?: string;
  /** Opens a sheet or page: shows a chevron. */
  nav?: boolean;
  destructive?: boolean;
  disabled?: boolean;
};

const row =
  'flex min-h-12 w-full min-w-0 items-center gap-3 px-4 py-2 text-left text-[15px] font-semibold hover:bg-pop/40 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ink disabled:cursor-not-allowed disabled:opacity-50';

export function ActionRows({ groups, label = 'Aktionen' }: { groups: Action[][]; label?: string }) {
  const shown = groups.filter((group) => group.length);
  if (!shown.length) return null;
  return (
    <section aria-label={label} className="mt-8 space-y-4">
      {shown.map((group, index) => (
        <div key={index} className="divide-y divide-line overflow-hidden rounded-ui bg-soft">
          {group.map((a) => {
            const content = (
              <>
                <span className="min-w-0 flex-1 break-words">{a.label}</span>
                {a.detail != null && (
                  <span className="min-w-0 break-words text-right font-normal text-muted">{a.detail}</span>
                )}
                {a.nav && <ChevronRight aria-hidden="true" className="size-4 flex-none text-muted" />}
              </>
            );
            const tone = a.destructive ? 'text-bad' : 'text-accent-dark';
            return a.href ? (
              <a key={a.label} href={a.href} className={`${row} ${tone}`}>
                {content}
              </a>
            ) : (
              <button
                key={a.label}
                type="button"
                className={`${row} ${tone}`}
                disabled={a.disabled}
                onClick={a.onClick}
              >
                {content}
              </button>
            );
          })}
        </div>
      ))}
    </section>
  );
}
