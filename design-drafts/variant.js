'use strict';
/* Design variants for the whole draft set (every page loads this in <head>).
   magazin: the editorial variant (magazin.css). On for ?v=magazin and for the rest of the tab after that,
   off again with ?v=basis (also remembered for the tab); on by default on the Netlify site abz-ui-magazin. The character variants of
   themes.js (?v=jahrbuch …) are separate and switch this one off for their page. */
(function () {
  const FONTS = {
    // Headings: Gotham where it is installed (licensed, not on Google Fonts), else Montserrat, the closest
    // free geometric match. Text: Merriweather.
    magazin: 'family=Montserrat:ital,wght@0,400..900;1,400..900&family=Merriweather:ital,opsz,wght@0,18..144,300..900;1,18..144,300..900',
  };
  const KEY = 'abz-variant';
  let q = null;
  try { q = new URLSearchParams(location.search).get('v'); } catch (e) { /* no URL API */ }
  let stored = null;
  try {
    if (q === 'basis' || (q && FONTS[q])) sessionStorage.setItem(KEY, q); // basis is remembered too (it wins over the host)
    stored = sessionStorage.getItem(KEY);
  } catch (e) { /* storage blocked: only this page */ }
  let v = null;
  if (q === 'basis') v = null;
  else if (q) v = FONTS[q] ? q : null; // another kind of variant (themes.js): not this one
  else if (stored) v = FONTS[stored] ? stored : null;
  else v = /magazin/.test(location.hostname) ? 'magazin' : null;
  if (!v) return;
  document.documentElement.classList.add('t-' + v);
  const l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href = `https://fonts.googleapis.com/css2?${FONTS[v]}&display=swap`;
  document.head.appendChild(l);
})();
