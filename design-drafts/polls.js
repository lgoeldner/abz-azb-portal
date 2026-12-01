'use strict';
/* Redaktion: polls. The list rows, the results (bar chart or word cloud) with what can be done to a running
   poll (⋯), and the editor drafts and new polls open in. Data: data.js (D.POLLS). */
(function () {
  const { ICONS, UI } = window.P;
  const S = (inner, size, extra = '') =>
    `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" ${extra}>${inner}</svg>`;
  const I = {
    chevR: S('<path d="m9.5 6 6 6-6 6"/>', 14, 'stroke-width="2.6"'),
    person: S('<circle cx="12" cy="8" r="3.75"/><path d="M5 19.5c.9-3.4 3.6-5.25 7-5.25s6.1 1.85 7 5.25"/>', 22, 'stroke-width="1.8"'),
    list: S('<path d="M9.5 7h10M9.5 12h10M9.5 17h10"/><circle cx="5" cy="7" r=".9" fill="currentColor"/><circle cx="5" cy="12" r=".9" fill="currentColor"/><circle cx="5" cy="17" r=".9" fill="currentColor"/>', 22, 'stroke-width="1.8"'),
    words: S('<path d="M4.5 18.5 9 5.5l4.5 13M6.2 13.8h5.6"/><path d="M15.5 18.5V11M15.5 14.5c0-2 1.3-3.5 3-3.5"/>', 22, 'stroke-width="1.8"'),
    hide: S('<path d="M3.5 12s3-6 8.5-6c1.6 0 3 .5 4.2 1.2M20.5 12s-3 6-8.5 6c-1.6 0-3-.5-4.2-1.2"/><path d="M4.5 4.5l15 15"/>', 20, 'stroke-width="1.8"'),
    pencil: S('<path d="M14.5 5.5 18.5 9.5M4.5 19.5l1-4.2L15.8 5a1.9 1.9 0 0 1 2.7 0l.5.5a1.9 1.9 0 0 1 0 2.7L8.7 18.5z"/>', 20, 'stroke-width="1.8"'),
    eye: S('<path d="M3 12s3.2-6 9-6 9 6 9 6-3.2 6-9 6-9-6-9-6z"/><circle cx="12" cy="12" r="2.6"/>', 20, 'stroke-width="1.8"'),
    minus: `<svg width="22" height="22" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="var(--red)"/><path d="M7.5 12h9" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/></svg>`,
    plusFill: `<svg width="22" height="22" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="var(--blue)"/><path d="M12 7.5v9M7.5 12h9" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/></svg>`,
    check: S('<path d="M5.3 12.2 9.8 16.6 18.7 7"/>', 18, 'stroke-width="2.6"'),
    search: S('<circle cx="10.75" cy="10.75" r="6.25"/><path d="m15.5 15.5 4.25 4.25"/>', 17, 'stroke-width="2.2"'),
    chevs: S('<path d="m8 9.5 4-4 4 4M8 14.5l4 4 4-4"/>', 14, 'stroke-width="2.4"'),
  };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const KINDS = {
    person: { label: 'Personenwahl', short: 'Personen', icon: I.person },
    proposal: { label: 'Vorschlagswahl', short: 'Vorschläge', icon: I.list },
    words: { label: 'Wortwolke', short: 'Wörter', icon: I.words },
  };
  const ME_ADMIN = window.D.byId.me.role === 'admin';

  /* ─────────── Dates (today is fixed for the placeholder data) ─────────── */
  const TODAY = new Date(2026, 10, 30);
  const dayMs = 864e5;
  const dateOf = (days) => new Date(TODAY.getTime() + days * dayMs);
  const fmtDate = (d) => d.toLocaleDateString('de-DE', { day: 'numeric', month: 'short' });
  const isoDate = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const daysUntil = (iso) => Math.round((new Date(`${iso}T00:00`) - TODAY) / dayMs);
  function when(p) {
    if (p.status === 'draft') return p.openedBefore ? 'Verborgen, Ergebnisse bleiben' : `bearbeitet ${p.edited || 'gerade eben'}`;
    if (p.end == null) return p.status === 'closed' ? `Beendet am ${p.date || fmtDate(TODAY)}` : 'Läuft, bis ihr sie beendet';
    if (p.status === 'closed' || p.end < 0) return `Beendet am ${p.date || fmtDate(dateOf(p.end))}`;
    return p.end === 0 ? 'Endet heute' : p.end === 1 ? 'Endet morgen' : `Noch ${p.end} Tage`;
  }
  const isOpen = (p) => p.status === 'open' && (p.end == null || p.end >= 0);

  /* ─────────── Results ─────────── */
  // Effective rows of a poll: [{ label, n }] in the order they are shown.
  function rows(p) {
    if (p.kind === 'proposal') return p.options.map((label, i) => ({ label, n: (p.results || [])[i] || 0 }));
    if (p.kind === 'person') return [...(p.results || [])].map(([id, n]) => ({ label: window.D.byId[id].name, n })).sort((a, b) => b.n - a.n || a.label.localeCompare(b.label, 'de'));
    return wordTally(p);
  }
  // Word portraits: originals can be renamed (matching labels merge) or hidden; neither touches the original.
  function words(p) {
    if (!p.words) p.words = (p.results || []).map(([w, n], i) => ({ id: `w${i}`, w, label: w, n, excluded: false }));
    return p.words;
  }
  function wordTally(p) {
    const m = new Map();
    words(p).filter((x) => !x.excluded).forEach((x) => m.set(x.label, (m.get(x.label) || 0) + x.n));
    return [...m].map(([label, n]) => ({ label, n })).sort((a, b) => b.n - a.n || a.label.localeCompare(b.label, 'de'));
  }
  function leader(p) {
    const r = rows(p).filter((x) => x.n > 0).sort((a, b) => b.n - a.n)[0];
    if (!r) return 'Noch keine Stimmen';
    return `${p.status === 'closed' || (p.end != null && p.end < 0) ? 'Gewonnen' : 'Vorne'}: ${p.kind === 'words' ? `„${r.label}“` : r.label}`;
  }

  // Bars like a messenger poll: label, count, a bar for the share of voters. The leader is blue, the rest grey.
  function barsHTML(p) {
    const r = rows(p);
    const top = Math.max(...r.map((x) => x.n), 0);
    const voters = Math.max(p.voted, 1);
    return `<div class="grp bars">${r.map((x) => `
      <div class="bar-row${x.n && x.n === top ? ' lead' : ''}">
        <div class="bar-top"><span class="bar-label">${esc(x.label)}</span><span class="bar-n">${x.n}</span></div>
        <div class="bar-track"><i class="bar-fill" style="--w:${Math.round((x.n / voters) * 1000) / 10}%"></i></div>
      </div>`).join('')}
    </div>`;
  }

  // Word cloud: biggest word in the middle, the rest placed outward on a spiral without overlapping.
  function drawCloud(host, p) {
    const list = wordTally(p);
    host.innerHTML = '';
    if (!list.length) { host.innerHTML = '<p class="cloud-empty">Noch keine Wörter</p>'; return; }
    const max = list[0].n;
    const min = list[list.length - 1].n;
    const W = host.clientWidth;
    const H = host.clientHeight;
    const placed = [];
    const hit = (a) => placed.some((b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y);
    list.forEach((x, i) => {
      const t = max === min ? 1 : (x.n - min) / (max - min);
      const el = document.createElement('span');
      el.className = `cloud-w${i === 0 ? ' top' : t > 0.45 ? ' mid' : ''}`;
      el.textContent = x.label;
      el.style.fontSize = `${Math.round(15 + t * t * 31 + (i === 0 ? 4 : 0))}px`;
      el.title = `${x.label}: ${x.n}`;
      host.append(el);
      const w = el.offsetWidth + 10;
      const h = el.offsetHeight + 2;
      for (let s = 0; s < 2400; s++) {
        const a = s * 0.21;
        const r = 2.2 * a;
        const box = { x: W / 2 + r * Math.cos(a) * 1.6 - w / 2, y: H / 2 + r * Math.sin(a) - h / 2, w, h };
        if (box.x < 0 || box.y < 0 || box.x + w > W || box.y + h > H || hit(box)) continue;
        placed.push(box);
        el.style.left = `${box.x + 5}px`;
        el.style.top = `${box.y + 1}px`;
        return;
      }
      el.remove(); // no room left: the list below still has it
    });
  }

  function wordRowsHTML(p) {
    return `<div class="grp">${words(p).map((x) => `
      <button type="button" class="row w-row${x.excluded ? ' off' : ''}" data-word="${x.id}">
        <span class="w-word">${esc(x.w)}${x.label !== x.w ? `<span class="w-as">→ ${esc(x.label)}</span>` : ''}</span>
        <span class="w-n">${x.excluded ? 'Ausgeblendet' : x.n}</span>
      </button>`).join('')}</div>
      <p class="f-note">Umbenennen fasst gleiche Wörter zusammen, Ausblenden nimmt ein Wort aus der Wolke. Was jemand eingegeben hat, bleibt unverändert.</p>`;
  }

  // A poll's page: the results, then what can be done to it. A hidden poll also offers "Wieder zeigen".
  function openResults(p, onChange) {
    const subline = () => `${p.voted} von ${window.D.ELIGIBLE} haben abgestimmt · ${when(p)}`;
    UI.push({
      title: p.name,
      sub: subline(),
      render(host, page) {
        const multi = p.max > 1 ? ` · bis zu ${p.max} ${p.kind === 'words' ? 'Wörter' : 'Antworten'} pro Person` : '';
        host.innerHTML = `<div class="pstack">
          ${p.kind === 'words' ? '<div class="grp cloud-box"><div class="cloud"></div></div><h4 class="sub-head">Alle Wörter</h4><div data-words></div>' : barsHTML(p)}
          <p class="f-note">${KINDS[p.kind].label}${multi}. Die Ergebnisse sieht nur die Redaktion.</p>
          <div data-acts></div>
        </div>`;
        const paintWords = () => {
          if (p.kind !== 'words') return;
          drawCloud(host.querySelector('.cloud'), p);
          const w = host.querySelector('[data-words]');
          w.innerHTML = wordRowsHTML(p);
          w.querySelectorAll('[data-word]').forEach((b) => b.addEventListener('click', () => wordMenu(p, b, paintWords)));
        };
        requestAnimationFrame(() => {
          host.querySelectorAll('.bar-fill').forEach((b) => b.classList.add('grown'));
          paintWords();
        });
        const again = () => { onChange(); page.setTitle(p.name); page.setSub(subline()); page.repaint(); };
        const groups = pollActions(p, again, onChange);
        if (p.status === 'draft') {
          groups.unshift([{ label: 'Wieder zeigen', fn: () => {
            p.status = p.end != null && p.end < 0 ? 'closed' : 'open';
            p.openedBefore = false;
            again();
            UI.toast(`„${p.name}“ ist wieder sichtbar`);
          } }]);
          groups[1] = groups[1].filter((a) => a.label !== 'Verbergen' && a.label !== 'Jetzt beenden');
        }
        actionRows(host.querySelector('[data-acts]'), groups);
      },
    });
  }

  function wordMenu(p, el, repaint) {
    const x = words(p).find((w) => w.id === el.dataset.word);
    UI.popMenu(el, [
      { label: 'Umbenennen …', icon: I.pencil, fn: () => renameWord(p, x, repaint) },
      x.excluded
        ? { label: 'Wieder zeigen', icon: I.eye, fn: () => { x.excluded = false; repaint(); } }
        : { label: 'Ausblenden', icon: I.hide, fn: () => { x.excluded = true; repaint(); UI.toast(`„${x.w}“ ausgeblendet`, 'Rückgängig', () => { x.excluded = false; repaint(); }); } },
    ]);
  }
  function renameWord(p, x, repaint) {
    sheet({
      title: 'Wort umbenennen',
      cta: 'Sichern',
      body: `<div class="grp"><div class="row f-field"><input class="f-in" type="text" value="${esc(x.label)}" aria-label="Wort" autocomplete="off" spellcheck="false" /></div></div>
        <p class="f-note">Eingegeben wurde „${esc(x.w)}“. Heißt es dann wie ein anderes Wort, zählen beide zusammen.</p>`,
      onOk: (r) => {
        const v = r.querySelector('input').value.trim().toLowerCase();
        if (!v || /\s/.test(v)) { shake(r); return; }
        x.label = v;
        UI.closeModal();
        repaint();
      },
      focus: 'input',
    });
  }

  /* Actions at the bottom of a page, as grouped rows (like iOS): groups of { label, fn, detail?, nav?, destructive? }.
     Plain actions are blue, a row that opens a page shows its value and a chevron, deleting is red on its own. */
  function actionRows(host, groups) {
    const list = groups.filter((g) => g.length);
    host.innerHTML = list.map((g, gi) => `<div class="grp acts">${g.map((a, i) => `
      <button type="button" class="row f-row act${a.destructive ? ' danger' : ''}${a.nav || a.menu ? ' nav' : ''}" data-a="${gi}-${i}"${a.disabled ? ' disabled' : ''}>
        <span class="f-k">${esc(a.label)}</span>${a.detail != null ? `<span class="f-v">${esc(a.detail)}</span>` : ''}${a.nav ? I.chevR : a.menu ? I.chevs : ''}
      </button>`).join('')}</div>`).join('');
    list.forEach((g, gi) => g.forEach((a, i) => host.querySelector(`[data-a="${gi}-${i}"]`).addEventListener('click', (e) => a.fn(e))));
  }
  // What can be done to a poll that has been published.
  function pollActions(p, reopen, onChange) {
    const run = [];
    if (p.end != null) run.push({ label: 'Enddatum ändern', detail: `${fmtDate(dateOf(p.end))}, ${p.time || '18:00'}`, nav: true, fn: () => openEndDate(p, reopen) });
    if (isOpen(p)) run.push({ label: 'Jetzt beenden', fn: () => endNow(p, reopen) });
    run.push({ label: 'Verbergen', fn: () => hidePoll(p, onChange) });
    if (p.kind === 'words') run.push({ label: 'Wörter als CSV laden', fn: () => exportWords(p) });
    const admin = ME_ADMIN ? [
      { label: 'Verwaltet von', detail: managersLabel(p), nav: true, fn: () => pickManagers(p, reopen) },
      { label: 'Abstimmungsverlauf', nav: true, fn: () => openAudit(p) },
    ] : [];
    const del = ME_ADMIN ? [{ label: 'Umfrage löschen', destructive: true, fn: () => deletePoll(p, onChange) }] : [];
    return [run, admin, del];
  }
  const managersLabel = (p) => (p.managers && p.managers.length ? (p.managers.length === 1 ? window.D.byId[p.managers[0]].name : `${p.managers.length} Personen`) : 'Nur Admins');

  async function endNow(p, reopen) {
    const ok = await UI.confirm({ title: 'Umfrage jetzt beenden?', text: 'Danach kann niemand mehr abstimmen. Die Ergebnisse bleiben.', ok: 'Beenden' });
    if (!ok) return;
    p.status = 'closed';
    p.manual = true;
    p.date = fmtDate(TODAY);
    reopen();
    UI.toast(`„${p.name}“ ist beendet`);
  }
  async function hidePoll(p, onChange) {
    const ok = await UI.confirm({ title: 'Umfrage verbergen?', text: 'Schüler sehen sie nicht mehr. Stimmen und Ergebnisse bleiben erhalten; unter Entwürfe kannst du sie wieder zeigen.', ok: 'Verbergen' });
    if (!ok) return;
    p.status = 'draft';
    p.openedBefore = true;
    UI.pop();
    onChange();
    UI.toast(`„${p.name}“ ist verborgen`);
  }
  async function deletePoll(p, onChange) {
    const ok = await UI.confirm({ title: 'Umfrage löschen?', text: 'Alle Stimmen und der Abstimmungsverlauf werden endgültig gelöscht. Das lässt sich nicht rückgängig machen.', ok: 'Löschen', destructive: true });
    if (!ok) return;
    window.D.POLLS.splice(window.D.POLLS.indexOf(p), 1);
    UI.pop();
    onChange();
    UI.toast(`„${p.name}“ ist gelöscht`);
  }
  function exportWords(p) {
    const cell = (v) => { const s = String(v); return /^[=+\-@]/.test(s) ? `'${s}` : s; }; // no formulas in a spreadsheet
    const csv = ['Wort;Anzahl', ...wordTally(p).map((x) => `${cell(x.label)};${x.n}`)].join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
    a.download = 'woerter.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  // Enddatum: date and time. A poll that ended by its date runs again if the new date is in the future.
  function openEndDate(p, reopen) {
    const d = dateOf(p.end || 0);
    sheet({
      title: 'Enddatum ändern',
      cta: 'Sichern',
      ready: true,
      body: `<div class="grp">
          <div class="row f-row"><span class="f-k">Datum</span>${window.P.pill('date', isoDate(d), `min="${isoDate(TODAY)}" data-d`)}</div>
          <div class="row f-row"><span class="f-k">Uhrzeit</span>${window.P.pill('time', p.time || '18:00', 'data-t')}</div>
        </div>
        <p class="f-note">${p.status === 'closed' && p.manual ? 'Die Umfrage wurde von Hand beendet und bleibt beendet.' : 'Liegt das neue Datum in der Zukunft, läuft eine abgelaufene Umfrage wieder.'} Antworten und Ergebnisse bleiben erhalten.</p>`,
      onOk: (r) => {
        const days = daysUntil(r.querySelector('[data-d]').value);
        if (days < 0) { shake(r); return; }
        p.end = days;
        p.time = r.querySelector('[data-t]').value;
        p.date = fmtDate(dateOf(days));
        if (p.status === 'closed' && !p.manual) p.status = 'open';
        UI.closeModal();
        reopen();
        UI.toast(`Endet jetzt am ${fmtDate(dateOf(days))}, ${p.time} Uhr`);
      },
    });
    window.P.wirePills(document.querySelector('.edit-card:last-child'));
  }

  // Who may edit this poll besides admins (manager grants). Admins only.
  function pickManagers(p, reopen) {
    const team = window.D.TEAM.filter((x) => x.role === 'manager');
    peoplePicker({
      title: 'Verwaltet von',
      note: 'Admins können jede Umfrage bearbeiten. Hier kommen weitere aus der Redaktion dazu.',
      people: team,
      selected: new Set(p.managers || []),
      cta: 'Sichern',
      onDone: (set) => { p.managers = [...set]; reopen(); },
    });
  }

  // Named ballot history. Admins only; nobody else ever sees who voted for what.
  function openAudit(p) {
    const voters = window.D.PEOPLE.slice(0, p.voted);
    const tokens = [];
    rows(p).forEach((x) => { for (let i = 0; i < x.n; i++) tokens.push(x.label); });
    const picks = voters.map(() => []);
    tokens.forEach((tk, i) => {
      for (let k = 0; k < voters.length; k++) {
        const v = (i + k) % voters.length;
        if (picks[v].length < p.max && !picks[v].includes(tk)) { picks[v].push(tk); return; }
      }
    });
    UI.push({
      title: 'Abstimmungsverlauf',
      sub: p.name,
      render(host) {
        host.innerHTML = `<div class="pstack">
          <div class="grp">${voters.map((v, i) => `
            <div class="row f-row audit-row"><span class="f-k">${esc(v.name)}</span><span class="f-v">${esc(picks[i].join(', ') || '–')}</span></div>`).join('')}
          </div>
          <p class="f-note">Nur Admins sehen, wer was gewählt hat. Jede Änderung einer Stimme steht hier mit Zeitpunkt.</p>
        </div>`;
      },
    });
  }

  /* ─────────── Shared sheet + people picker ─────────── */
  const { sheet, shake } = UI;
  const av = (x) => `<span class="av">${x.name.split(' ').map((w) => w[0]).join('')}</span>`;
  // A searchable list of people to tick (search appears from ten people on).
  function peoplePicker({ title, note, people, selected, cta, onDone }) {
    const sel = new Set(selected);
    const root = sheet({
      title,
      cta,
      tall: true,
      body: `${people.length >= 10 ? `<label class="f-search">${I.search}<input type="search" placeholder="Suchen" aria-label="Suchen" autocomplete="off" /></label>` : ''}
        <div class="scroll-fade sheet-scroll"><div class="grp f-pick">${people.map((x) => `
          <button type="button" class="row f-person" data-p="${x.id}">${av(x)}<span class="f-person-n">${esc(x.name)}</span><span class="f-check">${I.check}</span></button>`).join('')}
        </div>${note ? `<p class="f-note">${esc(note)}</p>` : ''}</div>`,
      onOk: () => { UI.closeModal(); onDone(sel); },
    });
    const fade = window.P.scrollFade(root.querySelector('.sheet-scroll'));
    const paint = () => root.querySelectorAll('[data-p]').forEach((b) => b.classList.toggle('sel', sel.has(b.dataset.p)));
    root.querySelectorAll('[data-p]').forEach((b) => b.addEventListener('click', () => { const k = b.dataset.p; sel.has(k) ? sel.delete(k) : sel.add(k); paint(); }));
    const q = root.querySelector('.f-search input');
    if (q) q.addEventListener('input', () => {
      const v = q.value.trim().toLowerCase();
      root.querySelectorAll('[data-p]').forEach((b) => { b.hidden = !!v && !b.textContent.toLowerCase().includes(v); });
      fade();
    });
    paint();
  }

  /* ─────────── Editor: new polls and drafts ─────────── */
  /* One editor for every Sammlung. family 'ballot' (polls) or 'contribution' (Fotos, Zitate, Erinnerungen,
     Ideen; the Steckbrief keeps its kind). New and draft: Sichern + Veröffentlichen. A published contribution
     Sammlung: the end date and repeatability stay as created.
     inline: a host element on a page (a Sammlung's settings). No sheet and no button: every change is
     saved as it happens (text after a short pause), onChange(p) is told. */
  const CKINDS = { photo: { short: 'Fotos' }, quote: { short: 'Zitate' }, memory: { short: 'Erinnerungen' }, idea: { short: 'Ideen' } };
  function openEditor(p, onChange, { family = 'ballot', kind, inline = null } = {}) {
    const isNew = !p;
    const contrib = family === 'contribution';
    const store = contrib ? window.D.COLLECTIONS : window.D.POLLS;
    const live = !!p && p.status !== 'draft';
    const fixed = contrib && live; // deadline and repeatability are fixed once a contribution Sammlung is out
    const f = p ? {
      name: p.name, desc: p.desc || '', kind: p.kind, options: [...(p.options || [])], allPeople: p.allPeople !== false,
      people: new Set(p.people || []), selfVote: !!p.selfVote, max: p.max || 1, bounded: p.end != null,
      date: isoDate(dateOf(p.end != null ? Math.max(p.end, 1) : 14)), time: p.time || '18:00', reminders: !!p.reminders, repeatable: !!p.repeatable,
      managers: new Set(p.managers || []),
    } : {
      name: '', desc: '', kind: contrib ? kind || 'photo' : 'proposal', options: ['', ''], allPeople: true, people: new Set(), selfVote: false, max: 1,
      bounded: !contrib, date: isoDate(dateOf(14)), time: '18:00', reminders: false, repeatable: contrib, managers: new Set(),
    };
    const noun = contrib ? 'Sammlung' : 'Umfrage';
    if (inline) inline.innerHTML = '<div class="pstack flat pe"></div>';
    const root = inline || sheet({
      title: isNew ? `Neue ${noun}` : live ? `${noun} bearbeiten` : 'Entwurf',
      cta: live ? 'Sichern' : 'Veröffentlichen',
      ready: false,
      tall: true,
      foot: live ? '' : '<button type="button" class="card-cta secondary" data-save>Sichern</button>',
      body: '<div class="scroll-fade sheet-scroll pe"></div>',
      onOk: () => (live ? save() : publish()),
    });
    const deleteDraft = async () => {
      if (!(await UI.confirm({ title: 'Entwurf löschen?', text: `„${p.name}“ wird endgültig gelöscht.`, ok: 'Löschen', destructive: true }))) return;
      window.D.POLLS.splice(window.D.POLLS.indexOf(p), 1);
      UI.closeAllModals();
      onChange();
      UI.toast('Entwurf gelöscht');
    };
    const host = root.querySelector('.pe');
    const fade = inline ? () => {} : window.P.scrollFade(host);
    const people = window.D.PEOPLE;
    // On a page: save each change as it happens, once the first paint is done
    let armed = false;
    let saveT = 0;
    const autosave = (wait) => {
      if (!armed) return;
      clearTimeout(saveT);
      saveT = setTimeout(() => { if (!f.name.trim()) return; commit(p.status); onChange(p); }, wait);
    };
    // Polls: three kinds as a segmented control. Sammlungen: four, too long for one, so a row with a menu.
    const segHTML = () => (contrib
      ? `<div class="grp acts"><button type="button" class="row f-row act nav" data-kind-menu${live || f.kind === 'steckbrief' ? ' disabled' : ''}><span class="f-k">Art</span><span class="f-v">${f.kind === 'steckbrief' ? 'Steckbrief' : CKINDS[f.kind].short}</span>${live || f.kind === 'steckbrief' ? '' : I.chevs}</button></div>`
      : `<div class="f-seg" role="radiogroup" aria-label="Art">${Object.entries(KINDS).map(([k, v]) => `
      <button type="button" role="radio" aria-checked="${f.kind === k}" data-kind="${k}">${v.short}</button>`).join('')}</div>`);
    const stepper = (label, value, min, maxV, key) => `
      <div class="row f-row"><span class="f-k">${label}</span>
        <span class="f-stepper"><button type="button" data-step="${key}" data-d="-1" aria-label="Weniger" ${value <= min ? 'disabled' : ''}>−</button><span class="f-step-n">${value}</span><button type="button" data-step="${key}" data-d="1" aria-label="Mehr" ${value >= maxV ? 'disabled' : ''}>+</button></span></div>`;
    const sw = (label, key, on, disabled) => `<div class="row f-row"><span class="f-k">${label}</span><button type="button" class="sw" role="switch" aria-checked="${on}" data-sw="${key}" aria-label="${label}"${disabled ? ' disabled' : ''}></button></div>`;
    const kindPart = () => {
      if (contrib) return '';
      if (f.kind === 'proposal') {
        return `<div class="grp f-opts">${f.options.map((o, i) => `
          <div class="row f-opt"><button type="button" class="f-opt-rm hit" data-rm="${i}" aria-label="Vorschlag entfernen">${I.minus}</button><input class="f-in" type="text" value="${esc(o)}" placeholder="Vorschlag ${i + 1}" data-opt="${i}" aria-label="Vorschlag ${i + 1}" /></div>`).join('')}
          <button type="button" class="row f-opt f-add" data-add>${I.plusFill}<span>Vorschlag hinzufügen</span></button>
        </div>
        <div class="grp">${stepper('Antworten', f.max, 1, Math.max(1, f.options.filter((o) => o.trim()).length), 'max')}</div>
        <p class="f-note">${f.max === 1 ? 'Jede Person wählt einen Vorschlag.' : `Jede Person wählt bis zu ${f.max} Vorschläge.`}</p>`;
      }
      if (f.kind === 'person') {
        const n = f.people.size;
        return `<div class="grp">
          ${sw('Ganzer Jahrgang', 'allPeople', f.allPeople)}
          ${f.allPeople ? '' : `<button type="button" class="row f-row" data-pick><span class="f-k">Zur Wahl</span><span class="f-v${n ? '' : ' none'}">${n ? `${n} Personen` : 'Auswählen'}</span>${I.chevR}</button>`}
          ${sw('Sich selbst wählen', 'selfVote', f.selfVote)}
          ${stepper('Stimmen', f.max, 1, 20, 'max')}
        </div>
        <p class="f-note">${f.allPeople ? 'Alle, die beim Veröffentlichen zum Jahrgang gehören, stehen zur Wahl.' : 'Nur die ausgewählten Personen stehen zur Wahl.'} ${f.max === 1 ? 'Jede Person hat eine Stimme.' : `Jede Person hat bis zu ${f.max} Stimmen.`}</p>`;
      }
      return `<div class="grp">${stepper('Wörter', f.max, 1, 10, 'max')}</div>
        <p class="f-note">Jede Person schreibt bis zu ${f.max} einzelne ${f.max === 1 ? 'Wort' : 'Wörter'}. Daraus wird eine Wortwolke.</p>`;
    };
    const paint = () => {
      const focused = document.activeElement && document.activeElement.closest('.pe') ? document.activeElement.dataset.opt || document.activeElement.dataset.fname : null;
      host.innerHTML = `
        <div class="grp">
          <div class="row f-field"><textarea class="f-in f-in-title" rows="1" placeholder="${contrib ? 'Name der Sammlung' : 'Frage'}" aria-label="${contrib ? 'Name' : 'Frage'}" data-fname="name">${esc(f.name)}</textarea></div>
          <div class="row f-field"><textarea class="f-in" rows="2" placeholder="Beschreibung (optional)" aria-label="Beschreibung" data-fname="desc">${esc(f.desc)}</textarea></div>
        </div>
        ${segHTML()}
        ${kindPart()}
        <div class="grp">
          ${sw('Enddatum', 'bounded', f.bounded, fixed)}
          ${f.bounded ? `<div class="row f-row"><span class="f-k">Endet am</span>${fixed ? `<span class="f-v">${fmtDate(new Date(`${f.date}T00:00`))}, ${f.time}</span>` : `<span class="f-dt">${window.P.pill('date', f.date, `min="${isoDate(TODAY)}" data-date aria-label="Datum"`)}${window.P.pill('time', f.time, 'data-time aria-label="Uhrzeit"')}</span>`}</div>` : ''}
          ${sw('Erinnerung per E-Mail', 'reminders', f.bounded && f.reminders, !f.bounded)}
        </div>
        <p class="f-note">${fixed ? 'Das Enddatum einer Sammlung lässt sich nach dem Anlegen nicht mehr ändern. ' : ''}${f.bounded ? `Wer noch ${contrib ? 'nichts eingereicht' : 'nicht abgestimmt'} hat, bekommt vor dem Ende eine E-Mail, höchstens eine am Tag.` : `Ohne Enddatum läuft die ${noun}, bis ihr sie ${contrib ? 'schließt' : 'beendet'}. Erinnerungen gibt es dann nicht.`}</p>
        ${f.kind === 'steckbrief' ? '' : `<div class="grp">${sw(contrib ? 'Mehrere Beiträge pro Person' : 'Mehrmals abstimmen', 'repeatable', f.repeatable, !isNew)}</div>
        <p class="f-note">${contrib ? (f.repeatable ? 'Jede Person kann beliebig viel einreichen.' : 'Jede Person reicht genau einen Beitrag ein und kann ihn bis zum Schluss ändern.') : (f.repeatable ? 'Jede Abgabe zählt einzeln, man kann beliebig oft abstimmen.' : 'Jede Person hat eine Stimme und kann sie ändern, solange die Umfrage läuft.')} Lässt sich nach dem Anlegen nicht mehr ändern.</p>`}
        ${ME_ADMIN ? `<button type="button" class="row f-row act nav" data-managers><span class="f-k">Verwaltet von</span><span class="f-v">${esc(managersLabel({ managers: [...f.managers] }))}</span>${I.chevR}</button>` : ''}
        ${!isNew && !live && !contrib && ME_ADMIN ? '<div data-del></div>' : ''}`;
      wire();
      const mg = host.querySelector('[data-managers]');
      if (mg) {
        mg.outerHTML = `<div class="grp acts">${mg.outerHTML}</div>`;
        host.querySelector('[data-managers]').addEventListener('click', () => peoplePicker({
          title: 'Verwaltet von', note: `Admins können jede ${noun} bearbeiten. Hier kommen weitere aus der Redaktion dazu.`,
          people: window.D.TEAM.filter((x) => x.role === 'manager'), selected: f.managers, cta: 'Fertig',
          onDone: (set) => { f.managers = set; paint(); },
        }));
      }
      const del = host.querySelector('[data-del]');
      if (del) actionRows(del, [[{ label: 'Entwurf löschen', destructive: true, fn: deleteDraft }]]);
      window.P.wirePills(host);
      if (focused != null) {
        const el = host.querySelector(`[data-opt="${focused}"], [data-fname="${focused}"]`);
        if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
      }
      grow();
      validate();
      requestAnimationFrame(fade);
    };
    const grow = () => host.querySelectorAll('textarea').forEach((t) => { t.style.height = 'auto'; t.style.height = `${t.scrollHeight}px`; });
    const valid = () => {
      if (!f.name.trim()) return false;
      if (f.kind === 'proposal') {
        const o = f.options.map((x) => x.trim()).filter(Boolean);
        if (o.length < 2 || new Set(o.map((x) => x.toLowerCase())).size !== o.length) return false;
      }
      if (f.kind === 'person' && !f.allPeople && f.people.size < 2) return false;
      if (f.bounded && daysUntil(f.date) < 0) return false;
      return true;
    };
    const validate = () => {
      if (inline) { autosave(document.activeElement && document.activeElement.matches('.pe textarea') ? 600 : 0); return; }
      root.querySelector('[data-ok]').classList.toggle('off', !valid());
      const sv = root.querySelector('[data-save]');
      if (sv) sv.classList.toggle('off', !f.name.trim());
    };
    function wire() {
      host.querySelectorAll('[data-fname]').forEach((t) => t.addEventListener('input', () => { f[t.dataset.fname] = t.value; grow(); validate(); }));
      // On a page the name cannot be left empty: leaving the field brings the saved one back
      if (inline) host.querySelector('[data-fname="name"]').addEventListener('blur', (e) => {
        if (f.name.trim()) return;
        f.name = p.name; e.target.value = p.name; grow(); shake(e.target.closest('.grp'));
      });
      host.querySelectorAll('[data-kind]').forEach((b) => b.addEventListener('click', () => {
        if (f.kind === b.dataset.kind) return;
        f.kind = b.dataset.kind;
        if (!contrib) f.max = f.kind === 'words' ? 3 : 1;
        paint();
      }));
      const km = host.querySelector('[data-kind-menu]:not([disabled])');
      if (km) km.addEventListener('click', () => UI.popMenu(km, Object.entries(CKINDS).map(([k, v]) => ({ label: v.short, checked: f.kind === k, fn: () => { f.kind = k; paint(); } }))));
      host.querySelectorAll('[data-opt]').forEach((t) => t.addEventListener('input', () => { f.options[Number(t.dataset.opt)] = t.value; validate(); }));
      host.querySelectorAll('[data-opt]').forEach((t) => t.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        const i = Number(t.dataset.opt);
        if (i === f.options.length - 1) { f.options.push(''); paint(); host.querySelector(`[data-opt="${i + 1}"]`).focus(); } else host.querySelector(`[data-opt="${i + 1}"]`).focus();
      }));
      host.querySelectorAll('[data-rm]').forEach((b) => b.addEventListener('click', () => { f.options.splice(Number(b.dataset.rm), 1); if (f.options.length < 2) f.options.push(''); f.max = Math.min(f.max, Math.max(1, f.options.length)); paint(); }));
      const add = host.querySelector('[data-add]');
      if (add) add.addEventListener('click', () => { f.options.push(''); paint(); host.querySelector(`[data-opt="${f.options.length - 1}"]`).focus(); });
      host.querySelectorAll('[data-step]').forEach((b) => b.addEventListener('click', () => { f.max += Number(b.dataset.d); paint(); }));
      host.querySelectorAll('[data-sw]').forEach((b) => b.addEventListener('click', () => {
        if (b.disabled) return;
        const k = b.dataset.sw;
        f[k] = !(k === 'reminders' ? f.bounded && f.reminders : f[k]);
        paint();
      }));
      const pick = host.querySelector('[data-pick]');
      if (pick) pick.addEventListener('click', () => peoplePicker({
        title: 'Zur Wahl', note: 'Nur diese Personen stehen zur Wahl.', people, selected: f.people, cta: 'Fertig',
        onDone: (set) => { f.people = set; paint(); },
      }));
      const dt = host.querySelector('[data-date]');
      if (dt) dt.addEventListener('change', () => { f.date = dt.value; validate(); });
      host.querySelectorAll('[data-sw]').forEach((b) => { if (b.disabled) b.closest('.f-row').classList.add('locked'); });
      const tm = host.querySelector('[data-time]');
      if (tm) tm.addEventListener('change', () => { f.time = tm.value; });
    }
    const commit = (status) => {
      const fields = {
        name: f.name.trim(), desc: f.desc.trim(), kind: f.kind, max: f.max, end: f.bounded ? daysUntil(f.date) : null, time: f.time,
        reminders: f.bounded && f.reminders, repeatable: f.repeatable, status, edited: 'gerade eben',
        options: f.kind === 'proposal' ? f.options.map((x) => x.trim()).filter(Boolean) : [],
        allPeople: f.allPeople, people: [...f.people], selfVote: f.selfVote, managers: [...f.managers],
      };
      if (contrib) { delete fields.options; delete fields.max; delete fields.allPeople; delete fields.people; delete fields.selfVote; }
      if (fixed) { delete fields.end; delete fields.time; delete fields.repeatable; }
      if (p) Object.assign(p, fields);
      else { p = Object.assign({ id: `n${Date.now()}`, voted: 0, results: [] }, fields); store.push(p); }
      if (status === 'open' && !contrib) {
        p.results = f.kind === 'proposal' ? p.options.map(() => 0) : [];
        p.words = null;
      }
    };
    function publish() {
      if (!valid()) { shake(root); return; }
      commit('open');
      UI.closeAllModals();
      onChange();
      UI.toast(`${noun} veröffentlicht`);
    }
    function save() {
      if (!valid()) { shake(root); return; }
      commit(p.status);
      UI.closeAllModals();
      onChange();
      UI.toast('Änderungen gesichert');
    }
    if (!live && !inline) root.querySelector('[data-save]').addEventListener('click', () => {
      if (!f.name.trim()) { shake(root); host.querySelector('[data-fname="name"]').focus(); return; }
      commit('draft');
      UI.closeModal();
      onChange();
      UI.toast(isNew ? 'Unter Entwürfe gesichert' : 'Entwurf gesichert');
    });
    paint();
    armed = true;
    if (isNew) setTimeout(() => host.querySelector('[data-fname="name"]').focus(), 320);
  }

  /* ─────────── Rows ─────────── */
  const pollRow = (p) => `
    <button class="irow prow" type="button" data-poll="${p.id}">
      <span class="picon">${KINDS[p.kind].icon}</span>
      <span class="p-main">
        <span class="p-title">${esc(p.name)}</span>
        <span class="p-sub">${esc(when(p))} · ${esc(leader(p))}</span>
      </span>
      <span class="p-num" aria-label="${p.voted} von ${window.D.ELIGIBLE} haben abgestimmt">${p.voted}/${window.D.ELIGIBLE}</span>${I.chevR}
    </button>`;
  const draftRow = (p) => `
    <button class="irow prow" type="button" data-poll="${p.id}">
      <span class="picon">${KINDS[p.kind].icon}</span>
      <span class="p-main"><span class="p-title">${esc(p.name)}</span><span class="p-sub">${esc(KINDS[p.kind].label)} · ${esc(when(p))}</span></span>
      ${I.chevR}
    </button>`;
  // Published polls, finished first (by end date), then running ones; ongoing polls last.
  const published = () => window.D.POLLS.filter((p) => p.status !== 'draft')
    .sort((a, b) => (a.end == null) - (b.end == null) || (a.end ?? 0) - (b.end ?? 0));
  const drafts = () => window.D.POLLS.filter((p) => p.status === 'draft');
  // A tap on any poll row: drafts open in the editor, everything else (also hidden ones) in the results.
  function open(id, onChange) {
    const p = window.D.POLLS.find((x) => x.id === id);
    if (!p) return;
    if (p.status === 'draft' && !p.openedBefore) openEditor(p, onChange);
    else openResults(p, onChange);
  }
  window.Polls = { actionRows, KINDS, I, pollRow, draftRow, published, drafts, open, openEditor, peoplePicker, sheet, shake, esc, when, TODAY, isoDate, dateOf, fmtDate, daysUntil };
})();
