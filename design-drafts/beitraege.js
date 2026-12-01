'use strict';
/* Contributions (Beiträge) in Sammlungen of kind photo, quote, memory, idea. Data: data.js (COLLECTIONS,
   SUBMISSIONS). Schüler: your own contributions per kind, adding, editing while "Eingereicht",
   withdrawing, a correction request afterwards, the version history. Redaktion: every contribution of a
   Sammlung (search, photo album), the reader with annotations, the Sammlung's settings.
   API: /submissions, /submissions/{id}/status|revisions|corrections|attachments, /categories. */
(function () {
  const { ICONS, UI } = window.P;
  const Pl = window.Polls;
  const D = window.D;
  const esc = Pl.esc;
  const S = (inner, size, extra = '') =>
    `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" ${extra}>${inner}</svg>`;
  const I = {
    chevR: Pl.I.chevR,
    plus: S('<path d="M12 5.5v13M5.5 12h13"/>', 15, 'stroke-width="2.4"'),
    camera: S('<path d="M4.5 8.5A2 2 0 0 1 6.5 6.5h1.8l1.4-2h4.6l1.4 2h1.8a2 2 0 0 1 2 2v8.5a2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2z"/><circle cx="12" cy="12.5" r="3.4"/>', 26, 'stroke-width="1.7"'),
    up: S('<path d="M12 18.5V6M6.5 11 12 5.5l5.5 5.5"/>', 18, 'stroke-width="2.6"'),
    x: S('<path d="M7 7l10 10M17 7 7 17"/>', 13, 'stroke-width="2.6"'),
  };
  const KINDS = {
    photo: { label: 'Fotos', one: 'Foto', icon: ICONS.photo, color: 'var(--blue)' },
    quote: { label: 'Zitate', one: 'Zitat', icon: ICONS.quote, color: 'var(--orange)' },
    memory: { label: 'Erinnerungen', one: 'Erinnerung', icon: ICONS.sparkle, color: 'var(--purple)' },
    idea: { label: 'Ideen', one: 'Idee', icon: ICONS.bulb, color: 'var(--green)' },
  };
  const STATUS = { pending: 'Eingereicht', accepted: 'Angenommen', rejected: 'Abgelehnt', withdrawn: 'Zurückgezogen' };
  const cat = (id) => D.COLLECTIONS.find((c) => c.id === id);
  const subsOf = (catId) => D.SUBMISSIONS.filter((s) => s.cat === catId);
  const mine = (catId) => subsOf(catId).filter((s) => s.author === 'me');
  const ofKind = (kind) => D.COLLECTIONS.filter((c) => c.kind === kind);
  const isOpen = (c) => c.status === 'open' && (c.end == null || c.end >= 0);
  // A one-off Sammlung takes one contribution per person (withdrawn ones count, as on the server).
  const canAdd = (c) => isOpen(c) && (c.repeatable || mine(c.id).length === 0);
  function deadline(c) {
    if (c.status === 'draft') return `Entwurf · bearbeitet ${c.edited || 'gerade eben'}`;
    if (!isOpen(c)) return `Beendet${c.date ? ` am ${c.date}` : ''}`;
    if (c.end == null) return 'Ohne Enddatum';
    return c.end === 0 ? 'Endet heute' : c.end === 1 ? 'Endet morgen' : `Noch ${c.end} Tage`;
  }
  const counts = (kind) => D.SUBMISSIONS.filter((s) => s.author === 'me' && cat(s.cat).kind === kind && s.status !== 'withdrawn')
    .reduce((n, s) => n + (kind === 'photo' ? (s.photos || []).length : 1), 0);
  const allCount = (kind) => D.SUBMISSIONS.filter((s) => cat(s.cat).kind === kind && s.status !== 'withdrawn')
    .reduce((n, s) => n + (kind === 'photo' ? (s.photos || []).length : 1), 0);

  /* ─────────── Pieces ─────────── */
  // A photo: the real image when there is one (uploaded here), otherwise a soft placeholder at its ratio.
  const photo = (p, cls = '') => {
    const h = Math.round((p.seed * 137.5 + 190) % 360); // golden angle: neighbours never look alike
    return `<span class="ph ${cls}" style="--r:${p.ratio};--h:${h}">${p.url ? `<img src="${p.url}" alt="${esc(p.caption || '')}" />` : ''}</span>`;
  };
  // Loose album: natural aspect ratios, two columns (three on wide screens).
  const album = (items) => `<div class="album">${items.map(({ p, sub, n }) => `
    <button type="button" class="album-item" data-sub="${sub.id}"${n != null ? ` data-n="${n}"` : ''}>${photo(p)}${p.caption ? `<span class="album-cap">${esc(p.caption)}</span>` : ''}</button>`).join('')}</div>`;
  const statusChip = (s) => (s.status === 'pending' ? '' : `<span class="chip ${s.status}">${STATUS[s.status]}</span>`);
  // One row of a text contribution: the text itself first; quotes are set as quotes.
  function row(s, { author = false } = {}) {
    const k = cat(s.cat).kind;
    const sb = k === 'steckbrief';
    const main = k === 'quote' ? `„${esc(s.body)}“` : sb ? esc(D.byId[s.author].name) : esc(s.title);
    const sub = k === 'quote' ? esc(s.title) : sb ? `${filled(s.answers || {})} von ${totalFields} ausgefüllt` : esc(s.body);
    const who = author && !sb ? `${esc(D.byId[s.author].name)} · ` : '';
    return `<button type="button" class="irow brow${s.status === 'withdrawn' ? ' muted' : ''}" data-sub="${s.id}">
      <span class="p-main"><span class="b-text">${main}</span><span class="p-sub">${who}${sub ? `${sub} · ` : ''}${esc(s.when)}</span></span>
      ${statusChip(s)}${I.chevR}</button>`;
  }

  /* ─────────── Adding ───────────
     Photos: a drop zone. Drag them onto it, or tap it to pick them (it is the file input's label); either way
     the composer opens with them. Texts (quotes, memories, ideas) are written, not uploaded: the form sits
     right on the page (quickForm), its button lights up once it is complete. */
  function dropZone(c) {
    return `<label class="drop" data-drop="${c.id}">
      <span class="drop-art">${window.P.DOODLES.upload()}</span>
      <span class="drop-t"><span class="on-fine">Fotos hierher ziehen</span><span class="on-touch">Fotos hochladen</span></span>
      <span class="drop-s"><span class="on-fine">oder klicken, um sie auszuwählen · </span><span class="on-touch">Tippen, um sie auszuwählen · </span>bis zu zehn</span>
      <input type="file" accept="image/jpeg,image/png,image/webp" multiple hidden />
    </label>`;
  }
  // A text contribution written on the page: the composer's own form, inline, with its submit button
  function quickForm(q, c, onChange) {
    q.innerHTML = `<div data-form></div><div class="quick-foot"><button type="button" class="card-cta off" data-q-ok>Einreichen</button></div>`;
    const btn = q.querySelector('[data-q-ok]');
    const form = openComposer(c, null, onChange, { host: q.querySelector('[data-form]'), onState: (ok) => btn.classList.toggle('off', !ok) });
    btn.addEventListener('click', () => form.submit());
  }
  // Drag photos over the zone: it lights up; dropping them (or picking them) opens the composer with them
  function wireDrop(el, c, onChange) {
    const input = el.querySelector('input[type=file]');
    input.addEventListener('change', () => { if (input.files.length) openComposer(c, null, onChange, null, { files: [...input.files] }); input.value = ''; });
    let depth = 0;
    el.addEventListener('dragenter', (e) => { e.preventDefault(); depth++; el.classList.add('over'); });
    el.addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; el.classList.remove('over'); } });
    el.addEventListener('dragover', (e) => { e.preventDefault(); if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'; });
    el.addEventListener('drop', (e) => {
      e.preventDefault();
      depth = 0; el.classList.remove('over');
      const dt = e.dataTransfer;
      if (!dt) return;
      const files = [...dt.files].filter((f) => /^image\//.test(f.type));
      if (files.length) openComposer(c, null, onChange, null, { files });
    });
  }

  /* ─────────── Schüler: one kind, your own contributions ─────────── */
  function renderMine(host, kind) {
    const open = ofKind(kind).filter((c) => c.status !== 'draft' && isOpen(c));
    const closed = ofKind(kind).filter((c) => c.status === 'closed' || (c.status === 'open' && !isOpen(c)));
    // Each open Sammlung: the drop zone first (while you can still add), then what you handed in
    const section = (c) => {
      const own = mine(c.id);
      const zone = canAdd(c) ? (kind === 'photo' ? dropZone(c) : `<div class="quick" data-quick="${c.id}"></div>`) : '';
      let body = '';
      if (own.length && kind === 'photo') body = `<p class="sec-label">Von dir</p>${album(own.flatMap((s) => (s.photos || []).map((p) => ({ p, sub: s }))))}`;
      else if (own.length) body = `<p class="sec-label">Von dir</p><div class="ig">${own.map((s) => row(s)).join('')}</div>`;
      else if (!zone) body = '<p class="sec-foot">Von dir ist hier nichts.</p>';
      return `<section class="sec" data-cat="${c.id}">
        <div class="sec-head"><div class="sec-titles"><h2 class="section-title">${esc(c.name)}</h2><p class="sec-sub">${deadline(c)}${c.repeatable ? '' : ' · ein Beitrag pro Person'}</p></div></div>
        ${zone}${body}
        ${c.desc ? `<p class="sec-foot">${esc(c.desc)}</p>` : ''}
      </section>`;
    };
    host.innerHTML = open.length || closed.length
      ? `${open.map(section).join('')}${closed.length ? `<section class="sec"><div class="sec-head"><h2 class="section-title">Beendet</h2></div>
          ${closed.map((c) => `<p class="sec-label">${esc(c.name)} · ${deadline(c)}</p>${kind === 'photo'
            ? (mine(c.id).length ? album(mine(c.id).flatMap((s) => (s.photos || []).map((p) => ({ p, sub: s })))) : '<p class="sec-foot">Von dir ist hier nichts.</p>')
            : (mine(c.id).length ? `<div class="ig">${mine(c.id).map((s) => row(s)).join('')}</div>` : '<p class="sec-foot">Von dir ist hier nichts.</p>')}`).join('')}</section>` : ''}`
      : `<section class="sec"><p class="sec-foot">Gerade sammelt die Redaktion keine ${KINDS[kind].label}.</p></section>`;
    const again = () => renderMine(host, kind);
    host.querySelectorAll('[data-drop]').forEach((z) => wireDrop(z, cat(z.dataset.drop), again));
    host.querySelectorAll('[data-quick]').forEach((q) => quickForm(q, cat(q.dataset.quick), again));
    host.querySelectorAll('[data-sub]').forEach((b) => b.addEventListener('click', () => openOwn(D.SUBMISSIONS.find((s) => s.id === b.dataset.sub), again)));
  }

  /* ─────────── Composer: new (a sheet) or, while Eingereicht, the form on your contribution's page ───────────
     inline: { host, onState(canSave) }: no sheet; the page shows "Änderung sichern", which lights up once
     something changed and the form is complete. Returns { submit }. */
  // prefill: { files } (photos dropped or picked on a drop zone) or { text } (a text dropped on one)
  function openComposer(c, s, onChange, inline = null, prefill = null) {
    const k = c.kind;
    const f = s ? { title: s.title, body: s.body, context: s.context, photos: (s.photos || []).map((p) => ({ ...p })) } : { title: '', body: '', context: '', photos: [] };
    if (prefill && prefill.text) f.body = prefill.text.trim();
    const fields = {
      quote: () => `<div class="grp"><div class="row f-field quote-field"><textarea class="f-in" rows="3" placeholder="Dieser eine Satz …" data-f="body" aria-label="Zitat">${esc(f.body)}</textarea></div>
          <div class="row f-field"><input class="f-in" type="text" placeholder="Zitat von (Name oder Quelle)" data-f="title" aria-label="Zitat von" maxlength="200" value="${esc(f.title)}" /></div></div>`,
      text: () => `<div class="grp"><div class="row f-field"><input class="f-in f-in-title" type="text" placeholder="Titel" data-f="title" aria-label="Titel" maxlength="200" value="${esc(f.title)}" /></div>
          <div class="row f-field"><textarea class="f-in" rows="6" placeholder="${k === 'idea' ? 'Deine Idee' : 'Was ist passiert?'}" data-f="body" aria-label="Dein Beitrag">${esc(f.body)}</textarea></div></div>`,
      photo: () => `<div class="grp ph-pick">${f.photos.map((p, i) => `
          <div class="ph-item">${photo(p, 'ph-thumb')}<button type="button" class="ph-rm hit" data-rm="${i}" aria-label="Foto entfernen">${I.x}</button>
            <input class="f-in ph-cap" type="text" placeholder="Bildtext (optional)" data-cap="${i}" value="${esc(p.caption || '')}" aria-label="Bildtext" maxlength="2000" /></div>`).join('')}
          ${f.photos.length < 10 ? `<label class="ph-add">${I.camera}<span>${f.photos.length ? 'Weitere Fotos' : 'Fotos auswählen'}</span><input type="file" accept="image/jpeg,image/png,image/webp" multiple hidden /></label>` : ''}
        </div><p class="f-note">Bis zu zehn Fotos, je höchstens 20 MB. Nur Fotos, die du verwenden darfst und mit denen die Abgebildeten einverstanden sind.</p>
        <div class="grp"><div class="row f-field"><input class="f-in" type="text" placeholder="Titel (optional)" data-f="title" aria-label="Titel" maxlength="200" value="${esc(f.title)}" /></div></div>`,
    };
    if (inline) inline.host.innerHTML = '<div class="pstack flat bc"></div>';
    const root = inline ? inline.host : UI.sheet({
      title: k === 'photo' ? 'Fotos hinzufügen' : `${KINDS[k].one} hinzufügen`,
      cta: s ? 'Sichern' : 'Einreichen',
      ready: false,
      tall: true,
      body: '<div class="scroll-fade sheet-scroll bc"></div>',
      onOk: () => submit(),
    });
    const host = root.querySelector('.bc');
    const fade = inline ? () => {} : window.P.scrollFade(host);
    const valid = () => (k === 'photo' ? f.photos.length > 0 : f.body.trim() && (k !== 'quote' || f.title.trim()) && (k === 'quote' || f.title.trim()));
    const snap = () => JSON.stringify([f.title.trim(), f.body.trim(), f.context.trim(), f.photos.map((p) => [p.id, (p.caption || '').trim()])]);
    const saved = snap();
    const validate = () => (inline ? inline.onState(!!valid() && snap() !== saved) : root.querySelector('[data-ok]').classList.toggle('off', !valid()));
    function paint() {
      host.innerHTML = `${(k === 'quote' ? fields.quote : k === 'photo' ? fields.photo : fields.text)()}
        <div class="grp"><div class="row f-field"><textarea class="f-in" rows="2" placeholder="Kontext und Hinweise (optional): Wer, wann, wo?" data-f="context" aria-label="Kontext und Hinweise" maxlength="5000">${esc(f.context)}</textarea></div></div>
        <p class="f-note">Für „${esc(c.name)}“. ${s ? 'Die vorige Fassung bleibt im Verlauf.' : 'Bis die Redaktion die Sammlung schließt, kannst du deinen Beitrag ändern oder zurückziehen.'}</p>`;
      host.querySelectorAll('[data-f]').forEach((el) => el.addEventListener('input', () => { f[el.dataset.f] = el.value; grow(); validate(); }));
      host.querySelectorAll('[data-cap]').forEach((el) => el.addEventListener('input', () => { f.photos[Number(el.dataset.cap)].caption = el.value; }));
      host.querySelectorAll('[data-rm]').forEach((b) => b.addEventListener('click', () => { f.photos.splice(Number(b.dataset.rm), 1); paint(); }));
      const file = host.querySelector('input[type=file]');
      if (file) file.addEventListener('change', () => addFiles([...file.files]));
      grow();
      validate();
      requestAnimationFrame(fade);
    }
    const grow = () => host.querySelectorAll('textarea').forEach((t) => { t.style.height = 'auto'; t.style.height = `${t.scrollHeight}px`; });
    function addFiles(list) {
      list.slice(0, 10 - f.photos.length).forEach((fl, i) => {
        const p = { id: `up${Date.now()}${i}`, seed: Date.now() % 97 + i, ratio: 1.33, caption: '', url: URL.createObjectURL(fl) };
        f.photos.push(p);
        const img = new Image();
        img.onload = () => { p.ratio = img.naturalWidth / img.naturalHeight; paint(); };
        img.src = p.url;
      });
      if (!f.title && list[0]) f.title = list[0].name.replace(/\.[^.]+$/, '');
      paint();
    }
    function submit() {
      if (!valid()) { UI.shake(inline ? host : root); return; }
      if (inline && snap() === saved) return;
      if (s) {
        (s.revisions = s.revisions || []).push({ version: s.revisions.length + 1, when: s.when, title: s.title, body: s.body, context: s.context, photos: s.photos });
        Object.assign(s, { title: f.title.trim(), body: f.body.trim(), context: f.context.trim(), photos: k === 'photo' ? f.photos : undefined, when: 'gerade eben' });
      } else {
        D.SUBMISSIONS.push({ id: `b${Date.now()}`, cat: c.id, author: 'me', status: 'pending', when: 'gerade eben', title: f.title.trim() || 'Fotos', body: f.body.trim(), context: f.context.trim(), photos: k === 'photo' ? f.photos : undefined });
      }
      if (!inline) UI.closeAllModals();
      onChange();
      UI.toast(s ? 'Änderung gesichert' : 'Eingereicht. Danke!');
    }
    paint();
    if (prefill && prefill.files) addFiles(prefill.files);
    if (!s && !inline && k !== 'photo') setTimeout(() => { const el = host.querySelector('[data-f]'); if (el) el.focus(); }, 320);
    return { submit };
  }

  /* ─────────── Reading a contribution (yours, or as Redaktion) ─────────── */
  function contentHTML(s) {
    const k = cat(s.cat).kind;
    if (k === 'steckbrief') return steckbriefHTML(s.answers || {}, s.photos || {}, false);
    const photos = (s.photos || []).map((p) => `<figure class="read-ph">${photo(p)}${p.caption ? `<figcaption>${esc(p.caption)}</figcaption>` : ''}</figure>`).join('');
    const text = k === 'quote'
      ? `<blockquote class="read-quote">„${esc(s.body)}“</blockquote><p class="read-by">${esc(s.title)}</p>`
      : k === 'photo' ? '' : `<p class="read-body">${esc(s.body)}</p>`;
    return `${photos ? `<div class="read-photos">${photos}</div>` : ''}${text ? `<div class="grp read">${text}</div>` : ''}
      ${s.context ? `<div class="grp read"><p class="read-k">Kontext und Hinweise</p><p class="read-body">${esc(s.context)}</p></div>` : ''}`;
  }
  const notesHTML = (s, editor) => {
    const list = (s.notes || []);
    if (!list.length) return '';
    return `<h4 class="sub-head">${editor ? 'Anmerkungen' : 'Anmerkungen und Korrekturwünsche'}</h4><div class="grp">${list.map((n) => `
      <div class="row note${n.resolved ? ' done' : ''}">
        <span class="note-main"><span class="note-who">${n.kind === 'request' ? `Korrekturwunsch von ${n.who === 'me' ? 'dir' : esc(D.first(n.who))}` : esc(n.who === 'me' ? 'Du' : D.first(n.who))} · ${esc(n.when)}${n.resolved ? ' · erledigt' : ''}</span><span class="note-text">${esc(n.text)}</span></span>
        ${editor && !n.resolved ? `<button type="button" class="row-btn" data-resolve="${n.id}">Erledigt</button>` : ''}
      </div>`).join('')}</div>`;
  };

  // Your own contribution as a page: what you handed in, its state, notes, and what you can still do.
  function openOwn(s, onChange) {
    const c = cat(s.cat);
    const k = c.kind;
    UI.push({
      title: k === 'quote' ? 'Dein Zitat' : s.title,
      sub: c.name,
      render(host, page) {
        const editable = s.status === 'pending' && isOpen(c);
        if (k !== 'quote') page.setTitle(s.title);
        // While it is Eingereicht and the Sammlung open, the page is the form: no separate edit mode.
        host.innerHTML = `<div class="pstack">
          ${editable ? '<div data-form></div>' : contentHTML(s)}
          <div class="grp"><div class="row f-row"><span class="f-k">Status</span><span class="f-v">${STATUS[s.status]} · ${esc(s.when)}</span></div></div>
          ${notesHTML(s, false)}
          <div data-acts></div>
        </div>`;
        const again = () => { onChange(); page.repaint(); };
        const acts = [];
        let form = null;
        if (editable) acts.push({ label: 'Änderung sichern', disabled: true, fn: () => form && form.submit() });
        if (!editable && s.status !== 'withdrawn') acts.push({ label: 'Korrekturwunsch senden', fn: () => requestFix(s, again) });
        if ((s.revisions || []).length) acts.push({ label: 'Verlauf', detail: `${s.revisions.length + 1} Fassungen`, nav: true, fn: () => openVersions(s) });
        const del = editable ? [{ label: 'Zurückziehen', destructive: true, fn: () => withdraw(s, again) }] : [];
        Pl.actionRows(host.querySelector('[data-acts]'), [acts, del]);
        if (editable) {
          const btn = host.querySelector('[data-acts] [data-a="0-0"]');
          form = openComposer(c, s, again, { host: host.querySelector('[data-form]'), onState: (ok) => { btn.disabled = !ok; } });
        }
        host.querySelectorAll('.read-ph').forEach((fig) => fig.addEventListener('click', () => fig.classList.toggle('zoom')));
      },
    });
  }
  async function withdraw(s, onChange) {
    const ok = await UI.confirm({ title: 'Beitrag zurückziehen?', text: 'Die Redaktion verwendet ihn dann nicht. Das lässt sich nicht selbst rückgängig machen.', ok: 'Zurückziehen', destructive: true });
    if (!ok) return;
    s.status = 'withdrawn';
    onChange();
    UI.toast('Zurückgezogen');
  }
  // After the collection closed (or your contribution was taken): ask the Redaktion for a change.
  function requestFix(s, onChange) {
    const root = UI.sheet({
      title: 'Korrekturwunsch',
      cta: 'Senden',
      ready: false,
      body: `<div class="grp"><div class="row f-field"><textarea class="f-in" rows="4" placeholder="Was soll geändert werden?" aria-label="Was soll geändert werden?"></textarea></div></div>
        <p class="f-note">Dein Beitrag bleibt, wie er ist. Die Redaktion sieht den Wunsch und ändert ihn bei Bedarf.</p>`,
      onOk: (r) => {
        const v = r.querySelector('textarea').value.trim();
        if (!v) { UI.shake(r); return; }
        (s.notes = s.notes || []).push({ id: `n${Date.now()}`, kind: 'request', who: 'me', when: 'gerade eben', text: v, resolved: false });
        UI.closeModal();
        onChange();
        UI.toast('Korrekturwunsch gesendet');
      },
      focus: 'textarea',
    });
    const ta = root.querySelector('textarea');
    ta.addEventListener('input', () => root.querySelector('[data-ok]').classList.toggle('off', !ta.value.trim()));
  }
  // Every earlier version, newest first; the current one on top.
  function openVersions(s) {
    const all = [{ version: (s.revisions || []).length + 1, when: s.when, title: s.title, body: s.body, context: s.context, current: true }, ...[...(s.revisions || [])].reverse()];
    UI.push({
      title: 'Verlauf',
      sub: `${all.length} Fassungen`,
      render(host) {
        host.innerHTML = `<div class="pstack">${all.map((v) => `
          <h4 class="sub-head">${v.current ? 'Aktuell' : `Fassung ${v.version}`} · ${esc(v.when)}</h4>
          <div class="grp read"><p class="read-k">${esc(v.title)}</p>${v.body ? `<p class="read-body">${esc(v.body)}</p>` : ''}${v.context ? `<p class="read-body muted">${esc(v.context)}</p>` : ''}</div>`).join('')}
        </div>`;
      },
    });
  }

  /* ─────────── Redaktion ─────────── */
  // The reader: the original (read only), the annotations with a field to add one, the history.
  function openReader(s, onChange) {
    const c = cat(s.cat);
    UI.push({
      title: c.kind === 'quote' ? 'Zitat' : c.kind === 'steckbrief' ? D.byId[s.author].name : s.title,
      sub: c.kind === 'steckbrief' ? '' : `${D.byId[s.author].name} · ${s.when}`,
      render(host, page) {
        host.innerHTML = `<div class="pstack">
          ${contentHTML(s)}
          <div class="grp">
            <div class="row f-row"><span class="f-k">Von</span><span class="f-v">${esc(D.byId[s.author].name)}</span></div>
            <div class="row f-row"><span class="f-k">Eingegangen</span><span class="f-v">${esc(s.when)}</span></div>
            <div class="row f-row"><span class="f-k">Status</span><span class="f-v">${STATUS[s.status]}</span></div>
          </div>
          ${notesHTML(s, true)}
          <div class="tk-compose">
            <input class="tk-input" type="text" placeholder="Anmerkung" aria-label="Anmerkung schreiben" />
            <button type="button" class="tk-send" aria-label="Senden" disabled>${I.up}</button>
          </div>
          <div data-acts></div>
        </div>`;
        host.querySelectorAll('[data-resolve]').forEach((b) => b.addEventListener('click', () => { s.notes.find((n) => n.id === b.dataset.resolve).resolved = true; page.repaint(); onChange(); }));
        Pl.actionRows(host.querySelector('[data-acts]'), [(s.revisions || []).length ? [{ label: 'Verlauf', detail: `${s.revisions.length + 1} Fassungen`, nav: true, fn: () => openVersions(s) }] : []]);
        host.querySelectorAll('.read-ph').forEach((fig) => fig.addEventListener('click', () => fig.classList.toggle('zoom')));
        const input = host.querySelector('.tk-input');
        const send = host.querySelector('.tk-send');
        input.addEventListener('input', () => { send.disabled = !input.value.trim(); });
        const post = () => {
          const v = input.value.trim();
          if (!v) return;
          (s.notes = s.notes || []).push({ id: `n${Date.now()}`, kind: 'note', who: 'me', when: 'gerade eben', text: v, resolved: false });
          page.repaint();
          onChange();
        };
        send.addEventListener('click', post);
        input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); post(); } });
      },
    });
  }

  // Redaktion, one kind: its Sammlungen.
  function renderKind(host, kind) {
    const list = ofKind(kind);
    const rowC = (c) => {
      const n = subsOf(c.id).filter((s) => s.status !== 'withdrawn');
      const count = kind === 'photo' ? n.reduce((a, s) => a + (s.photos || []).length, 0) : n.length;
      return `<a class="irow prow" href="${window.Page.link(`./sammlung.html?id=${c.id}`)}">
        <span class="p-main"><span class="p-title">${esc(c.name)}</span><span class="p-sub">${deadline(c)}</span></span>
        <span class="p-num">${count}</span>${I.chevR}</a>`;
    };
    const live = list.filter((c) => c.status !== 'draft');
    const drafts = list.filter((c) => c.status === 'draft');
    host.innerHTML = `<section class="sec">
        <div class="sec-head"><h2 class="section-title">Sammlungen</h2><button class="icon-btn" type="button" data-new aria-label="Neue Sammlung">${ICONS.plus}</button></div>
        ${live.length ? `<div class="ig">${live.map(rowC).join('')}</div>` : window.P.emptyNote('frame', 'Noch keine Sammlung.')}
      </section>
      ${drafts.length ? `<section class="sec"><div class="sec-head"><h2 class="section-title">Entwürfe</h2></div><div class="ig">${drafts.map(rowC).join('')}</div>
        <p class="sec-foot">Entwürfe sehen Schüler noch nicht.</p></section>` : ''}`;
    host.querySelector('[data-new]').addEventListener('click', () => Pl.openEditor(null, () => renderKind(host, kind), { family: 'contribution', kind }));
  }

  // Redaktion, one Sammlung: every contribution, a search, and what can be done to the Sammlung.
  function renderCollection(host, id, onTitle) {
    const c = cat(id);
    let q = '';
    const again = () => renderCollection(host, id, onTitle);
    const draw = () => {
      const list = subsOf(id).filter((s) => !q || `${s.title} ${s.body} ${D.byId[s.author].name} ${Array.isArray(s.photos) ? s.photos.map((p) => p.caption).join(' ') : ''}`.toLowerCase().includes(q));
      const live = list.filter((s) => s.status !== 'withdrawn');
      const gone = list.filter((s) => s.status === 'withdrawn');
      const res = host.querySelector('[data-list]');
      if (c.kind === 'photo') {
        res.innerHTML = live.length ? album(live.flatMap((s) => (s.photos || []).map((p) => ({ p, sub: s })))) : window.P.emptyNote(q ? 'search' : 'frame', q ? 'Nichts gefunden.' : 'Noch keine Fotos.');
      } else {
        res.innerHTML = live.length ? `<div class="ig">${live.map((s) => row(s, { author: true })).join('')}</div>` : window.P.emptyNote(q ? 'search' : 'frame', q ? 'Nichts gefunden.' : 'Noch keine Beiträge.');
      }
      if (gone.length) res.insertAdjacentHTML('beforeend', `<p class="sec-label">Zurückgezogen</p><div class="ig">${gone.map((s) => row(s, { author: true })).join('')}</div>`);
      res.querySelectorAll('[data-sub]').forEach((b) => b.addEventListener('click', () => openReader(D.SUBMISSIONS.find((s) => s.id === b.dataset.sub), draw)));
    };
    const n = subsOf(id).filter((s) => s.status !== 'withdrawn');
    const people = new Set(n.map((s) => s.author)).size;
    host.innerHTML = `
      <p class="hero-sub page-sub">${deadline(c)} · ${c.kind === 'steckbrief' ? `${people} von ${D.ELIGIBLE} abgegeben` : `${c.kind === 'photo' ? `${n.reduce((a, s) => a + (s.photos || []).length, 0)} Fotos` : `${n.length} Beiträge`} von ${people} ${people === 1 ? 'Person' : 'Personen'}`}</p>
      <label class="f-search page-search">${Pl.I.search}<input type="search" placeholder="${c.kind === 'photo' ? 'Bildtext, Name …' : c.kind === 'steckbrief' ? 'Name …' : 'Text, Name …'}" aria-label="Suchen" autocomplete="off" /></label>
      <section class="sec" data-list></section>
      <section class="sec"><div class="sec-head"><h2 class="section-title">Einstellungen</h2></div><div data-settings></div></section>
      <section class="sec"><div data-acts></div></section>`;
    host.querySelector('.page-search input').addEventListener('input', (e) => { q = e.target.value.trim().toLowerCase(); draw(); });
    draw();
    // No edit mode: name, description, reminders (and while a draft: kind, end date, repeatability) are
    // edited right here and saved as they change.
    Pl.openEditor(c, () => { if (onTitle) onTitle(c.name); }, { family: 'contribution', inline: host.querySelector('[data-settings]') });
    const acts = [
      { label: 'Als ZIP laden', fn: () => UI.toast('Alle Beiträge mit Originalen und Liste als ZIP') },
    ];
    const state = [];
    if (c.status === 'draft') state.push({ label: 'Veröffentlichen', fn: () => { c.status = 'open'; again(); UI.toast('Sammlung ist offen'); } });
    else if (isOpen(c)) state.push({ label: 'Schließen', fn: async () => { if (await UI.confirm({ title: 'Sammlung schließen?', text: 'Danach kann niemand mehr etwas einreichen. Alles Eingereichte bleibt.', ok: 'Schließen' })) { c.status = 'closed'; c.date = Pl.fmtDate(Pl.TODAY); again(); UI.toast('Sammlung ist geschlossen'); } } });
    if (c.status !== 'draft') state.push({ label: 'Verbergen', fn: async () => { if (await UI.confirm({ title: 'Sammlung verbergen?', text: 'Schüler sehen sie nicht mehr. Alle Beiträge bleiben erhalten.', ok: 'Verbergen' })) { c.status = 'draft'; again(); UI.toast('Sammlung ist verborgen'); } } });
    Pl.actionRows(host.querySelector('[data-acts]'), [acts, state]);
  }

  /* ─────────── Steckbrief: the "standard" template (questions live in code, answers are a key → text
     object; two photo slots, foto and kinderfoto). Same template for filling in and for reading. ─────────── */
  const TEMPLATE = [
    { title: 'Das bin ich', fields: [
      { k: 'name', label: 'Name', ph: 'Wie du in der Zeitung stehen willst' },
      { k: 'spitzname', label: 'Spitzname', ph: 'So nennt mich jeder' },
      { k: 'geburtstag', label: 'Geburtstag', ph: 'TT.MM.', max: 20 },
      { k: 'fehltage', label: 'Fehltage (geschätzt)', ph: 'Ehrlich bleiben', max: 40 },
      { k: 'verspaetungen', label: 'Davon verschlafen', ph: 'Ungefähr …', max: 40 },
    ] },
    { title: 'Lieblingsdinge', fields: [
      { k: 'lieblingsfach', label: 'Lieblingsfach', ph: 'Pause zählt nicht' },
      { k: 'hassfach', label: 'Hassfach', ph: 'Nie wieder' },
      { k: 'lieblingsessen', label: 'Lieblingsessen', ph: 'Am liebsten jeden Tag' },
      { k: 'pausensnack', label: 'Pausensnack', ph: 'Bäcker oder Brotdose?' },
      { k: 'lieblingsort', label: 'Lieblingsort in der Schule', ph: 'Wo man mich findet' },
      { k: 'song', label: 'Soundtrack meiner Schulzeit', ph: 'Song und Interpret' },
      { k: 'typ_morgen', label: 'Morgens bin ich', pick: ['hellwach', 'körperlich anwesend', 'noch im Bett'] },
      { k: 'typ_reihe', label: 'Mein Platz', pick: ['erste Reihe', 'goldene Mitte', 'letzte Reihe'] },
      { k: 'typ_hausaufgaben', label: 'Hausaufgaben', pick: ['gemacht', 'im Bus gemacht', 'welche Hausaufgaben?'] },
    ] },
    { title: 'Und sonst so?', fields: [
      { k: 'in_zehn_jahren', label: 'In zehn Jahren bin ich …', ph: 'Träum ruhig groß', long: true },
      { k: 'ohne', label: 'Ohne … hätte ich das Abi nie geschafft', ph: 'Person, Getränk, App …', long: true },
      { k: 'ausrede', label: 'Meine beste Ausrede', ph: 'Der Bus war es natürlich nie', long: true },
      { k: 'vermissen', label: 'Das werde ich vermissen', ph: '', long: true },
      { k: 'nicht_vermissen', label: 'Das garantiert nicht', ph: '', long: true },
      { k: 'letzte_worte', label: 'Letzte Worte an den Jahrgang', ph: '', long: true, max: 400 },
      { k: 'unterschrift', label: 'Unterschrift', ph: 'Hier unterschreiben', max: 60 },
    ] },
  ];
  const SLOTS = [{ k: 'foto', label: 'Heute' }, { k: 'kinderfoto', label: 'Damals' }];
  const filled = (a) => TEMPLATE.flatMap((s) => s.fields).filter((x) => (a[x.k] || '').trim()).length;
  const totalFields = TEMPLATE.flatMap((s) => s.fields).length;

  // Fill in (edit = true) or read. answers: { key: text }; photos: { slot: photo }.
  function steckbriefHTML(answers, photos, edit) {
    const slot = (sl) => {
      const p = photos[sl.k];
      return `<${edit ? 'label' : 'div'} class="sb-slot${p ? ' has' : ''}">${p ? photo(Object.assign({ ratio: 0.8 }, p)) : `<span class="sb-empty">${I.camera}</span>`}
        <span class="sb-slot-l">${sl.label}</span>${edit ? `<input type="file" accept="image/jpeg,image/png,image/webp" data-slot="${sl.k}" hidden />` : ''}</${edit ? 'label' : 'div'}>`;
    };
    const field = (x) => {
      const v = answers[x.k] || '';
      if (x.pick) {
        return `<div class="row sb-row"><span class="sb-k">${esc(x.label)}</span><span class="chips" role="radiogroup" aria-label="${esc(x.label)}">${x.pick.map((o) => `
          <button type="button" class="chip-btn" role="radio" aria-checked="${v === o}" data-pick="${x.k}" data-v="${esc(o)}"${edit ? '' : ' disabled'}>${esc(o)}</button>`).join('')}</span></div>`;
      }
      if (!edit) return v ? `<div class="row sb-row"><span class="sb-k">${esc(x.label)}</span><span class="sb-v">${esc(v)}</span></div>` : '';
      return `<label class="row sb-row"><span class="sb-k">${esc(x.label)}</span>${x.long
        ? `<textarea class="f-in sb-in" rows="1" data-k="${x.k}" placeholder="${esc(x.ph)}" maxlength="${x.max || 2000}">${esc(v)}</textarea>`
        : `<input class="f-in sb-in" type="text" data-k="${x.k}" placeholder="${esc(x.ph)}" maxlength="${x.max || 2000}" value="${esc(v)}" />`}</label>`;
    };
    if (!edit) {
      return `<div class="sb-photos">${SLOTS.map(slot).join('')}</div>${TEMPLATE.map((s) => {
        const rows = s.fields.map(field).join('');
        return rows ? `<h4 class="sub-head">${esc(s.title)}</h4><div class="grp sb-group">${rows}</div>` : '';
      }).join('')}`;
    }
    return `<div class="sb-photos">${SLOTS.map(slot).join('')}</div>
      ${TEMPLATE.map((s) => `<section class="sec"><div class="sec-head"><h2 class="section-title">${esc(s.title)}</h2></div>
        <div class="ig sb-group">${s.fields.map(field).join('')}</div></section>`).join('')}`;
  }

  // Schüler: fill in your Steckbrief. One per person; changeable until the Sammlung ends.
  function renderSteckbrief(host, sub) {
    const c = cat('s1');
    let own = mine('s1')[0];
    const a = Object.assign({}, own ? own.answers : {});
    const pics = Object.assign({}, own ? own.photos : {});
    const status = () => `${deadline(c)} · ${filled(a)} von ${totalFields} ausgefüllt${own ? ` · abgegeben ${own.when}` : ''}`;
    host.innerHTML = `${steckbriefHTML(a, pics, true)}
      <section class="sec"><button type="button" class="card-cta" data-save>${own ? 'Änderungen sichern' : 'Steckbrief abgeben'}</button>
        <p class="sec-foot">Alles ist freiwillig. Bis die Sammlung endet, kannst du deinen Steckbrief ändern.</p></section>`;
    sub.textContent = status();
    const grow = (t) => { t.style.height = 'auto'; t.style.height = `${t.scrollHeight}px`; };
    host.querySelectorAll('[data-k]').forEach((el) => {
      if (el.tagName === 'TEXTAREA') grow(el);
      el.addEventListener('input', () => { a[el.dataset.k] = el.value; if (el.tagName === 'TEXTAREA') grow(el); sub.textContent = status(); });
    });
    host.querySelectorAll('[data-pick]').forEach((b) => b.addEventListener('click', () => {
      const k = b.dataset.pick;
      a[k] = a[k] === b.dataset.v ? '' : b.dataset.v;
      host.querySelectorAll(`[data-pick="${k}"]`).forEach((x) => x.setAttribute('aria-checked', String(x.dataset.v === a[k])));
      sub.textContent = status();
    }));
    host.querySelectorAll('[data-slot]').forEach((inp) => inp.addEventListener('change', () => {
      const f = inp.files[0];
      if (!f) return;
      pics[inp.dataset.slot] = { seed: 3, ratio: 0.8, url: URL.createObjectURL(f) };
      const lab = inp.closest('.sb-slot');
      lab.classList.add('has');
      lab.querySelector('.sb-empty, .ph').outerHTML = photo(Object.assign({ ratio: 0.8 }, pics[inp.dataset.slot]));
    }));
    host.querySelector('[data-save]').addEventListener('click', () => {
      if (own) Object.assign(own, { answers: { ...a }, photos: { ...pics }, when: 'gerade eben' });
      else { own = { id: `sb${Date.now()}`, cat: 's1', author: 'me', status: 'pending', when: 'gerade eben', title: 'Steckbrief', body: '', context: '', answers: { ...a }, photos: { ...pics } }; D.SUBMISSIONS.push(own); }
      if (window.Page) window.Page.store.set('abz-steckbrief', 'done');
      ['badgeDot', 'steckbriefBadge'].forEach((id) => { const el = document.getElementById(id); if (el) el.classList.add('hidden'); });
      host.querySelector('[data-save]').textContent = 'Änderungen sichern';
      sub.textContent = status();
      UI.toast('Steckbrief gesichert');
    });
  }

  // The four kinds as tiles: your own count (Schüler) or everything handed in (Redaktion).
  // Home tiles. For students each one is a place to add something: the count of what you handed in, and a
  // dashed slot that says what you can do (Hochladen / Schreiben); photos or text dragged onto a tile go
  // straight into the composer of the first open Sammlung of that kind (wireTiles).
  const firstOpen = (k) => ofKind(k).find((c) => c.status !== 'draft' && canAdd(c));
  function tilesHTML(mode) {
    const red = mode === 'redaktion';
    return `<div class="tiles${red ? '' : ' tiles-add'}">${Object.entries(KINDS).map(([k, v]) => `
      <a class="tile" data-kind="${k}" href="${window.Page ? window.Page.link(`./${red ? 'beitraege' : 'sammeln'}.html?art=${k}`) : '#'}">
        <span class="tile-icon" style="--c:${v.color}">${v.icon}</span>
        <span class="tile-count" aria-label="${red ? 'Beiträge' : 'von dir'}">${red ? allCount(k) : counts(k)}</span>
        <span class="tile-label">${v.label}</span>
        ${red ? '' : `<span class="tile-add">${I.plus}<span>${firstOpen(k) ? (k === 'photo' ? 'Hochladen' : 'Schreiben') : 'Ansehen'}</span></span>`}
      </a>`).join('')}
    </div>`;
  }
  function wireTiles(root, onChange) {
    root.querySelectorAll('.tiles-add .tile').forEach((t) => {
      const c = firstOpen(t.dataset.kind);
      if (!c) return;
      let depth = 0;
      t.addEventListener('dragenter', (e) => { e.preventDefault(); depth++; t.classList.add('over'); });
      t.addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; t.classList.remove('over'); } });
      t.addEventListener('dragover', (e) => { e.preventDefault(); if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'; });
      t.addEventListener('drop', (e) => {
        e.preventDefault();
        depth = 0; t.classList.remove('over');
        const dt = e.dataTransfer;
        if (!dt) return;
        const files = [...dt.files].filter((f) => /^image\//.test(f.type));
        if (c.kind === 'photo' && files.length) openComposer(c, null, onChange, null, { files });
        else if (c.kind !== 'photo' && dt.getData('text/plain')) openComposer(c, null, onChange, null, { text: dt.getData('text/plain') });
      });
    });
  }

  // The Steckbrief row under the tiles: yours (Schüler) or how many are in (Redaktion).
  function steckbriefRowHTML(mode) {
    const red = mode === 'redaktion';
    const done = window.Page && window.Page.store.get('abz-steckbrief') === 'done';
    const val = red ? `<span class="nav-val">${subsOf('s1').length} von ${D.ELIGIBLE}</span>` : done ? '<span class="nav-val">Abgegeben</span>' : '<span class="nav-val badge-val">Offen</span>';
    const href = window.Page ? window.Page.link(red ? './sammlung.html?id=s1' : './steckbrief.html') : '#';
    return `<div class="ig after-list"><a class="irow vrow" href="${href}"><span class="picon">${ICONS.steckbrief}</span><span class="v-label">${red ? 'Steckbriefe' : 'Steckbrief'}</span>${val}${I.chevR}</a></div>`;
  }

  window.Beitraege = { steckbriefRowHTML, tilesHTML, wireTiles, renderSteckbrief, steckbriefCount: () => subsOf('s1').length,  KINDS, STATUS, counts, allCount, renderMine, renderKind, renderCollection, openComposer, openOwn, openReader, cat, deadline };
})();
