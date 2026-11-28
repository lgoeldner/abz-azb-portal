'use strict';
/* The home screen with its two equally weighted modes, Schüler and Redaktion, switched at the top.
   Both modes mirror each other: a deck of cards that need you, and a bar capsule that collects what you have
   handled (Abgegeben / Erledigt). Polls are a stack (answer, swipe, gone); tickets are a carousel of
   timelines whose last step is what you do next (see tickets.js).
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
    const R = { done: [...Tickets.INITIAL.done] };
    const decks = {};

    const snapS = () => ({ open: decks.schueler ? decks.schueler.ids().length : Cards.INITIAL.open.length, done: S.done.length, closed: S.closed.length, steckbriefDone: S.steckbriefDone });
    const snapR = () => ({ open: decks.redaktion ? decks.redaktion.ids().length : Tickets.INITIAL.open.length, done: R.done.length, closed: 0, steckbriefDone: S.steckbriefDone });

    // A card was committed (button or pull): it is on its way into the capsule.
    function landed(m, id) {
      if (m === 'schueler') S.done.unshift(id); else R.done.unshift(id);
      UI.update(m === 'schueler' ? snapS() : snapR(), { defer: true });
      UI.refreshPanel();
    }

    function commit(m, id, fromSwipe = false) {
      const deck = decks[m];
      if (!deck || !id || m !== 'schueler') return;
      if (kindOf(m) === 'stack') { deck.commit(id, fromSwipe); return; }
      const el = deck.cardEl(id);
      if (!Cards.isValid(id)) { Cards.shake(el); return; }
      Cards.blurInside(el);
      if (deck.leave(id, 'drop', fromSwipe)) landed(m, id);
    }

    /* ─────────── Tickets ─────────── */
    const ticketIds = () => (decks.redaktion ? decks.redaktion.ids() : Tickets.INITIAL.open);
    // "2/5" on every ticket card, like the poll cards.
    function numberCards() {
      const ids = ticketIds();
      ids.forEach((id, i) => {
        const el = decks.redaktion && decks.redaktion.cardEl(id);
        const c = el && el.querySelector('.q-count');
        if (c) c.textContent = `${i + 1}/${ids.length}`;
      });
    }
    function ticketCard(id) {
      const root = Tickets.render(id);
      const ids = ticketIds();
      root.querySelector('.q-count').textContent = `${ids.indexOf(id) + 1}/${ids.length}`;
      root.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); act(id, b.dataset.act); }));
      // A tap anywhere else on the card opens it with its comments.
      root.addEventListener('click', (e) => { if (!e.target.closest('button, a, input') && !P.gesture.moved) openTicket(id); });
      return root;
    }

    // The open step's buttons: ✓ Erledigt, or ✕ / ✓ when you check something.
    function act(id, kind) {
      if (kind === 'yes') return finish(id, Tickets.approve(id));
      if (kind === 'no') return Tickets.openChanges(id, (text) => finish(id, Tickets.requestChanges(id, text)));
      if (Tickets.T[id].review) return Tickets.openSubmit(id, (payload) => finish(id, Tickets.submit(id, payload)));
      return finish(id, Tickets.submit(id));
    }

    // The card first shows its new step, then drops into the bar. Undo brings it back as it was.
    const leaving = new Map();
    function finish(id, text) {
      const deck = decks.redaktion;
      const at = deck.ids().indexOf(id);
      repaint(id);
      leaving.set(id, setTimeout(() => {
        leaving.delete(id);
        if (deck.leave(id, 'drop')) { landed('redaktion', id); numberCards(); }
      }, 700));
      UI.toast(text, 'Rückgängig', () => undo(id, at));
    }
    function repaint(id) {
      const el = decks.redaktion.cardEl(id);
      if (!el) return;
      const card = el.querySelector('.card');
      card.replaceChildren(ticketCard(id));
      const step = card.querySelector('.tl-step:last-child');
      if (step) step.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 300, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
    }
    function undo(id, at) {
      Tickets.restore(id);
      if (leaving.has(id)) { clearTimeout(leaving.get(id)); leaving.delete(id); repaint(id); return; }
      R.done = R.done.filter((x) => x !== id);
      decks.redaktion.insert(id, Math.max(0, at));
      numberCards();
      UI.update(snapR());
      UI.refreshPanel();
    }

    // A ticket was written or edited.
    function written(id, isNew) {
      const t = Tickets.T[id];
      if (!isNew) { UI.refreshPanel(); UI.toast('Änderungen gesichert'); return; }
      if (Tickets.turn(id)) { decks.redaktion.insert(id, 0); numberCards(); } else R.done.unshift(id);
      UI.update(snapR());
      UI.refreshPanel();
      const to = t.to.filter((k) => k !== 'me');
      UI.toast(to.length ? `An ${Tickets.names(to)} gesendet` : 'Ticket angelegt');
    }
    const openTicket = (id) => Tickets.openDetail(id, { onEdit: written, onAct: Tickets.turn(id) && decks.redaktion.ids().includes(id) ? act : null });

    // What you handed in can be taken back before it is checked; it returns to the front of the deck.
    function takeBack(id, row) {
      Tickets.takeBack(id);
      R.done = R.done.filter((x) => x !== id);
      row.classList.add('leaving');
      setTimeout(() => UI.refreshPanel(), 280);
      decks.redaktion.insert(id, 0);
      numberCards();
      UI.update(snapR());
    }

    function buildDeck(m) {
      const isS = m === 'schueler';
      const host = $(isS ? 'deckS' : 'deckR');
      const render = isS
        ? (id) => {
          const root = Cards.render(id);
          root.querySelector('.card-cta').addEventListener('click', (e) => { e.stopPropagation(); commit(m, id); });
          return root;
        }
        : ticketCard;
      const empty = isS
        ? () => (window.Theme && Theme.emptyHTML && Theme.emptyHTML()) || `<div class="empty-icon">${check30}</div><div class="empty-title">Alles abgegeben</div><div class="empty-sub">Du kannst Antworten ändern, solange die Umfrage läuft.</div>`
        : () => `<div class="empty-icon">${check30}</div><div class="empty-title">Nichts zu tun</div><div class="empty-sub">Wenn dir jemand ein Ticket schreibt oder etwas für dich fertig ist, steht es hier.</div>`;
      if (kindOf(m) === 'stack') {
        decks[m] = Stack(host, {
          ids: isS ? Cards.INITIAL.open : Tickets.INITIAL.open,
          order: isS ? Object.keys(Cards.POLLS) : Tickets.ORDER,
          countLabel: (i, n) => (isS ? `Frage ${i} von ${n}` : `Ticket ${i} von ${n}`),
          render, canCommit: isS ? Cards.isValid : () => false, onRefuse: (id, el) => Cards.shake(el), emptyHTML: empty,
          onCommit: (id) => landed(m, id),
        });
      } else {
        decks[m] = Carousel(host, {
          ids: isS ? Cards.INITIAL.open : Tickets.INITIAL.open,
          render,
          label: isS ? (id) => Cards.POLLS[id].title : Tickets.label,
          // Tickets are answered with the buttons on their open step, never by pulling the card down.
          pull: isS
            ? { canCommit: Cards.isValid, onRefuse: (id, el) => Cards.shake(el), onCommit: (id) => commit(m, id, true) }
            : { canCommit: () => false, onRefuse: () => {}, onCommit: () => {} },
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
        <div class="deck" id="deckR"></div>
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
      } else if (mode === 'schueler' && (e.key === 'ArrowDown' || (e.key === 'Enter' && (!e.target.closest('button, a') || e.target.closest('.q .row'))))) {
        e.preventDefault();
        commit(mode, id);
      }
    });
  }

  window.App = { start };
})();
