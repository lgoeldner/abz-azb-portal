'use strict';
/* Dokumente: shared notes of the Redaktion (kind meeting = Protokoll, note = Notiz; Markdown body).
   Everyone in the Redaktion reads and edits all of them; the writer or an admin can delete one.
   "Neu" (unread) = changed by someone else since you last looked. API: /documents. */
(function () {
  const { UI } = window.P;
  const Pl = window.Polls;
  const D = window.D;
  const esc = Pl.esc;
  const KIND = { meeting: 'Protokoll', note: 'Notiz' };
  const plus = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5.5v13M5.5 12h13"/></svg>';
  const doc = (id) => D.DOCUMENTS.find((x) => x.id === id);
  const byName = (k) => (k === 'me' ? 'dir' : D.first(k));
  const row = (x) => `<button type="button" class="irow prow doc-row" data-doc="${x.id}">
      <span class="unread${x.unread ? ' on' : ''}" aria-label="${x.unread ? 'Neu' : ''}"></span>
      <span class="p-main"><span class="p-title">${esc(x.title)}</span><span class="p-sub">${KIND[x.kind]} · ${x.by === 'me' ? 'du' : esc(D.first(x.by))}, ${esc(x.edited)}</span></span>${Pl.I.chevR}</button>`;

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
      l.innerHTML = list.length ? `<div class="ig">${list.map(row).join('')}</div>` : `<p class="sec-foot">${q ? 'Nichts gefunden.' : 'Noch keine Dokumente.'}</p>`;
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

  // A document as a page; opening it marks it read.
  function open(id, onChange) {
    const x = doc(id);
    x.unread = false;
    onChange();
    UI.push({
      title: x.title,
      sub: `${KIND[x.kind]} · zuletzt von ${byName(x.by)}, ${x.edited}`,
      render(host, page) {
        page.setTitle(x.title);
        page.setSub(`${KIND[x.kind]} · zuletzt von ${byName(x.by)}, ${x.edited}`);
        host.innerHTML = `<div class="pstack">
          <div class="grp read-doc"><div class="tk-doc">${x.body || '<p class="muted">Noch leer.</p>'}</div></div>
          <p class="f-note">${UI.wordsLabel(UI.words(x.body))}. Alle aus der Redaktion können es lesen und bearbeiten.</p>
          <div data-acts></div>
        </div>`;
        const canDelete = x.by === 'me' || D.byId.me.role === 'admin';
        Pl.actionRows(host.querySelector('[data-acts]'), [
          [{ label: 'Bearbeiten', fn: () => edit(x, () => { onChange(); page.repaint(); }) }],
          canDelete ? [{ label: 'Dokument löschen', destructive: true, fn: async () => {
            if (!(await UI.confirm({ title: 'Dokument löschen?', text: `„${x.title}“ ist danach für alle weg.`, ok: 'Löschen', destructive: true }))) return;
            D.DOCUMENTS.splice(D.DOCUMENTS.indexOf(x), 1);
            UI.pop();
            onChange();
            UI.toast('Dokument gelöscht');
          } }] : [],
        ]);
      },
    });
  }

  // New and edit: the text editor with Protokoll / Notiz above it.
  function edit(x, onChange) {
    let kind = x ? x.kind : 'meeting';
    const root = UI.textEditor({
      sheetTitle: x ? 'Bearbeiten' : 'Neues Dokument',
      cta: x ? 'Sichern' : 'Anlegen',
      title: x ? x.title : '',
      body: x ? x.body : '',
      allowEmpty: true,
      extraHTML: `<div class="f-seg" role="radiogroup" aria-label="Art des Dokuments">${Object.entries(KIND).map(([k, l]) => `<button type="button" role="radio" aria-checked="${k === kind}" data-dk="${k}">${l === 'Protokoll' ? 'Protokoll' : 'Notiz'}</button>`).join('')}</div>`,
      onSave: ({ title, body }) => {
        if (x) Object.assign(x, { title, body, kind, by: 'me', edited: 'gerade eben' });
        else D.DOCUMENTS.unshift({ id: `d${Date.now()}`, title, body, kind, by: 'me', edited: 'gerade eben', unread: false });
        onChange(x || D.DOCUMENTS[0]);
        UI.toast(x ? 'Gesichert' : 'Dokument angelegt');
      },
    });
    root.querySelectorAll('[data-dk]').forEach((b) => b.addEventListener('click', () => {
      kind = b.dataset.dk;
      root.querySelectorAll('[data-dk]').forEach((y) => y.setAttribute('aria-checked', String(y.dataset.dk === kind)));
    }));
  }

  // One delegated handler for both pages: rows open, "Neues Dokument" writes one.
  function wire(refresh) {
    document.addEventListener('click', (e) => {
      const r = e.target.closest('[data-doc]');
      if (r) { open(r.dataset.doc, refresh); return; }
      if (e.target.closest('[data-new-doc]')) edit(null, (x) => { refresh(); open(x.id, refresh); });
    });
  }

  window.Dokumente = { sectionHTML, renderAll, wire };
})();
