'use strict';
/* Dokumente: shared notes of the Redaktion (kind meeting = Protokoll, note = Notiz; Markdown body).
   Everyone in the Redaktion reads and edits all of them; the writer or an admin can delete one.
   "Neu" (unread) = changed by someone else since you last looked. No edit mode: a document's page is its
   editor. API: /documents. */
(function () {
  const { UI } = window.P;
  const Pl = window.Polls;
  const D = window.D;
  const esc = Pl.esc;
  const KIND = { meeting: 'Protokoll', note: 'Notiz' };
  const doc = (id) => D.DOCUMENTS.find((x) => x.id === id);
  const byName = (k) => (k === 'me' ? 'dir' : D.first(k));
  const row = (x) => `<button type="button" class="irow prow doc-row" data-doc="${x.id}">
      <span class="unread${x.unread ? ' on' : ''}" aria-label="${x.unread ? 'Neu' : ''}"></span>
      <span class="p-main"><span class="p-title">${esc(x.title)}</span><span class="p-sub">${KIND[x.kind]} · ${x.by === 'me' ? 'du' : esc(D.first(x.by))}, ${esc(x.edited)}</span></span>${x.unread ? `<span class="neu-note">${window.P.DOODLES.neu(x.id.length * 7919)}</span>` : ''}${Pl.I.chevR}</button>`;

  // The newest few on the Redaktion page, with a way to all of them.
  function sectionHTML() {
    const n = D.DOCUMENTS.filter((x) => x.unread).length;
    return `<section class="sec" data-docs>
      <div class="sec-head"><h2 class="section-title">Dokumente</h2><button class="icon-btn" type="button" data-new-doc aria-label="Neues Dokument">${window.P.ICONS.plus}</button></div>
      <div class="ig">${D.DOCUMENTS.slice(0, 3).map(row).join('')}</div>
      <div class="ig after-list"><a class="irow vrow" href="${window.Page.link('./dokumente.html')}"><span class="v-label">Alle Dokumente</span><span class="nav-val${n ? ' badge-val' : ''}">${n ? `${n} neu` : D.DOCUMENTS.length}</span>${Pl.I.chevR}</a></div>
    </section>`;
  }

  function renderAll(host) {
    let q = '';
    let kind = 'all';
    host.innerHTML = `
      <label class="f-search page-search">${Pl.I.search}<input type="search" placeholder="Titel oder Text" aria-label="Dokumente durchsuchen" autocomplete="off" /></label>
      <div class="f-seg page-seg after-list" role="radiogroup" aria-label="Dokumentart">${[['all', 'Alle'], ['meeting', 'Protokolle'], ['note', 'Notizen']].map(([k, l]) => `<button type="button" role="radio" aria-checked="${k === kind}" data-k="${k}">${l}</button>`).join('')}</div>
      <section class="sec"><div class="sec-head"><h2 class="section-title" data-head>Alle</h2><button class="icon-btn" type="button" data-new-doc aria-label="Neues Dokument">${window.P.ICONS.plus}</button></div><div data-list></div></section>`;
    const paint = () => {
      const list = D.DOCUMENTS.filter((x) => (kind === 'all' || x.kind === kind) && (!q || `${x.title} ${x.body.replace(/<[^>]+>/g, ' ')}`.toLowerCase().includes(q)));
      host.querySelector('[data-head]').textContent = { all: 'Alle', meeting: 'Protokolle', note: 'Notizen' }[kind];
      const l = host.querySelector('[data-list]');
      l.innerHTML = list.length ? `<div class="ig">${list.map(row).join('')}</div>` : window.P.emptyNote(q ? 'search' : 'pencil', q ? 'Nichts gefunden.' : 'Noch keine Dokumente.');
    };
    host.querySelector('input').addEventListener('input', (e) => { q = e.target.value.trim().toLowerCase(); paint(); });
    host.querySelectorAll('[data-k]').forEach((b) => b.addEventListener('click', () => {
      kind = b.dataset.k;
      host.querySelectorAll('[data-k]').forEach((x) => x.setAttribute('aria-checked', String(x.dataset.k === kind)));
      paint();
    }));
    paint();
    return paint;
  }

  // A document as a page, and the page is the editor: the large title and the text are edited in place and
  // saved a moment after you stop typing (PATCH with the version; a 409 means someone else saved in between).
  // Opening it marks it read. id null: a new one, created with the first thing you type.
  function open(id, onChange) {
    const x = id ? doc(id) : { id: null, title: '', body: '', kind: 'meeting', by: 'me', edited: '', unread: false, version: 0 };
    if (id) { x.unread = false; onChange(); }
    let title = x.title;
    let body = x.body;
    let saveT = 0;
    const subOf = () => `${KIND[x.kind]}${x.id ? ` · zuletzt von ${byName(x.by)}, ${x.edited}` : ''}`;
    UI.push({
      title: x.title,
      sub: subOf(),
      render(host, page) {
        const t = page.el.querySelector('.large-title');
        const inl = page.el.querySelector('.inline-title');
        t.contentEditable = 'plaintext-only';
        t.spellcheck = true;
        t.dataset.ph = 'Titel';
        t.setAttribute('role', 'textbox');
        t.setAttribute('aria-label', 'Titel');
        t.textContent = title;
        page.setSub(subOf());
        host.innerHTML = `<div class="pstack">
          <div class="grp read-doc doc-ed">${window.P.UI.FORMAT_BAR}<div class="tk-doc doc-body" contenteditable="true" role="textbox" aria-multiline="true" aria-label="Text" data-ph="Schreib los …"></div></div>
          <p class="f-note">Alle aus der Redaktion können es lesen und bearbeiten. Änderungen werden sofort gesichert.</p>
          <div data-acts></div>
        </div>`;
        const ed = host.querySelector('.doc-body');
        ed.innerHTML = body;
        const save = async () => {
          if (!x.id && !title.trim() && !UI.words(body)) return; // nothing written yet: no document
          if (x.remote) {
            // The server answered 409: someone else saved since this page was opened
            const mine = await UI.confirm({ title: 'Inzwischen geändert', text: `${D.first(x.remote.by)} hat „${x.title}“ geändert, während du geschrieben hast.`, ok: 'Meine Fassung sichern', cancel: `${D.first(x.remote.by)}s Fassung laden` });
            if (!mine) {
              body = x.remote.body; ed.innerHTML = body;
              Object.assign(x, { body, by: x.remote.by, edited: 'gerade eben' }); x.version += 1; delete x.remote;
              page.setSub(subOf()); onChange(); return;
            }
            delete x.remote;
          }
          Object.assign(x, { title: title.trim() || 'Ohne Titel', body: body.trim(), by: 'me', edited: 'gerade eben' });
          x.version = (x.version || 0) + 1;
          if (!x.id) { x.id = `d${Date.now()}`; D.DOCUMENTS.unshift(x); paintActs(); }
          page.setSub(subOf());
          onChange();
        };
        const later = () => { clearTimeout(saveT); saveT = setTimeout(save, 700); };
        t.addEventListener('input', () => { title = t.textContent; inl.textContent = title; later(); });
        t.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); ed.focus(); } });
        t.addEventListener('blur', () => { if (!t.textContent.trim() && x.id) { t.textContent = x.title; title = x.title; inl.textContent = x.title; } });
        ed.addEventListener('input', () => { body = ed.innerHTML; later(); });
        UI.wireFormat(host.querySelector('.tk-ed-bar'), ed);
        const paintActs = () => {
          const canDelete = x.id && (x.by === 'me' || D.byId.me.role === 'admin' || x.createdBy === 'me');
          Pl.actionRows(host.querySelector('[data-acts]'), [
            [{ label: 'Art', detail: KIND[x.kind], menu: true, fn: (e) => UI.popMenu(e.currentTarget, Object.entries(KIND).map(([k, l]) => ({ label: l, checked: x.kind === k, fn: () => { x.kind = k; page.setSub(subOf()); paintActs(); if (x.id) later(); } }))) }],
            canDelete ? [{ label: 'Dokument löschen', destructive: true, fn: async () => {
              if (!(await UI.confirm({ title: 'Dokument löschen?', text: `„${x.title}“ ist danach für alle weg.`, ok: 'Löschen', destructive: true }))) return;
              clearTimeout(saveT);
              D.DOCUMENTS.splice(D.DOCUMENTS.indexOf(x), 1);
              UI.pop();
              onChange();
              UI.toast('Dokument gelöscht');
            } }] : [],
          ]);
        };
        paintActs();
        if (!x.id) setTimeout(() => t.focus(), 360);
      },
    });
  }

  // One delegated handler for both pages: rows open, "Neues Dokument" writes one.
  function wire(refresh) {
    document.addEventListener('click', (e) => {
      const r = e.target.closest('[data-doc]');
      if (r) { open(r.dataset.doc, refresh); return; }
      if (e.target.closest('[data-new-doc]')) open(null, refresh);
    });
  }

  window.Dokumente = { sectionHTML, renderAll, wire };
})();
