'use strict';
/* Every page besides the home screen: a back button, the large title that moves into the bar when you
   scroll, and the same bar at the bottom as at home (Abgegeben in Schüler pages, Erledigt in Redaktion
   pages, the account button everywhere). Page.mount({ title, mode }) → { R } for the Redaktion list. */
(function () {
  const { UI } = window.P;
  const store = {
    get(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { sessionStorage.setItem(k, v); } catch (e) { /* private mode: links still work */ } },
  };
  const q = new URLSearchParams(location.search);
  if (q.get('konto')) store.set('abz-konto', q.get('konto'));
  // A student account has no Redaktion; links keep that while you click around.
  const student = () => store.get('abz-konto') === 'schueler';
  const link = (path) => (student() && !/konto=/.test(path) ? `${path}${path.includes('?') ? '&' : '?'}konto=schueler` : path);
  const home = (mode) => link(`./app.html${mode === 'redaktion' ? '?modus=redaktion' : ''}`);

  function mount({ title, mode = 'redaktion', back }) {
    document.documentElement.classList.add(`mode-${mode}`); // which side the page belongs to (variants may show it)
    const R = { done: [...window.Tickets.INITIAL.done] };
    const S = { done: [...window.Cards.INITIAL.done], closed: [...window.Cards.INITIAL.closed] };
    UI.mount({
      title,
      dock: false, // the bottom bar is the home page's
      backHref: back || home(mode),
      getLists: () => (mode === 'redaktion' ? { done: R.done, closed: [] } : S),
      describe: window.Cards.describe,
    });
    if (mode === 'redaktion') {
      UI.configure({
        capTitle: 'Erledigt', panelTitle: 'Erledigt', themed: false, panelEmpty: 'Noch nichts erledigt.',
        getLists: () => ({ done: R.done, closed: [] }),
        panelGroups: () => window.Tickets.groups(R.done, {}),
      });
      UI.update({ open: window.Tickets.INITIAL.open.length, done: R.done.length, closed: 0, steckbriefDone: store.get('abz-steckbrief') === 'done' });
    } else {
      UI.configure({ capTitle: 'Abgegeben', panelTitle: 'Abgegeben', getLists: () => S, describe: window.Cards.describe });
      UI.update({ open: window.Cards.INITIAL.open.length, done: S.done.length, closed: S.closed.length, steckbriefDone: store.get('abz-steckbrief') === 'done' });
    }
    return { R, S };
  }

  window.Page = { mount, link, home, student, store, params: q };
})();
