/* The text editor (design-drafts/chrome.js textEditor, FORMAT_BAR, wireFormat): a title, a few formats (bold,
   italic, subheading, list, quote), a word count. Markdown underneath (lib/markdown.ts). */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { htmlToMd, mdToHtml, words, wordsLabel } from '../lib/markdown';
import { Sheet, shake, useModal } from './overlays';

type Cmd = 'bold' | 'italic' | 'h3' | 'insertUnorderedList' | 'blockquote';

// The format bar of a rich-text field, wired to its contenteditable; onSync(words) after every change. It edits the
// field's DOM on purpose (contenteditable with execCommand), which the immutability rule cannot know.
/* eslint-disable react-hooks/immutability */
export function FormatBar({
  target,
  onSync,
}: {
  target: React.RefObject<HTMLDivElement | null>;
  onSync?: (n: number) => void;
}) {
  const bar = useRef<HTMLDivElement>(null);
  const [count, setCount] = useState(0);
  const [on, setOn] = useState<Record<string, boolean>>({});
  const syncRef = useRef(onSync);
  useLayoutEffect(() => {
    syncRef.current = onSync;
  });
  useEffect(() => {
    const ed = target.current;
    if (!ed) return;
    const block = () => String(document.queryCommandValue('formatBlock') || '').toLowerCase();
    const sync = () => {
      const n = words(ed.innerHTML);
      setCount(n);
      if (!ed.textContent?.trim() && !ed.querySelector('li')) ed.innerHTML = '';
      const inside = document.activeElement === ed;
      const st: Record<string, boolean> = {};
      (['bold', 'italic', 'h3', 'insertUnorderedList', 'blockquote'] as Cmd[]).forEach((c) => {
        st[c] = inside && (c === 'h3' || c === 'blockquote' ? block() === c : document.queryCommandState(c));
      });
      setOn(st);
      syncRef.current?.(n);
    };
    const focus = () => document.execCommand('defaultParagraphSeparator', false, 'p');
    ed.addEventListener('focus', focus);
    const evs = ['input', 'keyup', 'mouseup', 'blur', 'focus'];
    evs.forEach((ev) => ed.addEventListener(ev, sync));
    sync();
    return () => {
      ed.removeEventListener('focus', focus);
      evs.forEach((ev) => ed.removeEventListener(ev, sync));
    };
  }, [target]);
  const run = (c: Cmd) => {
    const ed = target.current;
    if (!ed) return;
    ed.focus();
    document.execCommand('defaultParagraphSeparator', false, 'p');
    const block = String(document.queryCommandValue('formatBlock') || '').toLowerCase();
    if (c === 'h3' || c === 'blockquote') document.execCommand('formatBlock', false, block === c ? 'p' : c);
    else document.execCommand(c);
    ed.dispatchEvent(new Event('input'));
  };
  const btn = (c: Cmd, label: string, inner: ReactNode) => (
    <button
      type="button"
      className={on[c] ? 'on' : ''}
      aria-label={label}
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => run(c)}
    >
      {inner}
    </button>
  );
  return (
    <div className="tk-ed-bar" role="toolbar" aria-label="Format" ref={bar}>
      {btn('bold', 'Fett', <b>B</b>)}
      {btn('italic', 'Kursiv', <i>I</i>)}
      {btn('h3', 'Zwischenüberschrift', <b>H</b>)}
      {btn(
        'insertUnorderedList',
        'Liste',
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <path d="M9.5 7h10M9.5 12h10M9.5 17h10" />
          <circle cx="5" cy="7" r="1" fill="currentColor" />
          <circle cx="5" cy="12" r="1" fill="currentColor" />
          <circle cx="5" cy="17" r="1" fill="currentColor" />
        </svg>,
      )}
      {btn('blockquote', 'Zitat', <span className="qg">“</span>)}
      <span className="tk-ed-n">{count ? wordsLabel(count) : ''}</span>
    </div>
  );
}

/* eslint-enable react-hooks/immutability */

// The editing field (contenteditable) with its format bar, starting from Markdown
export function RichField({
  md,
  edRef,
  placeholder = 'Schreib hier deinen Text …',
  onSync,
  className = 'tk-ed-body tk-doc',
}: {
  md: string;
  edRef: React.RefObject<HTMLDivElement | null>;
  placeholder?: string;
  onSync?: (n: number) => void;
  className?: string;
}) {
  useLayoutEffect(() => {
    if (edRef.current) edRef.current.innerHTML = mdToHtml(md);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <>
      <FormatBar target={edRef} onSync={onSync} />
      <div
        className={className}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label="Text"
        data-ph={placeholder}
        ref={edRef}
      />
    </>
  );
}

/* The text editor as a sheet. onSave gets the title and the Markdown body; allowEmpty: the text may be empty
   (then the title is required). */
export function TextEditorSheet({
  sheetTitle,
  cta,
  title = '',
  body = '',
  extra,
  allowEmpty = false,
  onSave,
}: {
  sheetTitle: string;
  cta: string;
  title?: string;
  body?: string;
  extra?: ReactNode;
  allowEmpty?: boolean;
  onSave: (v: { title: string; body: string }) => void | Promise<void>;
}) {
  const { close } = useModal();
  const ed = useRef<HTMLDivElement>(null);
  const titleIn = useRef<HTMLInputElement>(null);
  const [n, setN] = useState(words(body));
  useEffect(() => {
    const t = setTimeout(() => (title ? ed.current : titleIn.current)?.focus(), 320);
    return () => clearTimeout(t);
  }, [title]);
  return (
    <Sheet
      title={sheetTitle}
      cta={cta}
      ready={allowEmpty || n > 0}
      cls="tk-editor"
      onOk={async (root) => {
        const html = ed.current?.innerHTML ?? '';
        if (!allowEmpty && !words(html)) {
          ed.current?.focus();
          return;
        }
        const t = titleIn.current?.value.trim() ?? '';
        if (allowEmpty && !t) {
          shake(root);
          titleIn.current?.focus();
          return;
        }
        await onSave({ title: t, body: htmlToMd(html) });
        close();
      }}
    >
      <div className="grp tk-ed">
        <div className="row f-field">
          <input
            className="f-in f-in-title"
            type="text"
            placeholder="Titel"
            aria-label="Titel"
            maxLength={200}
            defaultValue={title}
            ref={titleIn}
          />
        </div>
        <RichField md={body} edRef={ed} onSync={setN} />
      </div>
      {extra}
    </Sheet>
  );
}
