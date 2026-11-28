'use strict';
/* Tickets in the Redaktion mode.

   Two kinds of things need you, and they look and live apart (like Asana approvals, Teams Approvals or
   Linear's triage queue next to "my issues"):

     Zu prüfen       someone finished a ticket you wrote. The result is the main thing; you answer
                     ✓ Passt or ✎ Ändern lassen… (with a note). A list at the top, only when something waits.
     Deine Aufgaben  work someone gave you, in the carousel. One tick: Erledigt. If it came back, it is the
                     same card with the note on top and an orange "Änderungen gewünscht".

   Everything else (with someone else, finished) lives in the bar's Erledigt list. */
(function () {
  const { ICONS, UI } = window.P;
  const S = (inner, size = 20, extra = 'stroke-width="1.9"') =>
    `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" ${extra}>${inner}</svg>`;
  const I = {
    task: S('<circle cx="12" cy="12" r="8.25"/>'),
    redo: S('<path d="M9.5 14.75 4.75 10 9.5 5.25"/><path d="M4.75 10h9.5a5 5 0 0 1 0 10H12"/>'),
    review: S('<path d="M12 3.75 14 5.4l2.6-.2.7 2.5 2.3 1.2-.9 2.4.9 2.4-2.3 1.2-.7 2.5-2.6-.2-2 1.65-2-1.65-2.6.2-.7-2.5-2.3-1.2.9-2.4-.9-2.4 2.3-1.2.7-2.5 2.6.2z"/><path d="m9.1 12.1 2 1.9 3.8-4"/>'),
    wait: S('<circle cx="12" cy="12" r="8.25"/><path d="M12 7.5V12l3 1.8"/>'),
    done: S('<circle cx="12" cy="12" r="8.25"/><path d="m8.4 12.2 2.5 2.4 4.7-5"/>'),
    doc: S('<path d="M7.25 3.75h6.9l4.6 4.6v10.9a1.75 1.75 0 0 1-1.75 1.75H7.25A1.75 1.75 0 0 1 5.5 19.25V5.5a1.75 1.75 0 0 1 1.75-1.75z"/><path d="M14 4v4.5h4.5"/>', 20, 'stroke-width="1.8"'),
    chev: S('<path d="m9.5 6 6 6-6 6"/>', 12, 'stroke-width="2.8"'),
    chevs: S('<path d="m8 9.5 4-4 4 4M8 14.5l4 4 4-4"/>', 14, 'stroke-width="2.4"'),
    up: S('<path d="M12 18.5V6M6.5 11 12 5.5l5.5 5.5"/>', 18, 'stroke-width="2.6"'),
    check: S('<path d="M5.3 12.2 9.8 16.6 18.7 7"/>', 18, 'stroke-width="2.6"'),
    pencil: S('<path d="M14.5 5.5 18.5 9.5M4.5 19.5l1-4.2L15.8 5a1.9 1.9 0 0 1 2.7 0l.5.5a1.9 1.9 0 0 1 0 2.7L8.7 18.5z"/>', 18, 'stroke-width="2"'),
    yes: S('<path d="M5 12.4 9.6 17 19 7.2"/>', 18, 'stroke-width="2.8"'),
    plus: S('<circle cx="12" cy="12" r="9.25" fill="currentColor" stroke="none"/><path d="M12 7.75v8.5M7.75 12h8.5" stroke="#fff" stroke-width="2.2"/>', 24, ''),
  };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // Redaktion members. 'me' is the viewer.
  const PEOPLE = { me: 'Du', lena: 'Lena Fischer', paul: 'Paul Meyer', jonas: 'Jonas Hartmann', sophie: 'Sophie Schmitt', ben: 'Ben Hoffmann', mia: 'Mia Weber' };
  const PICK_ORDER = ['me', 'ben', 'jonas', 'lena', 'mia', 'paul', 'sophie'];
  const AREAS = ['Texte', 'Zitate', 'Fotos', 'Layout', 'Werbung', 'Druck', 'Orga'];
  const first = (k) => (k === 'me' ? 'Du' : PEOPLE[k].split(' ')[0]);
  const initials = (k) => (k === 'me' ? 'Du' : PEOPLE[k].split(' ').map((w) => w[0]).join(''));
  const names = (ks) => {
    const n = ks.map(first);
    return n.length < 2 ? n.join('') : `${n.slice(0, -1).join(', ')} und ${n[n.length - 1]}`;
  };
  const others = (t) => t.to.filter((k) => k !== 'me');
  const av = (k) => `<span class="av${k === 'me' ? ' me' : ''}">${initials(k)}</span>`;

  /* Placeholder tickets. log: the ticket's conversation, oldest first. A message has text; an event is a
     short line ("Paul hat es erledigt"). The writer's description is simply the first message. */
  const T = {
    t21: {
      no: 21, title: 'Doppelseite Kursfahrten setzen', area: 'Layout', from: 'me', to: ['sophie'], review: true,
      state: 'review',
      handin: { who: 'sophie', when: 'vor 1 Std.', text: 'Ist fertig, die Bildrechte sind geklärt. Schau dir vor allem die Bildunterschriften an.', file: { name: 'Kursfahrten.pdf', kind: '2 Seiten · 4,8 MB' }, preview: 'page', count: 2 },
      log: [
        { who: 'me', when: '18. Nov.', text: 'Seiten 12 und 13, Fotos aus dem Ordner Kursfahrten. Pro Kurs ein Bild mit Bildunterschrift.' },
        { who: 'sophie', when: '20. Nov.', text: 'Rom oder Barcelona zuerst?' },
        { who: 'me', when: '20. Nov.', text: 'Nach Datum, also Barcelona.' },
      ],
    },
    t30: {
      no: 30, title: 'Anzeigen für die letzten Seiten sammeln', area: 'Werbung', from: 'me', to: ['ben'], review: true,
      state: 'review',
      handin: { who: 'ben', when: 'gestern', text: 'Alle zwölf Sponsoren haben zugesagt, die Logos liegen im Ordner.', file: { name: 'Anzeigen 2027', kind: 'Ordner · 12 Dateien' }, preview: 'grid', count: 12 },
      log: [{ who: 'me', when: '2. Nov.', text: 'Jeder Sponsor bekommt eine Viertelseite. Logos bitte als PDF oder SVG.' }],
    },
    t14: {
      no: 14, title: 'Interview mit der Schulleitung', area: 'Texte', from: 'lena', to: ['me', 'paul'], review: true,
      due: { label: 'bis Freitag', soon: true }, state: 'redo', round: 2,
      back: { who: 'lena', when: 'vor 2 Std.', text: 'Die Einleitung bitte kürzen und die Zitate noch einmal mit Frau Albers abgleichen.' },
      log: [
        { who: 'lena', when: '12. Nov.', text: 'Etwa zwei Seiten. Die Fragen sind mit Frau Albers abgesprochen, Termin ist am 19.' },
        { who: 'paul', when: '24. Nov.', event: 'Paul hat es erledigt' },
      ],
    },
    t17: {
      no: 17, title: 'Rückblick Skifahrt schreiben', area: 'Texte', from: 'lena', to: ['me', 'jonas'], review: true,
      due: { label: 'bis 12. Dez.' }, state: 'do',
      log: [{ who: 'lena', when: 'vor 3 Tagen', text: 'Ungefähr zwei Seiten, gern locker erzählt. Die Fotos sucht Sophie raus.' }],
    },
    t9: {
      no: 9, title: 'Lehrerzitate sortieren', area: 'Zitate', from: 'paul', to: ['me'], review: true, state: 'do',
      log: [{ who: 'paul', when: 'gestern', text: 'Doppelte raus, dann nach Fach sortieren. Unsichere Zitate markieren, die klären wir in der Sitzung.' }],
    },
    t25: {
      no: 25, title: 'Fotos der Mottowoche aussortieren', area: 'Fotos', from: 'lena', to: ['me'], review: false, state: 'do',
      log: [{ who: 'lena', when: 'heute', text: 'Pro Tag die zehn besten markieren, der Rest kann weg.' }],
    },
    // In the bar's list: with someone else, or finished.
    t23: {
      no: 23, title: 'Sponsoren anschreiben', area: 'Werbung', from: 'lena', to: ['me'], review: true, state: 'waiting', prev: 'do', handedIn: true,
      log: [{ who: 'lena', when: '10. Nov.', text: 'Die Liste vom letzten Jahrgang liegt im Ordner.' }, { who: 'me', when: 'vor 2 Tagen', event: 'Du hast es erledigt' }],
    },
    t31: {
      no: 31, title: 'Umfrage zum Abibuch auswerten', area: 'Orga', from: 'me', to: ['jonas'], review: true, state: 'waiting',
      log: [{ who: 'me', when: '22. Nov.', text: 'Bitte als kurze Liste: was gewünscht wird und wie oft.' }],
    },
    t11: {
      no: 11, title: 'Grußwort der Schulleitung einholen', area: 'Texte', from: 'lena', to: ['me'], review: true, state: 'done', doneText: 'Lena: passt · 21. Nov.',
      log: [{ who: 'lena', when: '3. Nov.', text: 'Frau Albers weiß Bescheid.' }, { who: 'me', when: '20. Nov.', event: 'Du hast es erledigt' }, { who: 'lena', when: '21. Nov.', event: 'Lena hat geprüft: passt' }],
    },
    t6: {
      no: 6, title: 'Klassenfotos benennen', area: 'Fotos', from: 'me', to: ['me'], review: false, state: 'done', doneText: 'Erledigt · 14. Nov.',
      log: [{ who: 'me', when: '14. Nov.', event: 'Du hast es erledigt' }],
    },
  };
  // reviews: the "Zu prüfen" list. open: your tasks in the carousel (what came back first).
  const INITIAL = { reviews: ['t21', 't30'], open: ['t14', 't17', 't9', 't25'], done: ['t23', 't31', 't11', 't6'] };
  let nextNo = 40;

  /* ─────────── What each kind is called and what happens next ─────────── */
  function kind(t) {
    if (t.state === 'review') return { icon: I.review, text: 'Wartet auf deine Prüfung' };
    if (t.state === 'redo') return { icon: I.redo, text: 'Änderungen gewünscht', flag: true };
    if (t.state === 'do') return { icon: I.task, text: t.from === 'me' ? 'Deine Aufgabe' : `Aufgabe von ${first(t.from)}` };
    if (t.state === 'waiting') return { icon: I.wait, text: waitText(t) };
    return { icon: I.done, text: 'Fertig' };
  }
  // Who has the ticket now, from your side.
  function waitText(t) {
    if (t.handedIn) return `${first(t.from)} prüft`;
    if (t.returned) return `${names(others(t))} ${others(t).length > 1 ? 'ändern' : 'ändert'} es`;
    return `${names(others(t))} ${others(t).length > 1 ? 'arbeiten' : 'arbeitet'} daran`;
  }
  const reviewed = (t) => t.review && t.from !== 'me';
  const nextText = (t) => (reviewed(t)
    ? `${first(t.from)} prüft danach${t.state === 'redo' ? ' erneut' : ''}.`
    : 'Ohne Prüfung');

  function metaParts(t) {
    const p = [esc(t.area)];
    if (t.state === 'review') p.push(`von ${esc(names(others(t)))}`);
    else {
      if (t.due) p.push(`<span class="${t.due.soon ? 'soon' : ''}">${esc(t.due.label)}</span>`);
      const mates = others(t).filter((k) => k !== t.from);
      if (mates.length) p.push(`mit ${esc(names(mates))}`);
    }
    return p.join('<span class="q-sep tk-sep">·</span>');
  }

  const msg = (who, when, text, extra = '', by = true) => `
    <div class="tk-msg${extra}">
      ${av(who)}
      <div class="tk-msg-main">
        ${by ? `<div class="tk-msg-by">${esc(first(who))} · ${esc(when)}</div>` : ''}
        <div class="tk-bubble">${esc(text)}</div>
      </div>
    </div>`;
  const fileRow = (f) => `
    <div class="grp tk-file-grp"><button type="button" class="row tk-file no-drag" data-file>
      <span class="tk-file-ic">${I.doc}</span>
      <span class="tk-file-main"><span class="tk-file-name">${esc(f.name)}</span><span class="tk-file-kind">${esc(f.kind)}</span></span>
      ${I.chev}
    </button></div>`;

  /* ─────────── Your task, in the carousel ─────────── */
  function render(id) {
    const t = T[id];
    const k = kind(t);
    const root = document.createElement('div');
    root.className = `card-content q tk tk-${t.state}`;
    root.dataset.id = id;
    const task = t.log.find((e) => e.text && e.who === t.from);
    const body = t.state === 'redo'
      ? msg(t.back.who, t.back.when, t.back.text, ' tk-back')
      : task ? msg(task.who, task.when, task.text) : '';
    root.innerHTML = `
      <header class="q-head">
        <span class="q-count"></span>
        ${k.flag ? `<div class="tk-flag">${k.icon}<span>${esc(k.text)}</span></div>` : ''}
        <h3 class="q-title">${esc(t.title)}</h3>
        <p class="q-meta">${metaParts(t)}</p>
      </header>
      <div class="q-body">
        <div class="tk-content">${body}</div>
        <div class="tk-sub"><span class="tk-sub-text">${nextText(t)}</span><button type="button" class="tk-more no-drag" data-details>Details${I.chev}</button></div>
      </div>
      <footer class="q-foot">
        <span class="q-due-foot">Ticket #${t.no}</span>
        <button type="button" class="card-cta tk-done" data-primary><span class="tk-tick" aria-hidden="true"></span>Erledigt</button>
      </footer>`;
    return root;
  }

  /* ─────────── Zu prüfen: the result first, then two answers ─────────── */
  function previewHTML(h) {
    const inner = h.preview === 'grid'
      ? '<span></span><span></span><span></span><span></span><span></span><span></span>'
      : '<span class="pv-img"></span><span class="pv-l"></span><span class="pv-l"></span><span class="pv-l"></span><span class="pv-l s"></span>';
    return `<button type="button" class="rv-prev pv-${h.preview}" data-file aria-label="${esc(h.file.name)} öffnen">${inner}<span class="pv-n">${h.count}</span></button>`;
  }
  function renderReview(id) {
    const t = T[id];
    const h = t.handin;
    const el = document.createElement('article');
    el.className = 'rv';
    el.dataset.id = id;
    el.innerHTML = `
      <div class="rv-top">
        ${previewHTML(h)}
        <button type="button" class="rv-main" data-details>
          <span class="rv-title">${esc(t.title)}</span>
          <span class="rv-by">${av(h.who)}<span>${esc(first(h.who))} · ${esc(h.when)}</span></span>
          <span class="rv-note">${esc(h.text)}</span>
        </button>
      </div>
      <div class="rv-actions">
        <button type="button" class="rv-btn rv-no" data-return>${I.pencil}<span>Ändern lassen…</span></button>
        <button type="button" class="rv-btn rv-yes" data-primary>${I.yes}<span>Passt</span></button>
      </div>`;
    el.querySelector('[data-file]').addEventListener('click', () => UI.toast(`Öffnet „${h.file.name}“`));
    return el;
  }

  /* ─────────── State changes (placeholders for the real actions) ─────────── */
  const snaps = new Map();
  const snapshot = (id) => snaps.set(id, JSON.stringify(T[id]));
  function restore(id) { if (snaps.has(id)) { T[id] = JSON.parse(snaps.get(id)); snaps.delete(id); } }

  // Once a hand-in is answered it becomes part of the conversation.
  const logHandin = (t) => t.log.push({ who: t.handin.who, when: t.handin.when, text: t.handin.text, event: `${first(t.handin.who)} hat es erledigt`, file: t.handin.file });

  // The card's main button. Returns the toast text.
  function primary(id) {
    const t = T[id];
    snapshot(id);
    if (t.state === 'review') {
      logHandin(t);
      t.state = 'done';
      t.doneText = 'Du: passt · gerade eben';
      t.log.push({ who: 'me', when: 'gerade eben', event: 'Du hast geprüft: passt' });
      return `„${t.title}“ ist fertig`;
    }
    t.log.push({ who: 'me', when: 'gerade eben', event: 'Du hast es erledigt' });
    if (!reviewed(t)) {
      t.state = 'done';
      t.doneText = 'Von dir erledigt · gerade eben';
      return `„${t.title}“ ist erledigt`;
    }
    t.prev = t.state;
    t.state = 'waiting';
    t.handedIn = true;
    return `${first(t.from)} prüft es jetzt`;
  }
  function giveBack(id, text) {
    const t = T[id];
    snapshot(id);
    logHandin(t);
    t.log.push({ who: 'me', when: 'gerade eben', text, event: 'Du möchtest Änderungen' });
    t.state = 'waiting';
    t.returned = true;
    return `An ${names(others(t))} geschickt`;
  }
  // Take back something you handed in, before it was checked.
  function takeBack(id) {
    const t = T[id];
    t.state = t.prev || 'do';
    t.handedIn = false;
    t.log.push({ who: 'me', when: 'gerade eben', event: 'Du hast es zurückgeholt' });
  }
  const canTakeBack = (id) => T[id].state === 'waiting' && T[id].handedIn;

  /* ─────────── The bar's list: with someone else, finished ─────────── */
  function groups(done, { takeBack: back, open }) {
    const waiting = done.filter((id) => T[id].state === 'waiting');
    const finished = done.filter((id) => T[id].state === 'done');
    const row = (id, icon, detail, action) => ({ id, icon, title: T[id].title, detail, action, open });
    return [
      { label: 'Bei anderen', rows: waiting.map((id) => row(id, 'clock', waitText(T[id]) + (T[id].from === 'me' && !T[id].returned ? ' · von dir' : ''), canTakeBack(id) && back && { label: 'Zurückholen', fn: back })) },
      { label: 'Fertig', rows: finished.map((id) => row(id, 'check', T[id].doneText)) },
    ];
  }

  /* ─────────── Detail: who, what, and the whole conversation ─────────── */
  function logHTML(t) {
    const items = [...t.log];
    if (t.state === 'redo') items.push({ who: t.back.who, when: t.back.when, text: t.back.text, event: `${first(t.back.who)} möchte Änderungen` });
    if (t.state === 'review') items.push({ who: t.handin.who, when: t.handin.when, text: t.handin.text, event: `${first(t.handin.who)} hat es erledigt`, file: t.handin.file });
    return items.map((e) => {
      const ev = e.event ? `<div class="tk-ev">${esc(e.event)} · ${esc(e.when)}</div>` : '';
      const m = e.text ? msg(e.who, e.when, e.text, '', !e.event) : '';
      return ev + m + (e.file ? fileRow(e.file) : '');
    }).join('');
  }

  function openDetail(id, onEdit) {
    const t = T[id];
    const k = kind(t);
    const root = document.createElement('div');
    root.className = 'card-content q tk tk-detail';
    const me = (ks) => names(ks).replace(/^Du\b/, 'Ich');
    const fact = (key, val) => `<div class="row tk-fact"><span class="tk-fact-k">${key}</span><span class="tk-fact-v">${val}</span></div>`;
    const editable = t.from === 'me' && t.state === 'waiting';
    root.innerHTML = `
      <header class="q-head">
        <button type="button" class="q-close" data-modal-close aria-label="Schließen">${ICONS.xmark}</button>
        <div class="${k.flag ? 'tk-flag' : 'tk-kind'}">${k.icon}<span>${esc(k.text)}</span></div>
        <h3 class="q-title">${esc(t.title)}</h3>
        <p class="q-meta">Ticket #${t.no}<span class="q-sep tk-sep">·</span>${esc(t.area)}</p>
      </header>
      <div class="q-body">
        <div class="scroll-fade tk-scroll">
          <div class="grp tk-facts">
            ${fact('Von', esc(me([t.from])))}
            ${fact('Für', esc(me(t.to)))}
            ${fact('Prüft', t.review ? esc(me([t.from])) : 'Niemand')}
            ${t.due ? fact('Fällig', esc(t.due.label.replace(/^bis /, ''))) : ''}
            ${editable ? '<button type="button" class="row tk-edit" data-edit>Ticket bearbeiten</button>' : ''}
          </div>
          <div class="tk-h">Verlauf</div>
          <div class="tk-log">${logHTML(t)}</div>
        </div>
      </div>
      <footer class="q-foot tk-compose">
        <input class="tk-input" type="text" placeholder="Kommentar" aria-label="Kommentar schreiben" />
        <button type="button" class="tk-send" aria-label="Senden" disabled>${I.up}</button>
      </footer>`;
    UI.showModal(root);
    root.parentElement.classList.add('tall');
    const sc = root.querySelector('.tk-scroll');
    const fade = window.P.scrollFade(sc);
    const input = root.querySelector('.tk-input');
    const send = root.querySelector('.tk-send');
    input.addEventListener('input', () => { send.disabled = !input.value.trim(); });
    const post = () => {
      const text = input.value.trim();
      if (!text) return;
      t.log.push({ who: 'me', when: 'gerade eben', text });
      root.querySelector('.tk-log').insertAdjacentHTML('beforeend', msg('me', 'gerade eben', text));
      input.value = '';
      send.disabled = true;
      fade();
      sc.scrollTo({ top: sc.scrollHeight, behavior: 'smooth' });
    };
    send.addEventListener('click', post);
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); post(); } });
    root.querySelector('[data-file]')?.addEventListener('click', () => UI.toast(`Öffnet „${t.handin.file.name}“`));
    root.querySelector('[data-edit]')?.addEventListener('click', () => openForm(id, onEdit));
  }

  /* ─────────── Neues Ticket / bearbeiten ─────────── */
  function openForm(editId, onDone) {
    const t = editId ? T[editId] : null;
    const f = {
      title: t ? t.title : '', note: t ? (t.log.find((e) => e.text && e.who === 'me') || {}).text || '' : '',
      to: new Set(t ? t.to : []), area: t ? t.area : AREAS[0], due: t && t.due ? t.due.label : '', review: t ? t.review : true,
    };
    const root = document.createElement('div');
    root.className = 'card-content q tk tk-form';
    root.innerHTML = `
      <header class="q-head">
        <button type="button" class="q-close" data-modal-close aria-label="Abbrechen">${ICONS.xmark}</button>
        <h3 class="q-title">${t ? 'Ticket bearbeiten' : 'Neues Ticket'}</h3>
      </header>
      <div class="q-body">
        <div class="scroll-fade tk-scroll">
          <div class="grp">
            <div class="row tk-field"><textarea class="tk-in tk-in-title" rows="2" placeholder="Was ist zu tun?" aria-label="Was ist zu tun?">${esc(f.title)}</textarea></div>
            <div class="row tk-field"><textarea class="tk-in" rows="3" placeholder="Details (optional)" aria-label="Details">${esc(f.note)}</textarea></div>
          </div>
          <div class="grp">
            <button type="button" class="row tk-set" data-to aria-expanded="false"><span class="tk-set-k">Für</span><span class="tk-set-v" data-to-v></span>${I.chevs}</button>
            <div class="tk-people" hidden>${PICK_ORDER.map((k) => `
              <button type="button" class="row tk-person" data-person="${k}">${av(k)}<span class="tk-person-n">${k === 'me' ? 'Ich' : esc(PEOPLE[k])}</span><span class="tk-check">${I.check}</span></button>`).join('')}
            </div>
            <label class="row tk-set"><span class="tk-set-k">Bereich</span>
              <span class="tk-select-wrap"><select class="tk-select" data-area>${AREAS.map((a) => `<option${a === f.area ? ' selected' : ''}>${a}</option>`).join('')}</select>${I.chevs}</span></label>
            <div class="row tk-set"><span class="tk-set-k">Fällig</span>
              <input class="tk-date" type="date" data-due aria-label="Fällig am" ${f.due ? '' : 'hidden'} value="2026-12-12" />
              <button type="button" class="sw" role="switch" aria-checked="${!!f.due}" data-due-sw aria-label="Fälligkeit"></button></div>
          </div>
          <div class="grp">
            <div class="row tk-set"><span class="tk-set-k">Ich prüfe das Ergebnis</span>
              <button type="button" class="sw" role="switch" aria-checked="${f.review}" data-review-sw aria-label="Ich prüfe das Ergebnis"></button></div>
          </div>
          <p class="tk-note" data-review-note></p>
        </div>
      </div>
      <footer class="q-foot"><button type="button" class="card-cta off" data-save>${t ? 'Sichern' : 'Senden'}</button></footer>`;
    UI.showModal(root);
    root.parentElement.classList.add('tall');
    const $$ = (s) => root.querySelector(s);
    const sc = $$('.tk-scroll');
    const fade = window.P.scrollFade(sc);
    const people = $$('.tk-people');
    const update = () => {
      const to = PICK_ORDER.filter((k) => f.to.has(k));
      $$('[data-to-v]').textContent = to.length ? names(to).replace(/^Du\b/, 'Ich') : 'Auswählen';
      $$('[data-to-v]').classList.toggle('none', !to.length);
      root.querySelectorAll('[data-person]').forEach((b) => b.classList.toggle('sel', f.to.has(b.dataset.person)));
      const selfOnly = to.length > 0 && to.every((k) => k === 'me');
      const sw = $$('[data-review-sw]');
      sw.disabled = selfOnly;
      sw.setAttribute('aria-checked', String(f.review && !selfOnly));
      $$('[data-review-note]').textContent = selfOnly
        ? 'Du schreibst das Ticket für dich selbst, deshalb gibt es keine Prüfung.'
        : f.review
          ? 'Wenn es erledigt ist, landet es bei dir unter „Zu prüfen“. Du sagst „Passt“ oder lässt es ändern.'
          : 'Ohne Prüfung ist das Ticket fertig, sobald es erledigt ist.';
      const ok = $$('.tk-in-title').value.trim() && to.length;
      $$('[data-save]').classList.toggle('off', !ok);
      $$('[data-save]').textContent = t ? 'Sichern' : selfOnly ? 'Anlegen' : 'Senden';
      requestAnimationFrame(fade);
    };
    $$('[data-to]').addEventListener('click', () => {
      const open = people.hidden;
      people.hidden = !open;
      $$('[data-to]').setAttribute('aria-expanded', String(open));
      requestAnimationFrame(fade);
    });
    root.querySelectorAll('[data-person]').forEach((b) => b.addEventListener('click', () => {
      const k = b.dataset.person;
      f.to.has(k) ? f.to.delete(k) : f.to.add(k);
      update();
    }));
    $$('[data-due-sw]').addEventListener('click', (e) => {
      const on = e.currentTarget.getAttribute('aria-checked') !== 'true';
      e.currentTarget.setAttribute('aria-checked', String(on));
      $$('[data-due]').hidden = !on;
      f.due = on ? 'x' : '';
    });
    $$('[data-review-sw]').addEventListener('click', (e) => { if (!e.currentTarget.disabled) { f.review = !f.review; update(); } });
    $$('.tk-in-title').addEventListener('input', update);
    $$('[data-save]').addEventListener('click', () => {
      const title = $$('.tk-in-title').value.trim();
      const to = PICK_ORDER.filter((k) => f.to.has(k));
      if (!title || !to.length) { root.parentElement.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-8px)' }, { transform: 'translateX(7px)' }, { transform: 'translateX(-4px)' }, { transform: 'translateX(0)' }], { duration: 360 }); return; }
      const note = root.querySelectorAll('.tk-in')[1].value.trim();
      const dueOn = $$('[data-due-sw]').getAttribute('aria-checked') === 'true';
      const due = dueOn ? { label: `bis ${new Date($$('[data-due]').value || '2026-12-12').toLocaleDateString('de-DE', { day: 'numeric', month: 'short' })}` } : null;
      const selfOnly = to.every((k) => k === 'me');
      const fields = { title, area: $$('[data-area]').value, to, due, review: f.review && !selfOnly };
      let id = editId;
      if (t) {
        Object.assign(t, fields);
        const m = t.log.find((e) => e.text && e.who === 'me');
        if (m) m.text = note || m.text;
        t.log.push({ who: 'me', when: 'gerade eben', event: 'Du hast das Ticket bearbeitet' });
      } else {
        id = `n${nextNo}`;
        T[id] = Object.assign({ no: nextNo++, from: 'me', state: to.includes('me') ? 'do' : 'waiting', log: note ? [{ who: 'me', when: 'gerade eben', text: note }] : [{ who: 'me', when: 'gerade eben', event: 'Du hast das Ticket geschrieben' }] }, fields);
      }
      UI.closeModal();
      onDone && onDone(id, !t);
    });
    update();
    setTimeout(() => { if (!t) $$('.tk-in-title').focus(); }, 320);
  }

  /* ─────────── Ändern lassen: say what should change ─────────── */
  function openReturn(id, onDone) {
    const t = T[id];
    const who = names(others(t));
    const many = others(t).length > 1;
    const root = document.createElement('div');
    root.className = 'card-content q tk tk-form';
    root.innerHTML = `
      <header class="q-head">
        <button type="button" class="q-close" data-modal-close aria-label="Abbrechen">${ICONS.xmark}</button>
        <h3 class="q-title">Was soll ${esc(who)} ändern?</h3>
        <p class="q-meta">${esc(t.title)}</p>
      </header>
      <div class="q-body">
        <div class="grp"><div class="row tk-field"><textarea class="tk-in" rows="5" placeholder="Zum Beispiel: Bildunterschrift Rom fehlt noch." aria-label="Was soll ${esc(who)} ändern?"></textarea></div></div>
        <p class="tk-note">${esc(who)} ${many ? 'bekommen' : 'bekommt'} die Aufgabe mit deiner Nachricht zurück. Danach landet sie wieder bei dir unter „Zu prüfen“.</p>
      </div>
      <footer class="q-foot"><button type="button" class="card-cta off" data-send>An ${esc(who)} schicken</button></footer>`;
    UI.showModal(root);
    const ta = root.querySelector('textarea');
    const btn = root.querySelector('[data-send]');
    ta.addEventListener('input', () => btn.classList.toggle('off', !ta.value.trim()));
    btn.addEventListener('click', () => {
      const text = ta.value.trim();
      if (!text) { ta.focus(); return; }
      UI.closeModal();
      onDone(text);
    });
    setTimeout(() => ta.focus(), 320);
  }

  window.Tickets = {
    T, INITIAL, ORDER: INITIAL.open, I, names, render, renderReview, groups, label: (id) => T[id].title, kindOf: (id) => T[id].state,
    primary, giveBack, takeBack, canTakeBack, restore, openDetail, openForm, openReturn,
  };
})();
