'use strict';
/* Tickets in the Redaktion mode: one card, and its history is the interface.

   A ticket is a short timeline. Past steps are dots on a solid line; the next step is a dashed circle at
   the end of the line, and if that step is yours, its action sits right there:

     Lena hat dir die Aufgabe gegeben    (description)
     ┆ Abgeben            [✓ Erledigt]            ← your task
     Sophie hat abgegeben                (note, file)
     ┆ Prüfen             [✕] [✓]                 ← you check it
     ✓ Passt                                      ← finished
     ✕ Änderungen gewünscht              (what to change)
     ┆ Abgeben            [✓ Erledigt]            ← back to work, same card

   Every ticket that needs you is in the one carousel; everything else (someone else's turn, finished)
   is in the bar's Erledigt list. Placeholder data; the model behind it is described in the README. */
(function () {
  const { ICONS, UI } = window.P;
  const S = (inner, size = 20, extra = 'stroke-width="1.9"') =>
    `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" ${extra}>${inner}</svg>`;
  const I = {
    yes: S('<path d="M5 12.4 9.6 17 19 7.2"/>', 20, 'stroke-width="2.8"'),
    no: S('<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>', 20, 'stroke-width="2.8"'),
    markYes: S('<path d="M7 12.3 10.4 15.6 17 8.6"/>', 14, 'stroke-width="3.2"'),
    markNo: S('<path d="M8 8l8 8M16 8l-8 8"/>', 14, 'stroke-width="3.2"'),
    doc: S('<path d="M13.6 3.75H7.75a2 2 0 0 0-2 2v12.5a2 2 0 0 0 2 2h8.5a2 2 0 0 0 2-2V8.4z"/><path d="M13.5 3.9v3.6a1 1 0 0 0 1 1h3.6"/>', 22, 'stroke-width="1.7"'),
    plus2: S('<path d="M12 5.75v12.5M5.75 12h12.5"/>', 22, 'stroke-width="2.2"'),
    chevR: S('<path d="m9.5 6 6 6-6 6"/>', 14, 'stroke-width="2.6"'),
    bullets: S('<path d="M9.5 7h10M9.5 12h10M9.5 17h10"/><circle cx="5" cy="7" r="1" fill="currentColor"/><circle cx="5" cy="12" r="1" fill="currentColor"/><circle cx="5" cy="17" r="1" fill="currentColor"/>', 20, 'stroke-width="1.9"'),
    clip: S('<path d="m19.5 11.4-7.6 7.6a4.6 4.6 0 0 1-6.5-6.5l8.1-8.1a3.1 3.1 0 0 1 4.4 4.4l-8 8a1.5 1.5 0 0 1-2.2-2.2l7.4-7.4"/>', 18, 'stroke-width="1.9"'),
    chevs: S('<path d="m8 9.5 4-4 4 4M8 14.5l4 4 4-4"/>', 14, 'stroke-width="2.4"'),
    up: S('<path d="M12 18.5V6M6.5 11 12 5.5l5.5 5.5"/>', 18, 'stroke-width="2.6"'),
    check: S('<path d="M5.3 12.2 9.8 16.6 18.7 7"/>', 18, 'stroke-width="2.6"'),
    xs: S('<path d="M7 7l10 10M17 7 7 17"/>', 14, 'stroke-width="2.4"'),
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
  const plural = (ks, one, many) => (ks.length > 1 ? many : one);

  /* Placeholder tickets. events, oldest first:
       created   { who, when, text }        the description
       submitted { who, when, note, doc }   handed in, optionally with a note and a text { title, body }
       approved  { who, when }              ✓ passt
       changes   { who, when, text }        ✕ what should change
       finished  { who, when, note, doc }   done without review
       reopened  { who, when }              a "Passt" taken back: checking again
       comment   { who, when, text }        only in the detail */
  const para = (...ps) => ps.map((p) => (p.startsWith('<') ? p : `<p>${p}</p>`)).join('');
  const T = {
    t33: {
      no: 33, title: 'Text über die Theater-AG', area: 'Texte', from: 'me', to: ['mia'], review: true,
      events: [
        { type: 'created', who: 'me', when: '21. Nov.', text: 'Eine Seite über das Stück im Frühjahr. Gern mit zwei, drei Stimmen aus der AG.' },
        {
          type: 'submitted', who: 'mia', when: 'vor 20 Min.',
          note: 'Die Zitate hab ich mir von allen schriftlich bestätigen lassen. Das Ende ist noch etwas lang, vielleicht kürzen wir da zusammen. Fotos von der Premiere hat Sophie.',
          doc: {
            title: 'Vorhang auf für die Theater-AG',
            body: para(
              'Wer im März durch die Aula gelaufen ist, hat es gehört: Hämmern, Lachen und ab und zu ein sehr lauter Satz, der noch nicht ganz saß. Die Theater-AG hat in diesem Jahr „Der Besuch der alten Dame“ auf die Bühne gebracht, mit zwölf Leuten aus unserem Jahrgang und einem Bühnenbild, das fast komplett aus alten Schulmöbeln bestand.',
              '„Am Anfang dachten wir, das schaffen wir nie“, sagt Jonas, der den Bürgermeister gespielt hat. „Zwei Wochen vor der Premiere konnte noch niemand seinen Text.“ Geklappt hat es trotzdem: Alle drei Vorstellungen waren ausverkauft.',
              '<h3>Abschied von Frau Kunz</h3>',
              'Für Frau Kunz war es die letzte Inszenierung vor ihrer Pensionierung. Nach der letzten Vorstellung gab es Blumen, eine Rede und sehr viele Tränen, auch bei denen, die das niemals zugeben würden.',
              'Was bleibt, sind ein paar hundert Fotos, ein Bühnenbild im Keller und die Erkenntnis, dass man mit genug Kaffee auch donnerstags um zehn noch proben kann. Wer nächstes Jahr mitmachen will: Die AG sucht Nachwuchs, vor allem hinter der Bühne.',
            ),
          },
        },
      ],
    },
    t21: {
      no: 21, title: 'Doppelseite Kursfahrten setzen', area: 'Layout', from: 'me', to: ['sophie'], review: true,
      events: [
        { type: 'created', who: 'me', when: '18. Nov.', text: 'Seiten 12 und 13, Fotos aus dem Ordner Kursfahrten. Pro Kurs ein Bild mit Bildunterschrift.' },
        { type: 'comment', who: 'sophie', when: '20. Nov.', text: 'Rom oder Barcelona zuerst?' },
        { type: 'comment', who: 'me', when: '20. Nov.', text: 'Nach Datum, also Barcelona.' },
        { type: 'submitted', who: 'sophie', when: 'vor 1 Std.', note: 'Liegt im Ordner Layout. Bildrechte sind geklärt. Schau dir vor allem die Bildunterschriften an, bei Rom bin ich mir mit dem Datum nicht sicher.' },
      ],
    },
    t30: {
      no: 30, title: 'Anzeigen für die letzten Seiten sammeln', area: 'Werbung', from: 'me', to: ['ben'], review: true,
      events: [
        { type: 'created', who: 'me', when: '2. Nov.', text: 'Jeder Sponsor bekommt eine Viertelseite. Logos bitte als PDF oder SVG.' },
        { type: 'submitted', who: 'ben', when: 'gestern', note: 'Alle zwölf haben zugesagt. Die Logos liegen im Ordner Werbung.' },
      ],
    },
    t14: {
      no: 14, title: 'Interview mit der Schulleitung', area: 'Texte', from: 'lena', to: ['me', 'paul'], review: true,
      due: { label: 'bis Freitag', soon: true },
      events: [
        { type: 'created', who: 'lena', when: '12. Nov.', text: 'Etwa zwei Seiten. Die Fragen sind mit Frau Albers abgesprochen.' },
        {
          type: 'submitted', who: 'paul', when: '24. Nov.',
          doc: {
            title: 'Acht Jahre mit uns',
            body: para(
              'Frau Albers leitet unsere Schule seit 2019. Wir haben mit ihr über acht Jahre mit unserem Jahrgang gesprochen, über das Handyverbot und darüber, was sie uns für die Zeit nach dem Abi mitgeben will. Das Gespräch fand im Oktober in ihrem Büro statt, bei Keksen, die angeblich vom Kollegium übrig waren.',
              '<h3>Wie würden Sie unseren Jahrgang beschreiben?</h3>',
              'Laut, aber herzlich. Sie haben sich immer eingemischt, wenn Ihnen etwas wichtig war, und das meine ich als Kompliment.',
              '<h3>Gab es einen Moment, den Sie nie vergessen werden?</h3>',
              'Die Mottowoche im letzten Jahr. Ich bin morgens ins Gebäude gekommen und wurde von dreißig Dinosauriern begrüßt. Da wusste ich, dass der Tag anders wird.',
              '<h3>Was geben Sie uns mit?</h3>',
              'Bleiben Sie neugierig. Und melden Sie sich ab und zu bei Ihren Lehrerinnen und Lehrern, die freuen sich mehr, als Sie denken.',
            ),
          },
        },
        { type: 'changes', who: 'lena', when: 'vor 2 Std.', text: 'Die Einleitung bitte kürzen und die Zitate noch einmal mit Frau Albers abgleichen.' },
      ],
    },
    t17: {
      no: 17, title: 'Rückblick Skifahrt schreiben', area: 'Texte', from: 'lena', to: ['me', 'jonas'], review: true,
      due: { label: 'bis 12. Dez.' },
      events: [{ type: 'created', who: 'lena', when: 'vor 3 Tagen', text: 'Ungefähr zwei Seiten, gern locker erzählt. Die Fotos sucht Sophie raus.' }],
    },
    t9: {
      no: 9, title: 'Lehrerzitate sortieren', area: 'Zitate', from: 'paul', to: ['me'], review: true,
      events: [{ type: 'created', who: 'paul', when: 'gestern', text: 'Doppelte raus, dann nach Fach sortieren. Unsichere Zitate markieren.' }],
    },
    t25: {
      no: 25, title: 'Fotos der Mottowoche aussortieren', area: 'Fotos', from: 'lena', to: ['me'], review: false,
      events: [{ type: 'created', who: 'lena', when: 'heute', text: 'Pro Tag die zehn besten markieren, der Rest kann weg.' }],
    },
    // Someone else's turn, or finished: in the bar's list.
    t23: {
      no: 23, title: 'Sponsoren anschreiben', area: 'Werbung', from: 'lena', to: ['me'], review: true,
      events: [
        { type: 'created', who: 'lena', when: '10. Nov.', text: 'Die Liste vom letzten Jahrgang liegt im Ordner.' },
        { type: 'submitted', who: 'me', when: 'vor 2 Tagen', note: 'Alle angeschrieben, sechs Antworten bisher.' },
      ],
    },
    t31: {
      no: 31, title: 'Umfrage zum Abibuch auswerten', area: 'Orga', from: 'me', to: ['jonas'], review: true,
      events: [{ type: 'created', who: 'me', when: '22. Nov.', text: 'Bitte als kurze Liste: was gewünscht wird und wie oft.' }],
    },
    t11: {
      no: 11, title: 'Grußwort der Schulleitung einholen', area: 'Texte', from: 'lena', to: ['me'], review: true,
      events: [
        { type: 'created', who: 'lena', when: '3. Nov.', text: 'Frau Albers weiß Bescheid.' },
        {
          type: 'submitted', who: 'me', when: '20. Nov.',
          doc: {
            title: 'Grußwort',
            body: para(
              'Liebe Abiturientinnen und Abiturienten,',
              'acht Jahre sind eine lange Zeit, und doch kommt es mir vor, als hätten Sie erst gestern zum ersten Mal unser Gebäude betreten. Seitdem haben Sie diese Schule lauter, bunter und manchmal auch anstrengender gemacht. Dafür danke ich Ihnen.',
              'Für alles, was jetzt kommt, wünsche ich Ihnen Mut, Neugier und Menschen, die Sie so gut kennen wie Ihr Jahrgang.',
              'Ihre Katrin Albers',
            ),
          },
        },
        { type: 'approved', who: 'lena', when: '21. Nov.' },
      ],
    },
    t6: {
      no: 6, title: 'Klassenfotos benennen', area: 'Fotos', from: 'me', to: ['me'], review: false,
      events: [
        { type: 'created', who: 'me', when: '12. Nov.', text: 'Dateinamen nach Kurs und Nachname.' },
        { type: 'finished', who: 'me', when: '14. Nov.' },
      ],
    },
  };
  let nextNo = 40;

  /* ─────────── Where a ticket stands ─────────── */
  const lastStep = (t) => [...t.events].reverse().find((e) => e.type !== 'comment');
  // work: someone has to hand it in · check: the writer has to look at it · done
  function stage(t) {
    const l = lastStep(t);
    if (l.type === 'approved' || l.type === 'finished') return 'done';
    if (l.type === 'submitted' || l.type === 'reopened') return 'check';
    return 'work';
  }
  // What you have to do now, if anything.
  function turn(t) {
    const s = stage(t);
    if (s === 'work' && t.to.includes('me')) return 'do';
    if (s === 'check' && t.from === 'me') return 'review';
    return null;
  }
  // The open step, said from your side when it is someone else's turn.
  function waitingText(t) {
    const s = stage(t);
    if (s === 'check') return `${first(t.from)} prüft`;
    const ks = others(t).length ? others(t) : t.to;
    return lastStep(t).type === 'changes'
      ? `${names(ks)} ${plural(ks, 'ändert', 'ändern')} es`
      : `${names(ks)} ${plural(ks, 'arbeitet', 'arbeiten')} daran`;
  }

  // Deck: what others wait for first (your checks), then what came back, then your tasks.
  const rank = (id) => {
    const t = T[id];
    if (turn(t) === 'review') return 0;
    if (lastStep(t).type === 'changes') return 1;
    return 2;
  };
  const all = Object.keys(T);
  const INITIAL = {
    open: all.filter((id) => turn(T[id])).sort((a, b) => rank(a) - rank(b)),
    done: all.filter((id) => !turn(T[id])),
  };

  /* ─────────── Your draft: a note and a text, until you hand it in ─────────── */
  const DR = {};
  const words = (html) => (String(html).replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').match(/[^\s]+/g) || []).length;
  const wordsLabel = (n) => `${n} ${n === 1 ? 'Wort' : 'Wörter'}`;
  // A revision starts from the text that came back (a copy; what was handed in stays as it was).
  function draft(id) {
    if (!DR[id]) {
      const t = T[id];
      const prev = lastStep(t).type === 'changes' ? [...t.events].reverse().find((e) => e.type === 'submitted' && e.doc) : null;
      DR[id] = { note: '', doc: prev ? { ...prev.doc } : null };
    }
    return DR[id];
  }

  /* ─────────── The timeline ─────────── */
  function createdTitle(t, e) {
    if (e.who === 'me') return t.to.length === 1 && t.to[0] === 'me' ? 'Notiz für dich' : `Aufgabe an ${names(t.to)}`;
    return `Aufgabe von ${first(e.who)}`;
  }
  // A text someone wrote: its own white tile. In your draft it can be removed (✕), in the history it opens (›).
  const docTile = (doc, key, removable) => `<div class="tl-file no-drag" role="button" tabindex="0" data-doc="${key}" aria-label="${esc(doc.title)} öffnen">${I.doc}<span class="tl-file-m"><span class="tl-file-t">${esc(doc.title)}</span><span class="tl-file-n">Text · ${wordsLabel(words(doc.body))}</span></span>${removable ? `<button type="button" class="tl-file-x hit" data-doc-x aria-label="Text entfernen">${I.xs}</button>` : `<span class="tl-file-chev">${I.chevR}</span>`}</div>`;
  const handedIn = (t, e, clamp) => (e.doc ? docTile(e.doc, `ev:${t.events.indexOf(e)}`) : '')
    + (e.note ? `<p class="tl-text tl-said${clamp ? ' clamp' : ''}">${esc(e.note)}</p>` : '');
  function stepHTML(t, e, clamp) {
    const when = (w) => `<span class="tl-when">${esc(w)}</span>`; // trailing, like a list's detail
    let mark = '<span class="tl-dot"></span>';
    let title = '';
    let body = '';
    if (e.type === 'created') {
      title = createdTitle(t, e);
      if (e.text) body = `<p class="tl-text${clamp ? ' clamp' : ''}">${esc(e.text)}</p>`;
    } else if (e.type === 'submitted') {
      title = e.who === 'me' ? 'Du hast abgegeben' : `${first(e.who)} hat abgegeben`;
      body = handedIn(t, e, clamp);
    } else if (e.type === 'approved' || e.type === 'finished') {
      return `<div class="tl-step tl-yes"><span class="tl-mark"><span class="tl-badge">${I.markYes}</span></span><div class="tl-body"><div class="tl-head"><span class="tl-title">${e.type === 'approved' ? 'Passt' : 'Erledigt'}</span>${when(`${first(e.who)} · ${e.when}`)}</div>${handedIn(t, e, clamp)}</div></div>`;
    } else if (e.type === 'changes') {
      return `<div class="tl-step tl-no"><span class="tl-mark"><span class="tl-badge">${I.markNo}</span></span><div class="tl-body"><div class="tl-head"><span class="tl-title">Änderungen</span>${when(`${first(e.who)} · ${e.when}`)}</div><p class="tl-text${clamp ? ' clamp' : ''}">${esc(e.text)}</p></div></div>`;
    } else if (e.type === 'reopened') {
      title = 'Wieder geöffnet';
      return `<div class="tl-step"><span class="tl-mark">${mark}</span><div class="tl-body"><div class="tl-head"><span class="tl-title">${title}</span>${when(`${first(e.who)} · ${e.when}`)}</div></div></div>`;
    } else if (e.type === 'comment') {
      return `<div class="tl-step tl-comment"><span class="tl-mark"><span class="tl-dot small"></span></span><div class="tl-body"><div class="tl-head"><span class="tl-title">${esc(first(e.who))}</span>${when(e.when)}</div><p class="tl-text">${esc(e.text)}</p></div></div>`;
    }
    return `<div class="tl-step"><span class="tl-mark">${mark}</span><div class="tl-body"><div class="tl-head"><span class="tl-title">${title}</span>${when(e.when)}</div>${body}</div></div>`;
  }
  // The open step. Yours: a blue "you are here" ring, what to do, and what happens after. Theirs: quiet.
  function pendingHTML(t) {
    const mine = turn(t);
    if (!mine) {
      return `<div class="tl-step tl-pending tl-theirs"><span class="tl-mark"><span class="tl-ring"></span></span><div class="tl-body"><div class="tl-head"><span class="tl-title">${esc(waitingText(t))}</span></div></div></div>`;
    }
    const back = lastStep(t).type === 'changes';
    const [title, hint] = mine === 'review'
      ? ['Prüfen', `${names(t.to)} ${plural(t.to, 'wartet', 'warten')} auf dich`]
      : !t.review ? ['Erledigen', 'Ohne Prüfung']
        : back ? ['Überarbeiten', `${first(t.from)} prüft danach erneut`]
          : ['Abgeben', `${first(t.from)} prüft danach`];
    return `<div class="tl-step tl-pending tl-mine"><span class="tl-mark"><span class="tl-here"></span></span><div class="tl-body"><div class="tl-head"><span class="tl-title">${title}</span></div><p class="tl-hint">${esc(hint)}</p></div></div>`;
  }
  function timelineHTML(t, { comments = false, clamp = false } = {}) {
    const steps = t.events.filter((e) => comments || e.type !== 'comment').map((e) => stepHTML(t, e, clamp));
    if (stage(t) !== 'done') steps.push(pendingHTML(t));
    return `<div class="tl">${steps.join('')}</div>`;
  }

  // The card's footer, across the whole bottom edge. Checking: ✕ (secondary) and ✓ (primary).
  // Your task: a note field like a message bar, + for a text, ↑ hands it in.
  function footHTML(t) {
    const mine = turn(t);
    if (mine === 'review') {
      return `<footer class="q-foot tl-foot pair">
        <button type="button" class="card-cta secondary" data-act="no">${I.no}<span>Ändern</span></button>
        <button type="button" class="card-cta" data-act="yes">${I.yes}<span>Passt</span></button></footer>`;
    }
    if (mine === 'do') {
      return `<footer class="q-foot tl-foot tk-bar">
        <div class="tk-bar-field no-drag">
          <div class="tk-bar-doc"></div>
          <div class="tk-bar-row">
            <button type="button" class="tk-plus" data-write aria-label="Text schreiben">${I.plus2}</button>
            <textarea class="tk-bar-in no-drag" rows="1" placeholder="Notiz hinzufügen" aria-label="Notiz"></textarea>
          </div>
        </div>
        <button type="button" class="tk-send" data-act="done" aria-label="${t.review ? `An ${esc(first(t.from))} geben` : 'Erledigt'}">${I.up}</button></footer>`;
    }
    return '';
  }

  function metaParts(t) {
    const p = [esc(t.area)];
    if (t.due) p.push(`<span class="q-due${t.due.soon ? ' soon' : ''}">${esc(t.due.label)}</span>`);
    const mates = t.to.includes('me') ? t.to.filter((k) => k !== 'me' && k !== t.from) : [];
    if (mates.length) p.push(`mit ${esc(names(mates))}`);
    return p.join('<span class="q-sep">·</span>');
  }

  /* ─────────── The card ─────────── */
  function render(id) {
    const t = T[id];
    const root = document.createElement('div');
    root.className = 'card-content q tk';
    root.dataset.id = id;
    root.innerHTML = `
      <header class="q-head">
        <span class="q-count"></span>
        <h3 class="q-title">${esc(t.title)}</h3>
        <p class="q-meta">${metaParts(t)}</p>
      </header>
      <div class="q-body"><div class="grp tl-box"><div class="scroll-fade tl-scroll">${timelineHTML(t, { clamp: true })}</div></div></div>
      ${footHTML(t)}`;
    wireDocs(root.querySelector('.tl-box'), id);
    wireBar(root, id);
    const sf = root.querySelector('.tl-scroll');
    const fade = window.P.scrollFade(sf);
    // The open step is what matters: keep the end of the line in view. Long text stops after two lines with "mehr".
    const toEnd = () => { cutLong(root, fade); sf.scrollTop = sf.scrollHeight; fade(); };
    requestAnimationFrame(toEnd);
    setTimeout(toEnd, 160);
    if (document.fonts) document.fonts.ready.then(toEnd);
    return root;
  }
  function cutLong(root, fade) {
    root.querySelectorAll('.tl-text.clamp:not(.cut)').forEach((p) => {
      if (p.scrollHeight - p.clientHeight < 2) return;
      p.classList.add('cut');
      p.insertAdjacentHTML('beforeend', '<button type="button" class="tl-more no-drag">mehr</button>');
      p.lastChild.addEventListener('click', (e) => {
        e.stopPropagation();
        p.classList.remove('clamp', 'cut');
        e.currentTarget.remove();
        fade();
      });
    });
  }
  // Texts open on a tap anywhere on their tile: handed-in ones to read, your draft to edit.
  function wireDocs(scope, id, repaint) {
    scope.querySelectorAll('[data-doc]').forEach((el) => {
      const open = (e) => {
        e.stopPropagation();
        const key = el.dataset.doc;
        if (key === 'draft') { openEditor(id, repaint); return; }
        const ev = T[id].events[Number(key.slice(3))];
        openReader(ev.doc, `${first(ev.who)} · ${ev.when}`);
      };
      el.addEventListener('click', open);
      el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(e); } });
      const x = el.querySelector('[data-doc-x]');
      if (x) {
        x.addEventListener('click', (e) => {
          e.stopPropagation();
          const dr = draft(id);
          const gone = dr.doc;
          dr.doc = null;
          repaint();
          UI.toast('Text entfernt', 'Rückgängig', () => { dr.doc = gone; repaint(); });
        });
      }
    });
  }
  function wireBar(root, id) {
    const bar = root.querySelector('.tk-bar');
    if (!bar) return;
    const dr = draft(id);
    const ta = bar.querySelector('textarea');
    const grow = () => { ta.style.height = 'auto'; ta.style.height = `${ta.scrollHeight}px`; };
    ta.value = dr.note;
    ta.addEventListener('input', () => { dr.note = ta.value; grow(); });
    const paint = () => {
      bar.querySelector('.tk-bar-doc').innerHTML = dr.doc ? docTile(dr.doc, 'draft', true) : '';
      bar.classList.toggle('has-doc', !!dr.doc);
      wireDocs(bar, id, paint);
    };
    paint();
    bar.querySelector('[data-write]').addEventListener('click', (e) => { e.stopPropagation(); openEditor(id, paint); });
    requestAnimationFrame(grow);
  }

  /* ─────────── Actions (placeholders for the real ones) ─────────── */
  const snaps = new Map();
  const snapshot = (id) => snaps.set(id, JSON.stringify({ t: T[id], d: DR[id] || null }));
  function restore(id) {
    if (!snaps.has(id)) return;
    const { t, d: dr } = JSON.parse(snaps.get(id));
    T[id] = t;
    if (dr) DR[id] = dr; else delete DR[id];
    snaps.delete(id);
  }

  // ↑ Hand in your draft (note and/or text, both optional). Returns the toast text.
  function submit(id) {
    const t = T[id];
    snapshot(id);
    const dr = DR[id] || {};
    const note = (dr.note || '').trim();
    const doc = dr.doc || null;
    delete DR[id];
    if (!t.review) {
      t.events.push({ type: 'finished', who: 'me', when: 'gerade eben', note, doc });
      return `„${t.title}“ ist erledigt`;
    }
    t.events.push({ type: 'submitted', who: 'me', when: 'gerade eben', note, doc });
    return `${first(t.from)} prüft es jetzt`;
  }
  // ✓ Passt
  function approve(id) {
    const t = T[id];
    snapshot(id);
    t.events.push({ type: 'approved', who: 'me', when: 'gerade eben' });
    return `„${t.title}“ ist fertig`;
  }
  // ✕ with what should change
  function requestChanges(id, text) {
    const t = T[id];
    snapshot(id);
    t.events.push({ type: 'changes', who: 'me', when: 'gerade eben', text });
    return `${names(others(t))} ${plural(others(t), 'ändert', 'ändern')} es jetzt`;
  }
  // Zurückholen: what you handed in, as long as nobody has checked it; and a "Passt" you gave, at any time
  // (it reopens the check, so approving is never final).
  const canTakeBack = (id) => {
    const t = T[id];
    const l = lastStep(t);
    return (l.type === 'submitted' && l.who === 'me' && t.from !== 'me') || (l.type === 'approved' && l.who === 'me');
  };
  function takeBack(id) {
    const t = T[id];
    const e = lastStep(t);
    if (e.type === 'approved') { t.events.push({ type: 'reopened', who: 'me', when: 'gerade eben' }); return; }
    t.events.splice(t.events.lastIndexOf(e), 1);
    DR[id] = { note: e.note || '', doc: e.doc || null };
  }

  /* ─────────── The bar's list: someone else's turn, finished ─────────── */
  function groups(done, { takeBack: back, open } = {}) {
    const row = (id, icon, detail, action) => ({ id, icon, title: T[id].title, detail, action, open });
    const waiting = done.filter((id) => stage(T[id]) !== 'done');
    const finished = done.filter((id) => stage(T[id]) === 'done');
    const doneText = (t) => { const l = lastStep(t); return `${l.type === 'approved' ? 'Passt' : 'Erledigt'} · ${first(l.who)}, ${l.when}`; };
    return [
      { label: 'Bei anderen', rows: waiting.map((id) => row(id, 'clock', waitingText(T[id]), canTakeBack(id) && back && { label: 'Zurückholen', fn: back })) },
      { label: 'Fertig', rows: finished.map((id) => row(id, 'check', doneText(T[id]), canTakeBack(id) && back && { label: 'Zurückholen', fn: back })) },
    ];
  }

  /* ─────────── Detail: the facts, the whole line with comments, a comment field ─────────── */
  function openDetail(id, { onEdit } = {}) {
    const t = T[id];
    const root = document.createElement('div');
    root.className = 'card-content q tk tk-detail';
    const me = (ks) => names(ks).replace(/^Du\b/, 'Ich');
    const fact = (key, val) => `<div class="row f-row"><span class="f-k">${key}</span><span class="f-v">${val}</span></div>`;
    const editable = t.from === 'me' && stage(t) !== 'done';
    root.innerHTML = `
      <header class="q-head">
        <button type="button" class="q-close" data-modal-close aria-label="Schließen">${ICONS.xmark}</button>
        <h3 class="q-title">${esc(t.title)}</h3>
        <p class="q-meta">${esc(t.area)}</p>
      </header>
      <div class="q-body">
        <div class="scroll-fade sheet-scroll">
          <div class="grp tk-facts">
            ${fact('Von', esc(me([t.from])))}
            ${fact('Für', esc(me(t.to)))}
            ${fact('Prüft', t.review ? esc(me([t.from])) : 'Niemand')}
            ${editable ? '<button type="button" class="row f-action" data-edit>Ticket bearbeiten</button>' : ''}
          </div>
          <div class="grp tl-box tk-tl"></div>
        </div>
      </div>
      <footer class="q-foot tk-compose">
        <input class="tk-input" type="text" placeholder="Kommentar" aria-label="Kommentar schreiben" />
        <button type="button" class="tk-send" aria-label="Senden" disabled>${I.up}</button>
      </footer>`;
    UI.showModal(root);
    root.parentElement.classList.add('tall');
    const sc = root.querySelector('.sheet-scroll');
    const fade = window.P.scrollFade(sc);
    const paint = () => {
      root.querySelector('.tk-tl').innerHTML = timelineHTML(t, { comments: true });
      wireDocs(root.querySelector('.tk-tl'), id);
    };
    paint();
    const input = root.querySelector('.tk-input');
    const send = root.querySelector('.tk-send');
    input.addEventListener('input', () => { send.disabled = !input.value.trim(); });
    const post = () => {
      const text = input.value.trim();
      if (!text) return;
      t.events.push({ type: 'comment', who: 'me', when: 'gerade eben', text });
      paint();
      input.value = '';
      send.disabled = true;
      fade();
      sc.scrollTo({ top: sc.scrollHeight, behavior: 'smooth' });
    };
    send.addEventListener('click', post);
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); post(); } });
    root.querySelector('[data-edit]')?.addEventListener('click', () => openForm(id, onEdit));
  }

  /* ─────────── Sheets ─────────── */
  function sheet({ title, meta, body, cta, ready, onOk, tall }) {
    const root = document.createElement('div');
    root.className = 'card-content q tk sheet';
    root.innerHTML = `
      <header class="q-head">
        <button type="button" class="q-close" data-modal-close aria-label="Abbrechen">${ICONS.xmark}</button>
        <h3 class="q-title">${title}</h3>
        ${meta ? `<p class="q-meta">${meta}</p>` : ''}
      </header>
      <div class="q-body">${body}</div>
      <footer class="q-foot"><button type="button" class="card-cta${ready ? '' : ' off'}" data-ok>${cta}</button></footer>`;
    UI.showModal(root);
    if (tall) root.parentElement.classList.add('tall');
    root.querySelector('[data-ok]').addEventListener('click', () => onOk(root));
    return root;
  }

  // A text that was handed in: read only. It is a copy frozen at hand-in.
  function openReader(doc, by) {
    const root = document.createElement('div');
    root.className = 'card-content q tk tk-read';
    root.innerHTML = `
      <header class="q-head">
        <button type="button" class="q-close" data-modal-close aria-label="Schließen">${ICONS.xmark}</button>
        <h3 class="q-title">${esc(doc.title)}</h3>
        <p class="q-meta">${esc(by)}<span class="q-sep">·</span>${wordsLabel(words(doc.body))}</p>
      </header>
      <div class="q-body"><div class="scroll-fade sheet-scroll"><div class="tk-doc">${doc.body}</div></div></div>`;
    UI.showModal(root);
    root.parentElement.classList.add('tall');
    window.P.scrollFade(root.querySelector('.sheet-scroll'));
  }

  // Your text for a ticket: title, a few formats (bold, italic, heading, list, quote), word count. Markdown underneath.
  function openEditor(id, onSave) {
    const t = T[id];
    const dr = draft(id);
    const had = !!dr.doc;
    let ed = null;
    const root = sheet({
      title: had ? 'Text bearbeiten' : 'Text schreiben',
      meta: esc(t.title),
      cta: had ? 'Sichern' : 'Anhängen',
      ready: had,
      tall: true,
      body: `
        <div class="grp tk-ed">
          <div class="row f-field"><input class="f-in f-in-title" type="text" placeholder="Titel" aria-label="Titel" value="${esc(had ? dr.doc.title : t.title)}" /></div>
          <div class="tk-ed-bar" role="toolbar" aria-label="Format">
            <button type="button" data-cmd="bold" aria-label="Fett"><b>B</b></button>
            <button type="button" data-cmd="italic" aria-label="Kursiv"><i>I</i></button>
            <button type="button" data-cmd="h3" aria-label="Zwischenüberschrift"><b>H</b></button>
            <button type="button" data-cmd="insertUnorderedList" aria-label="Liste">${I.bullets}</button>
            <button type="button" data-cmd="blockquote" aria-label="Zitat"><span class="qg">“</span></button>
            <span class="tk-ed-n"></span>
          </div>
          <div class="tk-ed-body tk-doc" contenteditable="true" role="textbox" aria-multiline="true" aria-label="Text" data-ph="Schreib hier deinen Text …"></div>
        </div>`,
      onOk: (r) => {
        if (!words(ed.innerHTML)) { ed.focus(); return; }
        dr.doc = { title: r.querySelector('.f-in-title').value.trim() || t.title, body: ed.innerHTML.trim() };
        UI.closeModal();
        if (onSave) onSave();
      },
    });
    root.classList.add('tk-editor');
    ed = root.querySelector('.tk-ed-body');
    ed.innerHTML = had ? dr.doc.body : '';
    const block = () => String(document.queryCommandValue('formatBlock') || '').toLowerCase();
    const sync = () => {
      const n = words(ed.innerHTML);
      root.querySelector('.tk-ed-n').textContent = n ? wordsLabel(n) : '';
      root.querySelector('[data-ok]').classList.toggle('off', !n);
      if (!ed.textContent.trim() && !ed.querySelector('li')) ed.innerHTML = '';
      const inside = document.activeElement === ed;
      root.querySelectorAll('[data-cmd]').forEach((b) => {
        const c = b.dataset.cmd;
        b.classList.toggle('on', inside && (c === 'h3' || c === 'blockquote' ? block() === c : document.queryCommandState(c)));
      });
    };
    root.querySelectorAll('[data-cmd]').forEach((b) => {
      b.addEventListener('mousedown', (e) => e.preventDefault()); // keep the selection
      b.addEventListener('click', () => {
        ed.focus();
        document.execCommand('defaultParagraphSeparator', false, 'p');
        const c = b.dataset.cmd;
        if (c === 'h3' || c === 'blockquote') document.execCommand('formatBlock', false, block() === c ? 'p' : c);
        else document.execCommand(c);
        sync();
      });
    });
    ed.addEventListener('focus', () => document.execCommand('defaultParagraphSeparator', false, 'p'));
    ['input', 'keyup', 'mouseup', 'blur'].forEach((ev) => ed.addEventListener(ev, sync));
    sync();
    if (!had) setTimeout(() => ed.focus(), 320);
  }

  // ✕ on a check: say what should change (required).
  function openChanges(id, onDone) {
    const t = T[id];
    const who = names(others(t));
    const root = sheet({
      title: `Was soll ${esc(who)} ändern?`,
      meta: esc(t.title),
      cta: `An ${esc(who)} zurück`,
      ready: false,
      body: `
        <div class="grp"><div class="row f-field"><textarea class="f-in" rows="5" placeholder="Zum Beispiel: Bildunterschrift Rom fehlt noch." aria-label="Was soll ${esc(who)} ändern?"></textarea></div></div>
        <p class="f-note">${esc(who)} ${plural(others(t), 'sieht', 'sehen')} das als neuen Schritt auf der Karte und ${plural(others(t), 'gibt', 'geben')} danach wieder bei dir ab.</p>`,
      onOk: (r) => {
        const text = r.querySelector('textarea').value.trim();
        if (!text) { r.querySelector('textarea').focus(); return; }
        UI.closeModal();
        onDone(text);
      },
    });
    const ta = root.querySelector('textarea');
    ta.addEventListener('input', () => root.querySelector('[data-ok]').classList.toggle('off', !ta.value.trim()));
    setTimeout(() => ta.focus(), 320);
  }

  /* ─────────── Neues Ticket / bearbeiten ─────────── */
  function openForm(editId, onDone) {
    const t = editId ? T[editId] : null;
    const desc = t ? (t.events.find((e) => e.type === 'created') || {}).text || '' : '';
    const f = { to: new Set(t ? t.to : []), review: t ? t.review : true };
    const root = sheet({
      title: t ? 'Ticket bearbeiten' : 'Neues Ticket',
      cta: t ? 'Sichern' : 'Senden',
      ready: false,
      tall: true,
      body: `
        <div class="scroll-fade sheet-scroll">
          <div class="grp">
            <div class="row f-field"><textarea class="f-in f-in-title" rows="2" placeholder="Was ist zu tun?" aria-label="Was ist zu tun?">${t ? esc(t.title) : ''}</textarea></div>
            <div class="row f-field"><textarea class="f-in" rows="3" placeholder="Details (optional)" aria-label="Details">${esc(desc)}</textarea></div>
          </div>
          <div class="grp">
            <button type="button" class="row f-row" data-to aria-expanded="false"><span class="f-k">Für</span><span class="f-v" data-to-v></span>${I.chevs}</button>
            <div class="f-pick" hidden>${PICK_ORDER.map((k) => `
              <button type="button" class="row f-person" data-person="${k}">${av(k)}<span class="f-person-n">${k === 'me' ? 'Ich' : esc(PEOPLE[k])}</span><span class="f-check">${I.check}</span></button>`).join('')}
            </div>
            <label class="row f-row"><span class="f-k">Bereich</span>
              <span class="f-select-wrap"><select class="f-select" data-area>${AREAS.map((a) => `<option${t && a === t.area ? ' selected' : ''}>${a}</option>`).join('')}</select>${I.chevs}</span></label>
            <div class="row f-row"><span class="f-k">Fällig</span>
              ${window.P.pill('date', '2026-12-12', 'data-due aria-label="Fällig am"').replace('<span class="f-pill">', `<span class="f-pill"${t && t.due ? '' : ' hidden'}>`)}
              <button type="button" class="sw" role="switch" aria-checked="${!!(t && t.due)}" data-due-sw aria-label="Fälligkeit"></button></div>
          </div>
          <div class="grp">
            <div class="row f-row"><span class="f-k">Ich prüfe das Ergebnis</span>
              <button type="button" class="sw" role="switch" aria-checked="${f.review}" data-review-sw aria-label="Ich prüfe das Ergebnis"></button></div>
          </div>
          <p class="f-note" data-review-note></p>
        </div>`,
      onOk: (r) => {
        const $$ = (s) => r.querySelector(s);
        const title = $$('.f-in-title').value.trim();
        const to = PICK_ORDER.filter((k) => f.to.has(k));
        if (!title || !to.length) { r.parentElement.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-8px)' }, { transform: 'translateX(7px)' }, { transform: 'translateX(-4px)' }, { transform: 'translateX(0)' }], { duration: 360 }); return; }
        const text = r.querySelectorAll('.f-in')[1].value.trim();
        const dueOn = $$('[data-due-sw]').getAttribute('aria-checked') === 'true';
        const due = dueOn ? { label: `bis ${new Date($$('[data-due]').value || '2026-12-12').toLocaleDateString('de-DE', { day: 'numeric', month: 'short' })}` } : null;
        const selfOnly = to.every((k) => k === 'me');
        const fields = { title, area: $$('[data-area]').value, to, due, review: f.review && !selfOnly };
        let id = editId;
        if (t) {
          Object.assign(t, fields);
          const c = t.events.find((e) => e.type === 'created');
          if (c) c.text = text;
        } else {
          id = `n${nextNo}`;
          T[id] = Object.assign({ no: nextNo++, from: 'me', events: [{ type: 'created', who: 'me', when: 'gerade eben', text }] }, fields);
        }
        UI.closeModal();
        onDone && onDone(id, !t);
      },
    });
    const $$ = (s) => root.querySelector(s);
    const fade = window.P.scrollFade($$('.sheet-scroll'));
    window.P.wirePills(root);
    const people = $$('.f-pick');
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
        ? 'Für dich selbst gibt es keine Prüfung.'
        : f.review
          ? 'Wenn es abgegeben ist, prüfst du es: ✓ passt oder ✕ ändern lassen.'
          : 'Ohne Prüfung ist das Ticket fertig, sobald es erledigt ist.';
      $$('[data-ok]').classList.toggle('off', !($$('.f-in-title').value.trim() && to.length));
      $$('[data-ok]').textContent = t ? 'Sichern' : selfOnly ? 'Anlegen' : 'Senden';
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
      $$('[data-due]').parentElement.hidden = !on;
    });
    $$('[data-review-sw]').addEventListener('click', (e) => { if (!e.currentTarget.disabled) { f.review = !f.review; update(); } });
    $$('.f-in-title').addEventListener('input', update);
    update();
    setTimeout(() => { if (!t) $$('.f-in-title').focus(); }, 320);
  }

  window.Tickets = {
    T, INITIAL, ORDER: INITIAL.open, I, names, render, groups, turn: (id) => turn(T[id]), label: (id) => T[id].title,
    submit, approve, requestChanges, takeBack, canTakeBack, restore, openDetail, openForm, openChanges, openReader,
    timelineHTML: (id, o) => timelineHTML(T[id], o),
  };
})();
