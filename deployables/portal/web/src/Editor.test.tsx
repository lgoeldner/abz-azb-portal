import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import MarkdownEditor, { isComposingEnter, withoutEmptyLineMarkers } from './Editor';

// jsdom has no layout: ProseMirror's virtual cursor asks ranges for their rects.
Range.prototype.getClientRects ??= () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect ??= () => new DOMRect();

describe('markdown editor', () => {
  it('keeps read-only list selections free of SVG bullets and duplicate numbers', async () => {
    const value = '## Beschreibung\n\n- Steckbriefe\n- Fotos\n\n1. Sortieren\n2. Drucken\n\n- [ ] Offen\n- [x] Fertig';
    render(<MarkdownEditor readonly value={value} />);
    await screen.findByText('Fertig');

    const range = document.createRange();
    range.selectNodeContents(screen.getByRole('group'));
    const fragment = range.cloneContents();
    expect(fragment.querySelector('svg')).toBeNull();
    expect(Array.from(fragment.querySelectorAll('ul > li'), (li) => li.textContent)).toEqual([
      'Steckbriefe',
      'Fotos',
      'Offen',
      'Fertig',
    ]);
    expect(Array.from(fragment.querySelectorAll('ol > li'), (li) => li.textContent)).toEqual(['Sortieren', 'Drucken']);
    expect(fragment.querySelector('li[data-checked="false"]')?.textContent).toBe('Offen');
    expect(fragment.querySelector('li[data-checked="true"]')?.textContent).toBe('Fertig');
  });

  it('never hands out the literal "<br />" empty-line marker, also for empty list items', async () => {
    const onChange = vi.fn();
    render(<MarkdownEditor value={'Eins\n\n* <br />\n\n<br />\n\nZwei'} onChange={onChange} />);
    const rule = screen.getByRole('button', { name: 'Trennlinie' });
    await waitFor(() => expect(rule).toBeEnabled());
    await userEvent.click(rule);
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    const markdown = onChange.mock.calls.at(-1)?.[0] as string;
    expect(markdown).toContain('Eins');
    expect(markdown).toContain('Zwei');
    expect(markdown).not.toMatch(/<br/i);
  });

  it('removes only lines that consist of the marker', () => {
    expect(withoutEmptyLineMarkers('a\n\n<br />\n\n* <br />\n- a <br /> b\n\nb\n')).toBe('a\n\n- a <br /> b\n\nb\n');
  });

  it('leaves fenced and indented code, and an empty first ordered item, untouched', () => {
    const fenced = 'a\n\n```html\n<br />\n\n\n\n* <br />\nx\n```\n\n~~~\n<br />\n\n\n~~~\n\nb';
    expect(withoutEmptyLineMarkers(fenced)).toBe(fenced);
    const indented = 'a\n\n    <br />\n\n\n    x\n\nb';
    expect(withoutEmptyLineMarkers(indented)).toBe(indented);
    expect(withoutEmptyLineMarkers('1. <br />\n2. b\n')).toBe('1. <br />\n2. b\n');
    expect(withoutEmptyLineMarkers('a\n\n\n\n```\n<br />\n```\n\n\n<br />\n\nb\n')).toBe(
      'a\n\n```\n<br />\n```\n\nb\n',
    );
  });

  it('treats an Enter that belongs to a composition as no line break', () => {
    const key = (init: KeyboardEventInit) => new KeyboardEvent('keydown', init);
    expect(isComposingEnter(key({ key: 'Enter', isComposing: true }))).toBe(true);
    expect(isComposingEnter(key({ key: 'Enter', keyCode: 229 }))).toBe(true);
    expect(isComposingEnter(key({ key: 'Enter', keyCode: 13 }))).toBe(false);
    expect(isComposingEnter(key({ key: 'a', isComposing: true }))).toBe(false);
  });
});
