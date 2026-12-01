'use strict';
/* Redaktion mode, everything below the ticket deck: all published polls in one list (finished at the top,
   running at the bottom, x/y participation; a tap opens the results), the drafts page, contributions and
   the admin tools. Polls themselves live in polls.js. */
(function () {
  const { ICONS } = window.P;
  const Pl = window.Polls;
  const S = (inner, size, extra = '') =>
    `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" ${extra}>${inner}</svg>`;
  const I = {
    chevR: S('<path d="m9.5 6 6 6-6 6"/>', 14, 'stroke-width="2.6"'),
    people: S('<circle cx="9" cy="8.5" r="3.25"/><path d="M3 18.75c.8-3 3.1-4.6 6-4.6s5.2 1.6 6 4.6"/><path d="M15.5 5.6a3 3 0 0 1 0 5.8M17.5 14.4c1.7.5 3 1.9 3.5 4.1"/>', 22, 'stroke-width="1.8"'),
    mail: S('<rect x="3.5" y="5.5" width="17" height="13" rx="2.5"/><path d="m4.5 7.5 7.5 5.5 7.5-5.5"/>', 22, 'stroke-width="1.8"'),
    log: S('<circle cx="12" cy="12" r="8.25"/><path d="M12 7.5V12l3 1.8"/>', 22, 'stroke-width="1.8"'),
    draft: S('<path d="M14.5 5.5 18.5 9.5M4.5 19.5l1-4.2L15.8 5a1.9 1.9 0 0 1 2.7 0l.5.5a1.9 1.9 0 0 1 0 2.7L8.7 18.5z"/>', 22, 'stroke-width="1.8"'),
    plus: S('<path d="M12 5.5v13M5.5 12h13"/>', 15, 'stroke-width="2.4"'),
    card: ICONS.steckbrief,
    tag: S('<path d="M4 12.6V5.5A1.5 1.5 0 0 1 5.5 4h7.1a1.5 1.5 0 0 1 1.06.44l6 6a1.5 1.5 0 0 1 0 2.12l-7.1 7.1a1.5 1.5 0 0 1-2.12 0l-6-6A1.5 1.5 0 0 1 4 12.6z"/><circle cx="8.5" cy="8.5" r="1.4"/>', 22, 'stroke-width="1.8"'),
  };

  const navRow = (icon, label, value, href = '#') => `
    <a class="irow vrow" href="${href}"${href === '#' ? ' data-dead' : ''}><span class="picon">${icon}</span><span class="v-label">${label}</span>${value}${I.chevR}</a>`;

  let draftsHref = './entwuerfe.html';
  const pollsHTML = () => `
    <div class="ig">${Pl.published().map(Pl.pollRow).join('')}</div>
    <div class="ig after-list">${navRow(I.draft, 'Entwürfe', `<span class="nav-val">${Pl.drafts().length}</span>`, draftsHref)}</div>`;

  // Everything below the deck. href: the drafts page (with a way back to this mode).
  function sectionsHTML(href) {
    draftsHref = href;
    return `
      <section class="sec">
        <div class="sec-head"><h2 class="section-title">Umfragen</h2>
          <button class="icon-btn" type="button" data-new-poll aria-label="Neue Umfrage">${ICONS.plus}</button></div>
        <div data-polls>${pollsHTML()}</div>
      </section>
      ${window.Dokumente ? window.Dokumente.sectionHTML() : ''}
      <section class="sec">
        <div class="sec-head"><h2 class="section-title">Beiträge</h2></div>
        ${window.Beitraege.tilesHTML('redaktion')}
        ${window.Beitraege.steckbriefRowHTML('redaktion')}
      </section>
      <section class="sec">
        <div class="sec-head"><h2 class="section-title">Verwaltung</h2></div>
        <div class="ig">
          ${navRow(I.people, 'Personen', window.D.ACCOUNTS.some((x) => !x.admitted) ? `<span class="nav-val badge-val">${window.D.ACCOUNTS.filter((x) => !x.admitted).length} warten</span>` : '', window.Page.link('./personen.html'))}
          ${navRow(I.mail, 'E-Mail', `<span class="nav-val">${window.D.EMAIL.used + window.D.EMAIL.reserved} von ${window.D.EMAIL.settings.daily} heute</span>`, window.Page.link('./email.html'))}
          ${navRow(I.log, 'Protokoll', window.D.SYSTEM.backupStale ? '<span class="nav-val badge-val">Sicherung prüfen</span>' : '', window.Page.link('./protokoll.html'))}
          ${navRow(I.tag, 'Bereiche', `<span class="nav-val">${window.D.AREAS.length}</span>`, window.Page.link('./bereiche.html'))}
        </div>
      </section>`;
  }

  function renderDrafts(host) {
    const list = Pl.drafts();
    host.innerHTML = list.length
      ? `<section class="sec"><div class="ig">${list.map(Pl.draftRow).join('')}</div>
          <p class="sec-foot">Entwürfe und verborgene Umfragen sieht nur die Redaktion.</p></section>`
      : `<section class="sec">${window.P.emptyNote('pencil', 'Keine Entwürfe.')}</section>`;
  }

  // One delegated handler for both the mode and the drafts page. Anything that changes a poll repaints both lists.
  function wire(draftsHost) {
    const refresh = () => {
      const polls = document.querySelector('[data-polls]');
      if (polls) polls.innerHTML = pollsHTML();
      if (draftsHost) renderDrafts(draftsHost);
    };
    if (window.Dokumente) window.Dokumente.wire(() => {
      const sec = document.querySelector('[data-docs]');
      if (sec) sec.outerHTML = window.Dokumente.sectionHTML();
    });
    document.addEventListener('click', (e) => {
      const pr = e.target.closest('[data-poll]');
      if (pr) { Pl.open(pr.dataset.poll, refresh); return; }
      if (e.target.closest('[data-new-poll]')) { Pl.openEditor(null, refresh); return; }
      if (e.target.closest('[data-dead]')) e.preventDefault();
    });
  }

  window.Redaktion = { sectionsHTML, renderDrafts, wire, I };
})();
