/* Magazin: a short red pen line under each section heading, drawn on when it first comes into view, a little
   different every time (design-drafts/chrome.js wireScribbles/scribble). A heading on two lines is balanced and
   the line goes under its last line, as wide as the heading's words; when the width changes it is drawn again. */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { DOODLES, Doodle } from '../lib/ink';

export function SectionTitle({
  children,
  as: Tag = 'h2',
  className = '',
}: {
  children: ReactNode;
  as?: 'h2' | 'h3';
  className?: string;
}) {
  const ref = useRef<HTMLHeadingElement>(null);
  const text = useRef<HTMLSpanElement>(null);
  const [line, setLine] = useState<{ W: number; left: number; salt: number } | null>(null);
  useEffect(() => {
    const h = ref.current;
    const t = text.current;
    if (!h || !t) return;
    let width = 0;
    const draw = () => {
      const range = document.createRange();
      range.selectNodeContents(t);
      const rr = range.getBoundingClientRect(),
        hr = h.getBoundingClientRect();
      if (!rr.width) return;
      width = Math.round(hr.width);
      setLine({ W: Math.round(rr.width + 6), left: rr.left - hr.left - 3, salt: (Math.random() * 1e9) | 0 });
    };
    let seen = false;
    const io =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            (entries) =>
              entries.forEach((en) => {
                if (!en.isIntersecting || seen) return;
                seen = true;
                io?.disconnect();
                draw();
              }),
            { rootMargin: '0px 0px -10% 0px' },
          )
        : null;
    io?.observe(h);
    let rt: number | undefined;
    const resize = () => {
      window.clearTimeout(rt);
      rt = window.setTimeout(() => {
        if (seen && Math.round(h.getBoundingClientRect().width) !== width) draw();
      }, 160);
    };
    window.addEventListener('resize', resize);
    return () => {
      io?.disconnect();
      window.removeEventListener('resize', resize);
      window.clearTimeout(rt);
    };
  }, [children]);
  return (
    <Tag className={`section-title${className ? ` ${className}` : ''}`} ref={ref}>
      <span ref={text}>{children}</span>
      {line && (
        <span className="scribble" aria-hidden="true" style={{ left: `${line.left.toFixed(1)}px` }}>
          <Doodle spec={DOODLES.underline(line.W, line.salt)} />
        </span>
      )}
    </Tag>
  );
}
