/* The texts of tickets and documents are Markdown on the server; the drafts' editor works on HTML with a few
   formats (bold, italic, subheading, list, quote). This converts exactly that subset both ways. Rendering escapes
   every piece of text and only ever emits these tags, so stored text can never inject markup. */

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

// **bold**, *italic* / _italic_ on escaped text
function inline(s: string) {
  return esc(s)
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/(^|[^*])\*(?!\s)(.+?)\*(?!\*)/g, '$1<i>$2</i>')
    .replace(/(^|\W)_(?!\s)(.+?)_(?=\W|$)/g, '$1<i>$2</i>');
}

export function mdToHtml(md: string): string {
  const lines = md.replace(/\r\n?/g, '\n').split('\n');
  const out: string[] = [];
  let para: string[] = [];
  let list: string[] = [];
  let quote: string[] = [];
  const flushPara = () => {
    if (para.length) out.push(`<p>${para.map(inline).join('<br>')}</p>`);
    para = [];
  };
  const flushList = () => {
    if (list.length) out.push(`<ul>${list.map((l) => `<li>${inline(l)}</li>`).join('')}</ul>`);
    list = [];
  };
  const flushQuote = () => {
    if (quote.length) out.push(`<blockquote>${inline(quote.join(' '))}</blockquote>`);
    quote = [];
  };
  const flush = () => {
    flushPara();
    flushList();
    flushQuote();
  };
  for (const raw of lines) {
    const line = raw.trimEnd();
    let m: RegExpMatchArray | null;
    if (!line.trim()) flush();
    else if ((m = line.match(/^\s{0,3}#{1,6}\s+(.*)$/))) {
      flush();
      out.push(`<h3>${inline(m[1])}</h3>`);
    } else if ((m = line.match(/^\s*[-*•]\s+(.*)$/))) {
      flushPara();
      flushQuote();
      list.push(m[1]);
    } else if ((m = line.match(/^\s*>\s?(.*)$/))) {
      flushPara();
      flushList();
      quote.push(m[1]);
    } else {
      flushList();
      flushQuote();
      para.push(line);
    }
  }
  flush();
  return out.join('');
}

// The editor's HTML (contenteditable) back to Markdown
export function htmlToMd(html: string): string {
  if (typeof document === 'undefined') return html;
  const root = document.createElement('div');
  root.innerHTML = html;
  const inl = (n: Node): string => {
    if (n.nodeType === Node.TEXT_NODE) return (n.textContent ?? '').replace(/\u00a0/g, ' ');
    if (n.nodeType !== Node.ELEMENT_NODE) return '';
    const el = n as Element;
    const kids = [...el.childNodes].map(inl).join('');
    const tag = el.tagName.toLowerCase();
    if (tag === 'br') return '\n';
    if ((tag === 'b' || tag === 'strong') && kids.trim()) return `**${kids.trim()}**`;
    if ((tag === 'i' || tag === 'em') && kids.trim()) return `*${kids.trim()}*`;
    return kids;
  };
  const blocks: string[] = [];
  const block = (n: Node) => {
    if (n.nodeType === Node.TEXT_NODE) {
      const t = (n.textContent ?? '').trim();
      if (t) blocks.push(t);
      return;
    }
    if (n.nodeType !== Node.ELEMENT_NODE) return;
    const el = n as Element;
    const tag = el.tagName.toLowerCase();
    if (/^h[1-6]$/.test(tag)) blocks.push(`### ${inl(el).trim()}`);
    else if (tag === 'ul' || tag === 'ol') {
      const items = [...el.querySelectorAll(':scope > li')].map((li) => `- ${inl(li).trim()}`);
      if (items.length) blocks.push(items.join('\n'));
    } else if (tag === 'blockquote') {
      const t = inl(el).trim();
      if (t)
        blocks.push(
          t
            .split('\n')
            .map((l) => `> ${l}`)
            .join('\n'),
        );
    } else if (tag === 'p' || tag === 'div') {
      // a div holding blocks (pasted content) is walked; otherwise it is a paragraph
      if ([...el.children].some((c) => /^(p|div|ul|ol|h[1-6]|blockquote)$/i.test(c.tagName)))
        el.childNodes.forEach(block);
      else {
        const t = inl(el).trim();
        if (t) blocks.push(t);
      }
    } else {
      const t = inl(el).trim();
      if (t) blocks.push(t);
    }
  };
  root.childNodes.forEach(block);
  return blocks.join('\n\n');
}

// Words in a text (for "312 Wörter")
export const words = (text: string) =>
  (
    String(text)
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/g, ' ')
      .match(/[^\s#*>_-]+/g) || []
  ).length;
export const wordsLabel = (n: number) => `${n} ${n === 1 ? 'Wort' : 'Wörter'}`;

// Plain text of a Markdown text (copying): headings and list items on their own lines
export const mdToText = (title: string, md: string) =>
  `${title}\n\n${md
    .replace(/^\s*#{1,6}\s+/gm, '')
    .replace(/^\s*[-*]\s+/gm, '• ')
    .replace(/^\s*>\s?/gm, '')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/\*(.+?)\*/g, '$1')
    .replace(/\n{3,}/g, '\n\n')
    .trim()}`;
