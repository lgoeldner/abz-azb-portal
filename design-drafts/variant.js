'use strict';
/* Design variants for the whole draft set (every page loads this in <head>).
   magazin: the editorial variant (magazin.css). Its saved state is the checkpoint (git tag magazin-stand-1);
   bulletin, cover, spalte and pult are variations built on it (magazin-varianten.css, html.t-magazin plus
   html.t-<name>). The default everywhere is pult: Magazin with the Redaktion's side on the desk (cooler page,
   blue accent). basis: the neutral iOS base, without either.
   ?v=<name> picks one for the rest of the tab; the overview (index.html) forgets the choice, so its links
   open the default. The character variants of themes.js (?v=jahrbuch …) are separate and switch this
   one off for their page. */
(function () {
  // Headings and controls: Metropolis (Fontsource on jsDelivr, pinned). Text: Merriweather (Google Fonts).
  const metropolis = (w, it) => `https://cdn.jsdelivr.net/npm/@fontsource/metropolis@5.3.0/latin-${w}${it ? '-italic' : ''}.css`;
  const MAGAZIN = [
    ...[400, 500, 600, 700, 800, 900].map((w) => metropolis(w)),
    'https://fonts.googleapis.com/css2?family=Merriweather:ital,opsz,wght@0,18..144,300..900;1,18..144,300..900&display=swap',
  ];
  const VARIANTS = {
    magazin: { classes: ['t-magazin'], fonts: MAGAZIN },
    bulletin: { classes: ['t-magazin', 't-bulletin'], fonts: [...MAGAZIN, ...[700, 800, 900].map((w) => metropolis(w, true))] },
    cover: { classes: ['t-magazin', 't-cover'], fonts: MAGAZIN },
    spalte: { classes: ['t-magazin', 't-spalte'], fonts: MAGAZIN },
    pult: { classes: ['t-magazin', 't-pult'], fonts: MAGAZIN },
  };
  const DEFAULT = 'pult';
  const KEY = 'abz-variant';
  let q = null;
  try { q = new URLSearchParams(location.search).get('v'); } catch (e) { /* no URL API */ }
  let stored = null;
  try {
    if (q === 'basis' || (q && VARIANTS[q])) sessionStorage.setItem(KEY, q); // basis is remembered too
    stored = sessionStorage.getItem(KEY);
  } catch (e) { /* storage blocked: only this page */ }
  let v;
  if (q) v = VARIANTS[q] ? q : null; // basis, or another kind of variant (themes.js): not this one
  else if (stored) v = VARIANTS[stored] ? stored : null;
  else v = DEFAULT;
  if (!v) return;
  const V = VARIANTS[v];
  V.classes.forEach((c) => document.documentElement.classList.add(c));
  V.fonts.forEach((href) => {
    const l = document.createElement('link');
    l.rel = 'stylesheet';
    l.href = href;
    document.head.appendChild(l);
  });
})();
