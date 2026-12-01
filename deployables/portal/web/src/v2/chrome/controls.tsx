/* Draggable controls (design-drafts/chrome.js): segmented controls get a sliding thumb you can also drag;
   switches have a knob you can drag. A tap works as before. Date and time as iOS-style pills. */
import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { clamp, suppressClick } from '../lib/motion';

// The last index of each control (by label), so a re-rendered control still slides
const segLast = new Map<string, number>();

export function Seg<T extends string>({
  label,
  options,
  value,
  onChange,
  className = 'f-seg',
  role = 'radiogroup',
}: {
  label: string;
  options: { value: T; label: ReactNode; disabled?: boolean }[];
  value: T;
  onChange: (v: T) => void;
  className?: string;
  role?: 'radiogroup' | 'tablist';
}) {
  const ref = useRef<HTMLDivElement>(null);
  const index = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );
  // Slide from where this control was last time
  useLayoutEffect(() => {
    const seg = ref.current;
    if (!seg) return;
    const from = segLast.has(label) ? segLast.get(label)! : index;
    seg.style.setProperty('--i', String(from));
    if (from !== index)
      requestAnimationFrame(() => requestAnimationFrame(() => seg.style.setProperty('--i', String(index))));
    segLast.set(label, index);
  }, [index, label]);
  useEffect(() => {
    const seg = ref.current;
    if (!seg) return;
    const btns = () => [...seg.children].filter((b) => b.tagName === 'BUTTON') as HTMLButtonElement[];
    let x0: number | null = null,
      moved = false,
      w = 0,
      start = 0;
    const cur = () =>
      Math.max(
        0,
        btns().findIndex(
          (b) => b.getAttribute('aria-checked') === 'true' || b.getAttribute('aria-selected') === 'true',
        ),
      );
    const down = (e: PointerEvent) => {
      if (e.button > 0) return;
      const r = seg.getBoundingClientRect();
      w = (r.width - 6) / btns().length;
      start = cur() * w;
      x0 = e.clientX;
      moved = false;
    };
    const move = (e: PointerEvent) => {
      if (x0 == null) return;
      if (!moved && Math.abs(e.clientX - x0) < 5) return;
      if (!moved) {
        moved = true;
        seg.setPointerCapture?.(e.pointerId);
        seg.classList.add('dragging');
      }
      const dx = clamp(start + e.clientX - x0, 0, w * (btns().length - 1));
      seg.style.setProperty('--dx', `${dx}px`);
      const near = Math.round(dx / w);
      btns().forEach((b, j) => b.classList.toggle('under', j === near));
    };
    const end = (e: PointerEvent) => {
      if (x0 == null) return;
      x0 = null;
      if (!moved) return;
      seg.classList.remove('dragging');
      btns().forEach((b) => b.classList.remove('under'));
      const dx = parseFloat(seg.style.getPropertyValue('--dx')) || 0;
      const i = Math.round(dx / w);
      suppressClick(seg);
      if (i !== cur()) btns()[i]?.click();
      else seg.style.setProperty('--i', String(i));
      if (e.pointerId != null && seg.hasPointerCapture?.(e.pointerId)) seg.releasePointerCapture(e.pointerId);
    };
    seg.addEventListener('pointerdown', down);
    seg.addEventListener('pointermove', move);
    seg.addEventListener('pointerup', end);
    seg.addEventListener('pointercancel', end);
    return () => {
      seg.removeEventListener('pointerdown', down);
      seg.removeEventListener('pointermove', move);
      seg.removeEventListener('pointerup', end);
      seg.removeEventListener('pointercancel', end);
    };
  }, []);
  const tab = role === 'tablist';
  return (
    <div
      className={`${className} seg`}
      role={role}
      aria-label={label}
      ref={ref}
      data-seg="1"
      style={{ ['--n' as string]: options.length, ['--i' as string]: index }}
    >
      <span className="seg-thumb" />
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role={tab ? 'tab' : 'radio'}
          {...(tab ? { 'aria-selected': o.value === value } : { 'aria-checked': o.value === value })}
          disabled={o.disabled}
          onClick={() => o.value !== value && onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Switch({
  checked,
  onChange,
  label,
  disabled,
  id,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  disabled?: boolean;
  id?: string;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  const checkedRef = useRef(checked);
  useLayoutEffect(() => {
    checkedRef.current = checked;
  });
  useEffect(() => {
    const sw = ref.current;
    if (!sw) return;
    let x0: number | null = null,
      moved = false,
      start = 0;
    const down = (e: PointerEvent) => {
      if (sw.disabled || e.button > 0) return;
      x0 = e.clientX;
      moved = false;
      start = checkedRef.current ? 22 : 0;
    };
    const move = (e: PointerEvent) => {
      if (x0 == null) return;
      if (!moved && Math.abs(e.clientX - x0) < 4) return;
      if (!moved) {
        moved = true;
        sw.setPointerCapture?.(e.pointerId);
        sw.classList.add('dragging');
      }
      sw.style.setProperty('--kx', `${clamp(start + e.clientX - x0, 0, 22)}px`);
    };
    const end = () => {
      if (x0 == null) return;
      x0 = null;
      if (!moved) return;
      sw.classList.remove('dragging');
      const on = (parseFloat(sw.style.getPropertyValue('--kx')) || 0) > 11;
      suppressClick(sw);
      if (on !== checkedRef.current) sw.click();
    };
    sw.addEventListener('pointerdown', down);
    sw.addEventListener('pointermove', move);
    sw.addEventListener('pointerup', end);
    sw.addEventListener('pointercancel', end);
    return () => {
      sw.removeEventListener('pointerdown', down);
      sw.removeEventListener('pointermove', move);
      sw.removeEventListener('pointerup', end);
      sw.removeEventListener('pointercancel', end);
    };
  }, []);
  return (
    <button
      ref={ref}
      id={id}
      type="button"
      className="sw"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      data-drag="1"
      onClick={() => onChange(!checked)}
    />
  );
}

// Date and time as iOS-style pills: German text on a grey capsule, the native picker on tap.
export const pillText = (type: 'date' | 'time', v: string) => {
  if (!v) return type === 'date' ? 'Datum' : 'Uhrzeit';
  if (type === 'time') return v;
  return new Date(`${v}T00:00`).toLocaleDateString('de-DE', { day: 'numeric', month: 'short', year: 'numeric' });
};
export function Pill({
  type,
  value,
  onChange,
  label,
  min,
  hidden,
}: {
  type: 'date' | 'time';
  value: string;
  onChange: (v: string) => void;
  label: string;
  min?: string;
  hidden?: boolean;
}) {
  return (
    <span className="f-pill" hidden={hidden}>
      <span className="f-pill-t">{pillText(type, value)}</span>
      <input
        className="f-pill-in"
        type={type}
        value={value}
        min={min}
        aria-label={label}
        onChange={(e) => onChange(e.target.value)}
        onClick={(e) => {
          try {
            (e.currentTarget as HTMLInputElement & { showPicker?: () => void }).showPicker?.();
          } catch {
            /* older browsers open it themselves */
          }
        }}
      />
    </span>
  );
}
