'use strict';
/* Design variants for the whole draft set (every page loads this in <head>).
   magazin: the editorial variant (magazin.css). On for ?v=magazin and for the rest of the tab after that,
   off again with ?v=basis (also remembered for the tab); on by default under /magazin/ (the Pages copy) and on a host
   named *magazin*. The character variants of
   themes.js (?v=jahrbuch …) are separate and switch this one off for their page. */
(function () {
  const FONTS = {
    // Headings and controls: Metropolis (Fontsource on jsDelivr, pinned). Text: Merriweather (Google Fonts).
    magazin: [
      ...[400, 500, 600, 700, 800, 900].map((w) => `https://cdn.jsdelivr.net/npm/@fontsource/metropolis@5.3.0/latin-${w}.css`),
      'https://fonts.googleapis.com/css2?family=Merriweather:ital,opsz,wght@0,18..144,300..900;1,18..144,300..900&display=swap',
    ],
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
  else v = /magazin/.test(location.hostname) || /\/magazin\//.test(location.pathname) ? 'magazin' : null;
  if (!v) return;
  document.documentElement.classList.add('t-' + v);
  FONTS[v].forEach((href) => {
    const l = document.createElement('link');
    l.rel = 'stylesheet';
    l.href = href;
    document.head.appendChild(l);
  });
})();
