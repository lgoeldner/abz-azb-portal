'use strict';
/* Verwaltung (admins only): Personen, Protokoll, E-Mail, Bereiche. Data: data.js.
   API: /admin/users, /admin/audit, /admin/status, /admin/email/*, /admin/areas. */
(function () {
  const { ICONS, UI } = window.P;
  const Pl = window.Polls;
  const D = window.D;
  const esc = Pl.esc;
  const chev = Pl.I.chevR;
  const ROLE = { student: 'Jahrgang', manager: 'Redaktion', admin: 'Administration' };
  const plus = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5.5v13M5.5 12h13"/></svg>';
  const acc = (id) => D.ACCOUNTS.find((a) => a.id === id);
  const admins = () => D.ACCOUNTS.filter((a) => a.role === 'admin' && a.admitted);

  /* ─────────── Personen ─────────── */
  function renderPeople(host, sub) {
    let q = '';
    const paint = () => {
      const match = (a) => !q || `${a.name} ${a.email}`.toLowerCase().includes(q);
      const waiting = D.ACCOUNTS.filter((a) => !a.admitted && match(a));
      const team = D.ACCOUNTS.filter((a) => a.admitted && a.role !== 'student' && match(a));
      const rest = D.ACCOUNTS.filter((a) => a.admitted && a.role === 'student' && match(a));
      const rowP = (a) => `<button type="button" class="irow prow" data-p="${a.id}"><span class="av">${a.name.split(' ').map((w) => w[0]).join('')}</span>
        <span class="p-main"><span class="p-title">${esc(a.name)}${a.id === 'me' ? ' (du)' : ''}</span><span class="p-sub">${[a.role !== 'student' ? ROLE[a.role] : '', a.cohort ? '' : 'Gast', a.grants.length ? `verwaltet ${a.grants.length}` : ''].filter(Boolean).join(' · ') || esc(a.email)}</span></span>${chev}</button>`;
      const list = document.querySelector('[data-people]');
      list.innerHTML = `
        ${waiting.length ? `<section class="sec"><div class="sec-head"><h2 class="section-title">Warten auf Freigabe</h2></div><div class="ig">${waiting.map((a) => `
          <div class="irow prow"><span class="av">${a.name.split(' ').map((w) => w[0]).join('')}</span><span class="p-main"><span class="p-title">${esc(a.name)}</span><span class="p-sub">${esc(a.email)}</span></span>
            <button type="button" class="row-btn" data-admit="${a.id}">Freigeben</button></div>`).join('')}</div>
          <p class="sec-foot">Erst nach der Freigabe kommen sie ins Portal.</p></section>` : ''}
        ${team.length ? `<section class="sec"><div class="sec-head"><h2 class="section-title">Redaktion</h2></div><div class="ig">${team.map(rowP).join('')}</div></section>` : ''}
        ${rest.length ? `<section class="sec"><div class="sec-head"><h2 class="section-title">Jahrgang</h2></div><div class="ig">${rest.map(rowP).join('')}</div></section>` : ''}
        ${!waiting.length && !team.length && !rest.length ? '<section class="sec"><p class="sec-foot">Niemand gefunden.</p></section>' : ''}`;
      list.querySelectorAll('[data-p]').forEach((b) => b.addEventListener('click', () => openPerson(acc(b.dataset.p), paint)));
      list.querySelectorAll('[data-admit]').forEach((b) => b.addEventListener('click', () => {
        const a = acc(b.dataset.admit);
        a.admitted = true;
        paint();
        UI.toast(`${a.name} ist freigegeben`, 'Rückgängig', () => { a.admitted = false; paint(); });
      }));
      const cohort = D.ACCOUNTS.filter((a) => a.admitted && a.cohort).length;
      sub.textContent = `${cohort} im Jahrgang · ${D.ACCOUNTS.filter((a) => a.admitted && a.role !== 'student').length} in der Redaktion${D.ACCOUNTS.some((a) => !a.admitted) ? ` · ${D.ACCOUNTS.filter((a) => !a.admitted).length} warten` : ''}`;
    };
    host.innerHTML = `<label class="f-search page-search">${Pl.I.search}<input type="search" placeholder="Name oder E-Mail" aria-label="Person suchen" autocomplete="off" /></label><div data-people></div>
      <section class="sec"><p class="sec-foot">Neue Konten legt die Administration über die Kommandozeile an. Hier gibst du sie frei und verteilst Rollen.</p></section>`;
    host.querySelector('input').addEventListener('input', (e) => { q = e.target.value.trim().toLowerCase(); paint(); });
    paint();
  }

  function openPerson(a, onChange) {
    const self = a.id === 'me';
    const root = document.createElement('div');
    root.className = 'card-content q sheet';
    root.innerHTML = `
      <header class="q-head">
        <button type="button" class="q-close" data-modal-close aria-label="Schließen">${ICONS.xmark}</button>
        <h3 class="q-title">${esc(a.name)}</h3>
      </header>
      <div class="q-body"><div class="scroll-fade sheet-scroll"></div></div>`;
    UI.showModal(root);
    root.parentElement.classList.add('tall');
    const sc = root.querySelector('.sheet-scroll');
    window.P.scrollFade(sc);
    const paint = () => {
      const grantNames = a.grants.map((g) => (D.COLLECTIONS.find((c) => c.id === g) || D.POLLS.find((p) => p.id === g) || {}).name).filter(Boolean);
      sc.innerHTML = `
        <div class="grp">
          <div class="row f-row"><span class="f-k">E-Mail</span><span class="f-v">${esc(a.email)}</span></div>
        </div>
        <div class="grp acts">
          <button type="button" class="row f-row act nav" data-role${self ? ' disabled' : ''}><span class="f-k">Rolle</span><span class="f-v">${ROLE[a.role]}</span>${self ? '' : Pl.I.chevs}</button>
          <div class="row f-row"><span class="f-k">Zugang freigegeben</span><button type="button" class="sw" role="switch" aria-checked="${a.admitted}" data-admit aria-label="Zugang freigegeben"${self ? ' disabled' : ''}></button></div>
          <div class="row f-row"><span class="f-k">Gehört zum Jahrgang</span><button type="button" class="sw" role="switch" aria-checked="${a.cohort}" data-cohort aria-label="Gehört zum Jahrgang"></button></div>
        </div>
        <p class="f-note">${a.cohort ? 'Kann abstimmen, steht in Personenwahlen zur Wahl und zählt bei der Beteiligung.' : 'Gast: kann alles lesen und beitragen, aber nicht abstimmen und steht nicht zur Wahl.'}${self ? ' Deine eigene Rolle und deinen Zugang kann nur eine andere Person ändern.' : ''}</p>
        ${a.role === 'manager' ? `<div class="grp acts"><button type="button" class="row f-row act nav" data-grants><span class="f-k">Verwaltet</span><span class="f-v">${grantNames.length ? `${grantNames.length} ${grantNames.length === 1 ? 'Sammlung' : 'Sammlungen'}` : 'Keine'}</span>${chev}</button></div>
          <p class="f-note">Wer eine Sammlung verwaltet, kann sie bearbeiten und Anmerkungen schreiben. Lesen kann die Redaktion alles.</p>` : ''}
        <div data-del></div>`;
      const role = sc.querySelector('[data-role]:not([disabled])');
      if (role) role.addEventListener('click', () => UI.popMenu(role, Object.entries(ROLE).map(([k, v]) => ({ label: v, checked: a.role === k, fn: () => changeRole(a, k, paint, onChange) }))));
      const adm = sc.querySelector('[data-admit]:not([disabled])');
      if (adm) adm.addEventListener('click', async () => {
        if (a.admitted) {
          if (a.role === 'admin' && admins().length < 2) { UI.toast('Die letzte Administration kann nicht gesperrt werden'); return; }
          const ok = await UI.confirm({ title: `Zugang von ${a.name} sperren?`, text: 'Die Person wird sofort abgemeldet und kommt erst nach erneuter Freigabe wieder ins Portal. Beiträge und Stimmen bleiben erhalten.', ok: 'Sperren', destructive: true });
          if (!ok) return;
        }
        a.admitted = !a.admitted;
        paint();
        onChange();
        UI.toast(a.admitted ? 'Zugang freigegeben' : 'Zugang gesperrt');
      });
      sc.querySelector('[data-cohort]').addEventListener('click', () => { a.cohort = !a.cohort; paint(); onChange(); });
      const gr = sc.querySelector('[data-grants]');
      if (gr) gr.addEventListener('click', () => pickGrants(a, () => { paint(); onChange(); }));
      if (!self) Pl.actionRows(sc.querySelector('[data-del]'), [[{ label: 'Person löschen', destructive: true, fn: () => deletePerson(a, onChange) }]]);
    };
    paint();
  }
  async function changeRole(a, role, paint, onChange) {
    if (role === a.role) return;
    if (a.role === 'admin' && admins().length < 2) { UI.toast('Es muss mindestens eine Administration geben'); return; }
    const ok = await UI.confirm({ title: `${a.name} wird zu ${ROLE[role]}?`, text: 'Die Rolle ändert sich sofort. Die Administration kann Rollen jederzeit wieder ändern.', ok: 'Ändern' });
    if (!ok) return;
    a.role = role;
    if (role !== 'manager') a.grants = [];
    paint();
    onChange();
  }
  // Which Sammlungen (polls included) a Redaktion member may edit.
  function pickGrants(a, done) {
    const all = [...D.POLLS.filter((p) => p.status !== 'draft'), ...D.COLLECTIONS];
    const sel = new Set(a.grants);
    const root = UI.sheet({
      title: 'Verwaltet',
      cta: 'Fertig',
      tall: true,
      body: `<div class="scroll-fade sheet-scroll"><div class="grp f-pick">${all.map((c) => `
        <button type="button" class="row f-person" data-g="${c.id}"><span class="f-person-n">${esc(c.name)}</span><span class="f-check">${Pl.I.check}</span></button>`).join('')}</div></div>`,
      onOk: () => { a.grants = [...sel]; UI.closeModal(); done(); },
    });
    const paint = () => root.querySelectorAll('[data-g]').forEach((b) => b.classList.toggle('sel', sel.has(b.dataset.g)));
    root.querySelectorAll('[data-g]').forEach((b) => b.addEventListener('click', () => { sel.has(b.dataset.g) ? sel.delete(b.dataset.g) : sel.add(b.dataset.g); paint(); }));
    window.P.scrollFade(root.querySelector('.sheet-scroll'));
    paint();
  }
  // Deleting is only for accounts without any trace (contributions, votes, tickets …); otherwise block access.
  async function deletePerson(a, onChange) {
    if (a.content) {
      await UI.confirm({ title: 'Löschen geht hier nicht', text: `${a.name} hat schon Beiträge, Stimmen oder Tickets. Sperre stattdessen den Zugang, dann bleibt alles nachvollziehbar.`, ok: 'Verstanden', cancel: 'Abbrechen' });
      return;
    }
    const ok = await UI.confirm({ title: `${a.name} löschen?`, text: 'Das Konto wird dauerhaft entfernt. Das kann nicht rückgängig gemacht werden.', ok: 'Löschen', destructive: true });
    if (!ok) return;
    D.ACCOUNTS.splice(D.ACCOUNTS.indexOf(a), 1);
    UI.closeAllModals();
    onChange();
    UI.toast('Person gelöscht');
  }

  /* ─────────── Protokoll ─────────── */
  const ACTION = {
    'submission.created': 'Beitrag eingereicht', 'submission.updated': 'Beitrag geändert', 'submission.status': 'Beitragsstatus geändert',
    'attachment.created': 'Datei hinzugefügt', 'attachment.deleted': 'Datei entfernt', 'poll.created': 'Sammlung erstellt', 'poll.updated': 'Sammlung geändert',
    'poll.status': 'Sammlungsstatus geändert', 'user.updated': 'Zugang geändert', 'user.deleted': 'Person gelöscht', 'category.created': 'Sammlung erstellt',
    'category.updated': 'Sammlung geändert', 'correction.created': 'Korrektur angefragt', 'correction.resolved': 'Korrektur erledigt',
    'ticket.created': 'Ticket erstellt', 'ticket.updated': 'Ticket geändert', 'ticket.reviewed': 'Ticket abgenommen', 'area.created': 'Bereich erstellt',
    'area.updated': 'Bereich geändert', 'document.created': 'Dokument angelegt', 'document.updated': 'Dokument bearbeitet', 'document.deleted': 'Dokument gelöscht',
  };
  function renderLog(host) {
    const days = [...new Set(D.AUDIT.map((e) => e.day))];
    host.innerHTML = `
      <section class="sec"><div class="ig">
        <div class="irow vrow"><span class="sdot ${D.SYSTEM.backupStale ? 'warn' : 'ok'}"></span><span class="v-label">${D.SYSTEM.backupStale ? 'Sicherung prüfen' : 'Sicherung aktuell'}</span><span class="nav-val">${esc(D.SYSTEM.backupLast)}</span></div>
        <div class="irow vrow"><span class="sdot none"></span><span class="v-label">Dateispeicher</span><span class="nav-val">${(D.SYSTEM.uploadMB / 1024).toFixed(1).replace('.', ',')} GB belegt</span></div>
      </div><p class="sec-foot">Datenbank und Dateien werden jede Nacht zusammen gesichert.</p></section>
      ${days.map((d) => `<section class="sec"><div class="sec-head"><h2 class="section-title">${esc(d)}</h2></div><div class="ig">${D.AUDIT.filter((e) => e.day === d).map((e) => `
        <div class="irow prow log-row"><span class="p-main"><span class="p-title">${esc(ACTION[e.action] || e.action)}</span><span class="p-sub">${esc(e.actor)} · ${esc(e.entity)}</span></span><span class="p-num">${esc(e.time)}</span></div>`).join('')}</div></section>`).join('')}
      <section class="sec"><p class="sec-foot">Die letzten 200 Einträge. Inhalte, Stimmen und Zugangsdaten stehen nie im Protokoll.</p></section>`;
  }

  /* ─────────── E-Mail ─────────── */
  const KIND = { login: 'Anmeldung', reminder: 'Erinnerung' };
  const MSTATUS = { accepted: 'Angenommen', delivered: 'Zugestellt', failed: 'Fehlgeschlagen' };
  function renderEmail(host) {
    const E = D.EMAIL;
    let kind = 'all';
    let status = 'all';
    const st = E.settings;
    const pct = Math.min(100, Math.round(((E.used + E.reserved) / st.daily) * 100));
    const paintLog = () => {
      const rows = E.messages.filter((m) => (kind === 'all' || m.kind === kind) && (status === 'all' || m.status === status));
      const host2 = host.querySelector('[data-log]');
      host2.innerHTML = rows.length ? `<div class="ig">${rows.map((m) => `
        <button type="button" class="irow prow" data-m="${m.id}"><span class="p-main"><span class="p-title">${esc(m.to)}</span><span class="p-sub">${KIND[m.kind]} · ${esc(m.when)}</span></span>
          <span class="chip ${m.status === 'failed' ? 'rejected' : m.status === 'delivered' ? 'accepted' : ''}">${MSTATUS[m.status]}</span>${chev}</button>`).join('')}</div>` : '<p class="sec-foot">Keine E-Mails mit diesem Filter.</p>';
      host2.querySelectorAll('[data-m]').forEach((b) => b.addEventListener('click', () => openMessage(E.messages.find((m) => m.id === b.dataset.m))));
      host.querySelector('[data-status]').querySelector('.f-v').textContent = status === 'all' ? 'Alle' : MSTATUS[status];
    };
    host.innerHTML = `
      <section class="sec">
        <div class="ig">
          <div class="quota"><div class="quota-top"><span class="quota-n">${E.used + E.reserved}</span><span class="quota-of">von ${st.daily} heute</span></div>
            <div class="bar-track"><i class="bar-fill grown" style="--w:${pct}%;background:var(--blue)"></i></div>
            <div class="quota-legend"><span>${E.login} Anmeldungen</span><span>${E.reminder} Erinnerungen</span><span>${E.reserved} reserviert</span></div></div>
          <div class="irow vrow"><span class="v-label">Anbieter</span><span class="nav-val">${esc(E.provider)}, ${E.configured ? 'eingerichtet' : 'nicht eingerichtet'}</span></div>
          <div class="irow vrow"><span class="v-label">Guthaben beim Anbieter</span><span class="nav-val">${E.credits}</span></div>
          <div class="irow vrow"><span class="v-label">Wartend / fehlgeschlagen</span><span class="nav-val">${E.pending} / ${E.failed}</span></div>
        </div>
        <p class="sec-foot">Gezählt vom Portal für den ${esc(E.day)} (UTC). Anmeldelinks haben eine eigene Reserve, damit sich immer jemand anmelden kann.</p>
      </section>
      <section class="sec"><div class="sec-head"><h2 class="section-title">Grenzen</h2></div>
        <div class="ig">
          ${[['daily', 'Tageslimit'], ['reminders', 'Davon Erinnerungen'], ['loginReserve', 'Reserve für Anmeldungen']].map(([k, l]) => `
            <div class="irow vrow"><span class="v-label">${l}</span><input class="num-in" type="number" inputmode="numeric" min="0" max="300" value="${st[k]}" data-n="${k}" aria-label="${l}" /></div>`).join('')}
          <div class="irow vrow"><span class="v-label">Erinnerungen pausieren</span><button type="button" class="sw" role="switch" aria-checked="${st.pauseReminders}" data-p="pauseReminders" aria-label="Erinnerungen pausieren"></button></div>
          <div class="irow vrow"><span class="v-label">Alle E-Mails pausieren</span><button type="button" class="sw" role="switch" aria-checked="${st.pauseAll}" data-p="pauseAll" aria-label="Alle E-Mails pausieren"></button></div>
        </div>
        <p class="sec-foot" data-warn>${st.pauseAll ? 'Achtung: Dann kommen auch keine Anmeldelinks mehr an.' : 'Die Werte der Einrichtung sind die Obergrenze.'}</p>
      </section>
      <section class="sec"><div data-acts></div></section>
      <section class="sec"><div class="sec-head"><h2 class="section-title">Versandprotokoll</h2></div>
        <div class="f-seg page-seg" role="radiogroup" aria-label="Art">${[['all', 'Alle'], ['login', 'Anmeldung'], ['reminder', 'Erinnerung']].map(([k, l]) => `<button type="button" role="radio" aria-checked="${k === kind}" data-k="${k}">${l}</button>`).join('')}</div>
        <div class="ig after-list"><button type="button" class="irow vrow" data-status><span class="v-label">Status</span><span class="f-v nav-val">Alle</span>${Pl.I.chevs}</button></div>
        <div class="after-list" data-log></div>
        <p class="sec-foot">Empfänger sind gekürzt. Inhalte der E-Mails werden nicht gespeichert.</p>
      </section>`;
    host.querySelectorAll('[data-n]').forEach((i) => i.addEventListener('change', () => { st[i.dataset.n] = Math.max(0, Math.min(300, Number(i.value) || 0)); i.value = st[i.dataset.n]; UI.toast('Gesichert'); }));
    host.querySelectorAll('[data-p]').forEach((b) => b.addEventListener('click', async () => {
      const k = b.dataset.p;
      if (k === 'pauseAll' && !st.pauseAll && !(await UI.confirm({ title: 'Alle E-Mails pausieren?', text: 'Dann kommen auch keine Anmeldelinks mehr an. Wer keinen Passkey hat, kann sich nicht anmelden.', ok: 'Pausieren', destructive: true }))) return;
      st[k] = !st[k];
      b.setAttribute('aria-checked', String(st[k]));
      host.querySelector('[data-warn]').textContent = st.pauseAll ? 'Achtung: Dann kommen auch keine Anmeldelinks mehr an.' : 'Die Werte der Einrichtung sind die Obergrenze.';
    }));
    host.querySelectorAll('[data-k]').forEach((b) => b.addEventListener('click', () => {
      kind = b.dataset.k;
      host.querySelectorAll('[data-k]').forEach((x) => x.setAttribute('aria-checked', String(x.dataset.k === kind)));
      paintLog();
    }));
    const sb = host.querySelector('[data-status]');
    sb.addEventListener('click', () => UI.popMenu(sb, [['all', 'Alle'], ...Object.entries(MSTATUS)].map(([k, l]) => ({ label: l, checked: status === k, fn: () => { status = k; paintLog(); } }))));
    Pl.actionRows(host.querySelector('[data-acts]'), [[
      { label: 'Anbieterstatus abgleichen', fn: () => UI.toast('Abgeglichen: 1 Rückmeldung neu') },
      { label: 'Erinnerungen vorschauen', fn: () => UI.toast('14 Personen bekämen heute eine Erinnerung') },
    ]]);
    paintLog();
  }
  function openMessage(m) {
    const root = document.createElement('div');
    root.className = 'card-content q sheet';
    root.innerHTML = `
      <header class="q-head"><button type="button" class="q-close" data-modal-close aria-label="Schließen">${ICONS.xmark}</button><h3 class="q-title">${esc(m.to)}</h3></header>
      <div class="q-body"><div class="scroll-fade sheet-scroll">
        <div class="grp">
          <div class="row f-row"><span class="f-k">Art</span><span class="f-v">${KIND[m.kind]}</span></div>
          <div class="row f-row"><span class="f-k">Status</span><span class="f-v">${MSTATUS[m.status]}</span></div>
        </div>
        <h4 class="sub-head">Versandversuche</h4>
        <div class="grp">${m.attempts.map(([what, t]) => `<div class="row f-row"><span class="f-k">${esc(what)}</span><span class="f-v">${esc(t)}</span></div>`).join('')}</div>
      </div></div>`;
    UI.showModal(root);
  }

  /* ─────────── Bereiche ─────────── */
  function renderAreas(host) {
    const paint = () => {
      host.innerHTML = `<section class="sec"><div class="sec-head"><h2 class="section-title">Bereiche</h2><button class="small-btn head-btn" type="button" data-new>${plus}Neuer Bereich</button></div>
        <div class="ig">${D.AREAS.map((a, i) => `<button type="button" class="irow vrow" data-a="${i}"><span class="v-label">${esc(a)}</span>${chev}</button>`).join('')}</div>
        <p class="sec-foot">Ein Bereich ist eine Beschriftung für Tickets, damit man sieht, wozu sie gehören.</p></section>`;
      host.querySelector('[data-new]').addEventListener('click', () => editArea(null, paint));
      host.querySelectorAll('[data-a]').forEach((b) => b.addEventListener('click', () => editArea(Number(b.dataset.a), paint)));
    };
    paint();
  }
  function editArea(i, paint) {
    UI.sheet({
      title: i == null ? 'Neuer Bereich' : 'Bereich umbenennen',
      cta: i == null ? 'Anlegen' : 'Sichern',
      body: `<div class="grp"><div class="row f-field"><input class="f-in" type="text" maxlength="60" placeholder="Name" aria-label="Name" value="${i == null ? '' : esc(D.AREAS[i])}" /></div></div>
        ${i == null ? '' : '<p class="f-note">Tickets in diesem Bereich bekommen den neuen Namen.</p>'}`,
      onOk: (r) => {
        const v = r.querySelector('input').value.trim();
        if (!v || D.AREAS.some((a, j) => j !== i && a.toLowerCase() === v.toLowerCase())) { UI.shake(r); return; }
        if (i == null) D.AREAS.push(v); else D.AREAS[i] = v;
        UI.closeModal();
        paint();
      },
      focus: 'input',
    });
  }

  window.Verwaltung = { renderPeople, renderLog, renderEmail, renderAreas, waiting: () => D.ACCOUNTS.filter((a) => !a.admitted).length };
})();
