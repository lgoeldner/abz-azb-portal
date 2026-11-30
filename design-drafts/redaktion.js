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
  };

  const tiles = () => `
    <div class="tiles">${[
      ['Fotos', 'photo', 'var(--blue)', 128],
      ['Zitate', 'quote', 'var(--orange)', 46],
      ['Erinnerungen', 'sparkle', 'var(--purple)', 31],
      ['Ideen', 'bulb', 'var(--green)', 12],
    ].map(([label, icon, color, n]) => `
      <button class="tile" type="button">
        <span class="tile-icon" style="--c:${color}">${ICONS[icon]}</span>
        <span class="tile-count">${n}</span>
        <span class="tile-label">${label}</span>
      </button>`).join('')}
    </div>`;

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
      <section class="rd-sec">
        <div class="rd-head"><h2 class="section-title">Umfragen</h2>
          <button class="small-btn head-btn" type="button" data-new-poll>${I.plus}Neue Umfrage</button></div>
        <div data-polls>${pollsHTML()}</div>
      </section>
      <section class="rd-sec">
        <div class="rd-head"><h2 class="section-title">Beiträge</h2></div>
        ${tiles()}
      </section>
      <section class="rd-sec">
        <div class="rd-head"><h2 class="section-title">Verwaltung</h2></div>
        <div class="ig">
          ${navRow(I.people, 'Personen', '<span class="nav-val">2 warten auf Freigabe</span>')}
          ${navRow(I.mail, 'E-Mail', '<span class="nav-val">34 von 100 heute</span>')}
          ${navRow(I.log, 'Protokoll', '')}
        </div>
      </section>`;
  }

  function renderDrafts(host) {
    const list = Pl.drafts();
    host.innerHTML = list.length
      ? `<section class="rd-sec"><div class="ig">${list.map(Pl.draftRow).join('')}</div>
          <p class="rd-foot">Entwürfe und verborgene Umfragen sieht nur die Redaktion.</p></section>`
      : '<section class="rd-sec"><p class="rd-foot">Keine Entwürfe.</p></section>';
  }

  // One delegated handler for both the mode and the drafts page. Anything that changes a poll repaints both lists.
  function wire(draftsHost) {
    const refresh = () => {
      const polls = document.querySelector('[data-polls]');
      if (polls) polls.innerHTML = pollsHTML();
      if (draftsHost) renderDrafts(draftsHost);
    };
    document.addEventListener('click', (e) => {
      const pr = e.target.closest('[data-poll]');
      if (pr) { Pl.open(pr.dataset.poll, refresh); return; }
      if (e.target.closest('[data-new-poll]')) { Pl.openEditor(null, refresh); return; }
      if (e.target.closest('[data-dead]')) e.preventDefault();
    });
  }

  window.Redaktion = { sectionsHTML, renderDrafts, wire, I };
})();
