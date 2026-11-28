'use strict';
/* The home screen with its two equally weighted modes, Schüler and Redaktion, switched at the top.
   Both modes mirror each other: a deck of cards that need you, and a bar capsule that collects what you have
   handled (Abgegeben / Erledigt). Polls are a stack (answer, swipe, gone); tickets are a carousel, because
   work that takes days stays put while you can still read one ticket at a glance.
   App.start({ schueler: 'stack', redaktion: 'carousel' }). ?modus=redaktion opens the Redaktion mode. */
(function () {
  const P = window.P;
  const { $, UI, ICONS, Carousel, Stack } = P;
  const check30 = ICONS.check.replace('width="24" height="24"', 'width="30" height="30"');

  function start(kinds) {
    const kindOf = (m) => kinds[m];
    const params = new URLSearchParams(location.search);
    let mode = params.get('modus') === 'redaktion' ? 'redaktion' : 'schueler';

    const S = { done: [...Cards.INITIAL.done], closed: [...Cards.INITIAL.closed], steckbriefDone: false };
    const R = { done: [...Tickets.INITIAL.done], reviews: [...Tickets.INITIAL.reviews] };
    const decks = {};

    const snapS = () => ({ open: decks.schueler ? decks.schueler.ids().length : Cards.INITIAL.open.length, done: S.done.length, closed: S.closed.length, steckbriefDone: S.steckbriefDone });
    const snapR = () => ({ open: (decks.redaktion ? decks.redaktion.ids().length : Tickets.INITIAL.open.length) + R.reviews.length, done: R.done.length, closed: 0, steckbriefDone: S.steckbriefDone });

    // A card was committed (button or pull): it is on its way into the capsule.
    function landed(m, id) {
      if (m === 'schueler') S.done.unshift(id); else R.done.unshift(id);
      UI.update(m === 'schueler' ? snapS() : snapR(), { defer: true });
      UI.refreshPanel();
    }

    function commit(m, id, fromSwipe = false) {
      const deck = decks[m];
      if (!deck || !id) return;
      if (kindOf(m) === 'stack') { deck.commit(id, fromSwipe); return; }
      if (m === 'redaktion') {
        // A task card's tick (Erledigt). It reaches others, so it can be undone.
        const at = deck.ids().indexOf(id);
        const text = Tickets.primary(id);
        if (deck.leave(id, 'drop', fromSwipe)) { landed(m, id); UI.toast(text, 'Rückgängig', () => undo(id, at)); }
        else Tickets.restore(id);
        return;
      }
      const el = deck.cardEl(id);
      if (m === 'schueler') {
        if (!Cards.isValid(id)) { Cards.shake(el); return; }
        Cards.blurInside(el);
      }
      if (deck.leave(id, 'drop', fromSwipe)) landed(m, id);
    }

    // Undo a ticket action: the ticket goes back to where it was in the deck.
    function undo(id, at) {
      Tickets.restore(id);
      R.done = R.done.filter((x) => x !== id);
      if (Tickets.kindOf(id) === 'review') { R.reviews.splice(Math.max(0, at), 0, id); renderReviews(id); }
      else decks.redaktion.insert(id, Math.max(0, at));
      UI.update(snapR());
      UI.refreshPanel();
    }

    /* Zu prüfen: a list above your tasks, only while something waits. */
    function renderReviews(fresh) {
      const host = $('reviewsR');
      host.hidden = !R.reviews.length;
      host.innerHTML = `<div class="rd-head"><h2 class="section-title">Zu prüfen</h2></div><div class="rv-list"></div>`;
      const list = host.querySelector('.rv-list');
      R.reviews.forEach((id) => {
        const el = Tickets.renderReview(id);
        el.querySelector('[data-primary]').addEventListener('click', () => answer(id, el, Tickets.primary(id)));
        el.querySelector('[data-return]').addEventListener('click', () => Tickets.openReturn(id, (note) => answer(id, el, Tickets.giveBack(id, note))));
        el.querySelector('[data-details]').addEventListener('click', () => openTicket(id));
        list.append(el);
        if (id === fresh) el.animate([{ opacity: 0, transform: 'scale(0.96)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
      });
    }
    // Passt / Ändern lassen: the item folds away into the bar's list.
    function answer(id, el, text) {
      const at = R.reviews.indexOf(id);
      R.reviews = R.reviews.filter((x) => x !== id);
      R.done.unshift(id);
      const h = el.offsetHeight;
      const anim = el.animate([
        { height: h + 'px', opacity: 1, transform: 'none' },
        { height: h + 'px', opacity: 0, transform: 'translateY(16px) scale(0.96)', offset: 0.45 },
        { height: '0px', opacity: 0, transform: 'translateY(16px) scale(0.96)', marginTop: '0px' },
      ], { duration: 520, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' });
      anim.onfinish = () => { renderReviews(); };
      UI.update(snapR());
      UI.bounce();
      UI.refreshPanel();
      UI.toast(text, 'Rückgängig', () => undo(id, at));
    }

    // A ticket was written or edited.
    function written(id, isNew) {
      const t = Tickets.T[id];
      if (!isNew) { UI.refreshPanel(); UI.toast('Änderungen gesichert'); return; }
      if (t.state === 'do') decks.redaktion.insert(id, 0);
      else R.done.unshift(id);
      UI.update(snapR());
      UI.refreshPanel();
      const to = t.to.filter((k) => k !== 'me');
      UI.toast(to.length ? `An ${Tickets.names(to)} gesendet` : 'Ticket angelegt');
    }
    const openTicket = (id) => Tickets.openDetail(id, written);

    // Tickets you handed in can be taken back before they are checked; they return to the top of the deck.
    function takeBack(id, row) {
      Tickets.takeBack(id);
      R.done = R.done.filter((x) => x !== id);
      row.classList.add('leaving');
      setTimeout(() => UI.refreshPanel(), 280);
      decks.redaktion.insert(id, 0);
      UI.update(snapR());
    }

    function buildDeck(m) {
      const isS = m === 'schueler';
      const host = $(isS ? 'deckS' : 'deckR');
      const src = isS ? Cards : Tickets;
      const render = (id) => {
        const root = src.render(id);
        const on = (sel, fn) => { const b = root.querySelector(sel); if (b) b.addEventListener('click', (e) => { e.stopPropagation(); fn(); }); };
        if (isS) { on('.card-cta', () => commit(m, id)); return root; }
        on('[data-primary]', () => commit(m, id));
        on('[data-details]', () => openTicket(id));
        // A tap anywhere else on the card opens it, too.
        root.addEventListener('click', (e) => { if (!e.target.closest('button, a, input') && !P.gesture.moved) openTicket(id); });
        return root;
      };
      const empty = isS
        ? () => (window.Theme && Theme.emptyHTML && Theme.emptyHTML()) || `<div class="empty-icon">${check30}</div><div class="empty-title">Alles abgegeben</div><div class="empty-sub">Du kannst Antworten ändern, solange die Umfrage läuft.</div>`
        : () => `<div class="empty-icon">${check30}</div><div class="empty-title">Nichts zu tun</div><div class="empty-sub">Wenn dir jemand ein Ticket schreibt oder etwas für dich fertig ist, steht es hier.</div>`;
      const canCommit = isS ? Cards.isValid : () => true;
      const onRefuse = (id, el) => Cards.shake(el);
      if (kindOf(m) === 'stack') {
        decks[m] = Stack(host, {
          ids: src.INITIAL.open,
          order: isS ? Object.keys(Cards.POLLS) : Tickets.ORDER,
          countLabel: (i, n) => (isS ? `Frage ${i} von ${n}` : `Aufgabe ${i} von ${n}`),
          render, canCommit, onRefuse, emptyHTML: empty,
          onCommit: (id) => landed(m, id),
        });
      } else {
        decks[m] = Carousel(host, {
          ids: src.INITIAL.open,
          render,
          label: isS ? (id) => Cards.POLLS[id].title : Tickets.label,
          pull: { canCommit, onRefuse, onCommit: (id) => commit(m, id, true) },
          emptyHTML: empty,
        });
      }
    }

    function configureBar(m) {
      if (m === 'schueler') {
        UI.configure({ capTitle: 'Abgegeben', panelTitle: 'Abgegeben', getLists: () => ({ done: S.done, closed: S.closed }), describe: Cards.describe });
        UI.update(snapS());
      } else {
        UI.configure({
          capTitle: 'Erledigt', panelTitle: 'Erledigt', themed: false, panelEmpty: 'Noch nichts erledigt.',
          getLists: () => ({ done: R.done, closed: [] }),
          panelGroups: () => Tickets.groups(R.done, { takeBack, open: openTicket }),
        });
        UI.update(snapR());
      }
    }

    function show(m, animate) {
      mode = m;
      const on = $(m === 'schueler' ? 'modeS' : 'modeR');
      const off = $(m === 'schueler' ? 'modeR' : 'modeS');
      off.hidden = true;
      on.hidden = false;
      if (!decks[m]) buildDeck(m); else decks[m].resize ? decks[m].resize() : decks[m].refresh();
      configureBar(m);
      if (animate) {
        window.scrollTo(0, 0);
        on.animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
        const cap = $('abgBtn');
        cap.animate([{ opacity: 0.4 }, { opacity: 1 }], { duration: 260, easing: 'ease-out' });
        const u = new URL(location.href);
        if (m === 'redaktion') u.searchParams.set('modus', 'redaktion'); else u.searchParams.delete('modus');
        history.replaceState(null, '', u);
      }
    }

    document.querySelector('main').innerHTML = `
      <div class="mode-pane" id="modeS" hidden>
        <div class="deck" id="deckS"></div>
        <div class="page"><section class="section" id="sammeln"></section></div>
      </div>
      <div class="mode-pane" id="modeR" hidden>
        <div class="page rd rd-lead">
          <section class="rv-sec" id="reviewsR" hidden></section>
          <div class="rd-head tasks-head"><h2 class="section-title">Deine Aufgaben</h2></div>
        </div>
        <div class="deck deck-r" id="deckR"></div>
        <div class="page rd">${Redaktion.sectionsHTML('./entwuerfe.html')}</div>
      </div>`;

    UI.mount({
      brand: true,
      modes: [{ id: 'schueler', label: 'Schüler' }, { id: 'redaktion', label: 'Redaktion' }],
      mode,
      onMode: (m) => show(m, true),
      getLists: () => ({ done: S.done, closed: S.closed }),
      describe: Cards.describe,
      onSteckbrief: () => { S.steckbriefDone = !S.steckbriefDone; UI.update(mode === 'schueler' ? snapS() : snapR()); },
    });
    Redaktion.wire(null);
    renderReviews();
    document.addEventListener('click', (e) => { if (e.target.closest('[data-new-ticket]')) Tickets.openForm(null, written); });
    show(mode, false);

    document.addEventListener('keydown', (e) => {
      if (UI.overlayOpen() || e.key === 'Escape') return;
      const deck = decks[mode];
      if (!deck || e.target.closest('input, textarea')) return;
      const kind = kindOf(mode);
      const id = kind === 'stack' ? deck.topId() : deck.currentId();
      if (!id) return;
      if (mode === 'schueler' && /^[1-9]$/.test(e.key) && !e.metaKey && !e.ctrlKey && !e.altKey) {
        if (Cards.pressDigit(deck.cardEl(id).querySelector('.q'), id, Number(e.key) - 1)) e.preventDefault();
        return;
      }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        const dir = e.key === 'ArrowLeft' ? -1 : 1;
        if (kind === 'stack') deck.throwTop(dir); else deck.nudge(dir);
      } else if (e.key === 'ArrowDown' || (e.key === 'Enter' && (!e.target.closest('button, a') || e.target.closest('.q .row')))) {
        e.preventDefault();
        commit(mode, id);
      }
    });
  }

  window.App = { start };
})();
