'use strict';
/* Placeholder data shared by every page: the year group (people and roles) and the poll collections.
   Shapes follow docs/implementation-contract.md (User, Category, PollResult); names are invented. */
(function () {
  // The year group. role: student | manager (Redaktion) | admin. 'me' is the viewer.
  const PEOPLE = [
    { id: 'me', name: 'Alex Kaiser', role: 'admin' },
    { id: 'lena', name: 'Lena Fischer', role: 'manager' },
    { id: 'paul', name: 'Paul Meyer', role: 'manager' },
    { id: 'jonas', name: 'Jonas Hartmann', role: 'manager' },
    { id: 'sophie', name: 'Sophie Schmitt', role: 'manager' },
    { id: 'ben', name: 'Ben Hoffmann', role: 'manager' },
    { id: 'mia', name: 'Mia Weber', role: 'manager' },
    { id: 'carla', name: 'Carla Schulz', role: 'student' },
    { id: 'noah', name: 'Noah Klein', role: 'student' },
    { id: 'luis', name: 'Luis Wolf', role: 'student' },
    { id: 'emma', name: 'Emma Becker', role: 'student' },
    { id: 'finn', name: 'Finn Wagner', role: 'student' },
    { id: 'hannah', name: 'Hannah Koch', role: 'student' },
    { id: 'elias', name: 'Elias Richter', role: 'student' },
    { id: 'lea', name: 'Lea Neumann', role: 'student' },
    { id: 'felix', name: 'Felix Schwarz', role: 'student' },
    { id: 'marie', name: 'Marie Zimmermann', role: 'student' },
    { id: 'leon', name: 'Leon Braun', role: 'student' },
    { id: 'clara', name: 'Clara Krüger', role: 'student' },
    { id: 'anton', name: 'Anton Hofmann', role: 'student' },
    { id: 'ida', name: 'Ida Lange', role: 'student' },
    { id: 'moritz', name: 'Moritz Schmid', role: 'student' },
    { id: 'frieda', name: 'Frieda Werner', role: 'student' },
    { id: 'jakob', name: 'Jakob Krause', role: 'student' },
    { id: 'greta', name: 'Greta Meier', role: 'student' },
    { id: 'theo', name: 'Theo Lehmann', role: 'student' },
  ];
  const byId = Object.fromEntries(PEOPLE.map((p) => [p.id, p]));
  const ELIGIBLE = PEOPLE.length;
  const TEAM = PEOPLE.filter((p) => p.role !== 'student');

  // Person-poll results: [personId, votes], any order (the chart sorts them).
  const famous = [['ben', 7], ['carla', 5], ['noah', 4], ['mia', 2], ['luis', 2], ['finn', 1], ['hannah', 1], ['theo', 1], ['greta', 1], ['elias', 1]];
  const spruch = [['paul', 9], ['mia', 8], ['luis', 6], ['ben', 5], ['clara', 4], ['moritz', 3], ['jonas', 2], ['emma', 2], ['anton', 2], ['frieda', 1], ['leon', 1], ['ida', 1], ['jakob', 1], ['lea', 1], ['felix', 1], ['marie', 1], ['noah', 1]];

  /* Poll collections (ballot kinds). status: draft | open | closed. end: days from today (negative = ended),
     null = ongoing (closed by hand). results: proposal → counts in option order; person → [id, n]; words → [word, n]. */
  const POLLS = [
    { id: 'p1', name: 'Ziel der Abifahrt', kind: 'proposal', status: 'closed', end: -41, date: '18. Okt.', voted: 26, max: 1,
      options: ['Mallorca', 'Prag', 'Amsterdam'], results: [14, 7, 5] },
    { id: 'p2', name: 'Beste Erinnerung aus der 11. Klasse', kind: 'proposal', status: 'closed', end: -25, date: '3. Nov.', voted: 24, max: 1,
      options: ['Skifahrt im Februar', 'Sommerfest auf dem Pausenhof', 'Projektwoche'], results: [15, 9, 0] },
    { id: 'p3', name: 'Lieblingstag der Mottowoche', kind: 'proposal', status: 'closed', end: -16, date: '12. Nov.', voted: 26, max: 1,
      options: ['Kindheitshelden', 'Zeitreise 2000er', 'Erster Schultag', 'Alles außer Rucksack'], results: [8, 11, 5, 2] },
    { id: 'p4', name: 'Wer wird zuerst berühmt?', kind: 'person', status: 'open', end: 1, voted: 25, max: 1, allPeople: true, selfVote: false,
      results: famous },
    { id: 'p5', name: 'Was darf auf der Abifeier nicht fehlen?', kind: 'proposal', status: 'open', end: 5, voted: 23, max: 3,
      options: ['Fotobox', 'Live-Band', 'Candybar', 'Lehrer-Karaoke', 'Feuerwerk'], results: [17, 12, 10, 7, 3] },
    { id: 'p6', name: 'Bester Ort in der Freistunde', kind: 'proposal', status: 'open', end: 6, voted: 9, max: 1,
      options: ['Oberstufenraum', 'Bäcker an der Ecke', 'Pausenhof in der Sonne', 'Bibliothek (angeblich lernen)'], results: [3, 4, 1, 1] },
    { id: 'p7', name: 'Unser Abimotto', kind: 'proposal', status: 'open', end: 10, voted: 18, max: 1, reminders: true,
      options: ['Abizeitbetrug – 13 Jahre abgesessen', 'ABIversal – ein Jahrgang, viele Welten', 'Abikalypse – wir sind raus'], results: [9, 6, 3] },
    { id: 'p8', name: 'Wer hat immer einen guten Spruch?', kind: 'person', status: 'open', end: 14, voted: 21, max: 3, allPeople: true, selfVote: false,
      results: spruch },
    { id: 'p9', name: 'Unser Jahrgang in 3 Wörtern', kind: 'words', status: 'open', end: null, voted: 12, max: 3,
      results: [['laut', 6], ['chaotisch', 5], ['legendär', 4], ['müde', 3], ['herzlich', 3], ['kreativ', 2], ['verplant', 2], ['ehrgeizig', 2], ['lustig', 2], ['spontan', 1], ['zusammen', 1], ['koffeinsüchtig', 1], ['einzigartig', 1], ['laut!', 1], ['unpünktlich', 1], ['bunt', 1]] },
    // Drafts: not visible to students yet.
    { id: 'd1', name: 'Lieblingslehrer:in', kind: 'proposal', status: 'draft', end: 14, voted: 0, max: 1,
      edited: 'vor 3 Tagen', options: ['Frau Albers', 'Herr Brandt', 'Frau Kunz', 'Herr Okafor', 'Frau Petrović', 'Herr Sommer'] },
    { id: 'd2', name: 'Song für den Einzug beim Abiball', kind: 'proposal', status: 'draft', end: 21, voted: 0, max: 1,
      edited: 'gestern', options: ['Mr. Brightside', 'Don’t Stop Me Now', 'Wonderwall', 'Atemlos'] },
  ];

  /* Contribution collections (kind idea | quote | memory | photo | steckbrief) and what was handed in.
     end: days from today (null = open until the Redaktion closes it). repeatable: several per person. */
  const COLLECTIONS = [
    { id: 'c1', name: 'Lehrerzitate', kind: 'quote', status: 'open', end: null, repeatable: true, desc: 'Was Lehrkräfte im Unterricht gesagt haben. Bitte mit Fach.' },
    { id: 'c2', name: 'Zitate aus dem Jahrgang', kind: 'quote', status: 'open', end: 20, repeatable: true, reminders: true, desc: 'Sprüche aus Pausen, Kursen und Chats.' },
    { id: 'c3', name: 'Abifahrt Mallorca', kind: 'photo', status: 'open', end: 12, repeatable: true, desc: 'Eure besten Fotos von der Abifahrt, gern mit Bildtext.' },
    { id: 'c4', name: 'Mottowoche', kind: 'photo', status: 'closed', end: -10, date: '20. Nov.', repeatable: true },
    { id: 'c5', name: 'Schönste Erinnerung an die Oberstufe', kind: 'memory', status: 'open', end: 25, repeatable: false, reminders: true, desc: 'Ein Moment, an den du dich in zehn Jahren noch erinnerst.' },
    { id: 'c6', name: 'Peinlichste Momente', kind: 'memory', status: 'open', end: null, repeatable: true, desc: 'Anonym bleibt hier nichts, aber lustig wird es.' },
    { id: 'c7', name: 'Ideen für die Abizeitung', kind: 'idea', status: 'open', end: null, repeatable: true, desc: 'Rubriken, Spiele, Seiten, die nicht fehlen dürfen.' },
    { id: 'c8', name: 'Abistreich', kind: 'idea', status: 'open', end: 9, repeatable: true },
    { id: 'c9', name: 'Fotos vom Sportfest', kind: 'photo', status: 'draft', end: 30, repeatable: true, edited: 'gestern' },
    { id: 's1', name: 'Steckbrief', kind: 'steckbrief', status: 'open', end: 30, repeatable: false, reminders: true },
  ];

  // Placeholder photos: a soft gradient per seed, at a natural aspect ratio (w / h).
  const ph = (seed, ratio, caption = '') => ({ id: `ph${seed}`, seed, ratio, caption });
  /* Submissions. status: pending (Eingereicht) | withdrawn | accepted | rejected. when: date label.
     revisions: earlier versions, oldest first. notes: corrections from the author ('request') and
     annotations from the Redaktion ('note'). */
  const SUBMISSIONS = [
    { id: 'b1', cat: 'c1', author: 'me', status: 'pending', when: '12. Nov.', title: 'Herr Brandt, Mathe', body: 'Wer jetzt noch redet, schreibt morgen einen Test. Und wer nicht redet, auch.', context: 'Kurz vor den Herbstferien, Q1.',
      revisions: [{ version: 1, when: '12. Nov.', title: 'Herr Brandt', body: 'Wer jetzt noch redet, schreibt morgen einen Test.', context: '' }] },
    { id: 'b2', cat: 'c1', author: 'me', status: 'pending', when: '3. Nov.', title: 'Frau Kunz, Deutsch', body: 'Interpretieren heißt nicht, dass ihr euch etwas ausdenkt. Meistens jedenfalls.', context: '' },
    { id: 'b3', cat: 'c1', author: 'lena', status: 'pending', when: '28. Okt.', title: 'Herr Okafor, Bio', body: 'Die Mitochondrien sind nicht das Kraftwerk der Zelle, sie sind eure letzte Hoffnung.', context: 'Abiturvorbereitung, Mai',
      notes: [{ id: 'n1', kind: 'note', who: 'paul', when: '30. Okt.', text: 'Passt gut auf die Bio-Seite.', resolved: false }] },
    { id: 'b4', cat: 'c1', author: 'noah', status: 'pending', when: '2. Nov.', title: 'Frau Petrović, Englisch', body: 'Your homework is not optional, it is mandatory. Emotionally.', context: '' },
    { id: 'b5', cat: 'c1', author: 'emma', status: 'pending', when: '9. Nov.', title: 'Herr Sommer, Sport', body: 'Wer nicht läuft, der geht. Und zwar schneller.', context: 'Bundesjugendspiele' },
    { id: 'b6', cat: 'c1', author: 'finn', status: 'withdrawn', when: '1. Nov.', title: 'Herr Brandt', body: 'Das steht doch im Buch. Irgendwo.', context: '' },
    { id: 'b7', cat: 'c2', author: 'carla', status: 'pending', when: '20. Nov.', title: 'Ben', body: 'Ich hab nicht verschlafen, ich hab nur später angefangen.', context: '' },
    { id: 'b8', cat: 'c2', author: 'paul', status: 'pending', when: '22. Nov.', title: 'Mia', body: 'Wenn ich das Abi schaffe, schafft es jeder. Das ist kein Kompliment.', context: 'Lerngruppe vor Mathe' },
    { id: 'b9', cat: 'c3', author: 'me', status: 'pending', when: '24. Nov.', title: 'Erster Abend am Strand', body: '', context: '',
      photos: [ph(1, 1.5, 'Sonnenuntergang am ersten Abend'), ph(2, 0.75, 'Lena und Sophie'), ph(3, 1.33, '')] },
    { id: 'b10', cat: 'c3', author: 'sophie', status: 'pending', when: '25. Nov.', title: 'Bootstour', body: '', context: 'Tag 3',
      photos: [ph(4, 1.78, 'Die halbe Stufe auf einem Boot'), ph(5, 1, '')] },
    { id: 'b11', cat: 'c3', author: 'ben', status: 'pending', when: '25. Nov.', title: 'Palma', body: '', context: '', photos: [ph(6, 0.8, 'Kathedrale'), ph(7, 1.5, '')] },
    { id: 'b12', cat: 'c3', author: 'mia', status: 'pending', when: '26. Nov.', title: 'Letzter Abend', body: '', context: '', photos: [ph(8, 1.33, 'Alle zusammen')] },
    { id: 'b13', cat: 'c4', author: 'me', status: 'pending', when: '14. Nov.', title: 'Zeitreise-Tag', body: '', context: '', photos: [ph(9, 0.75, '2000er'), ph(10, 1.5, '')] },
    { id: 'b14', cat: 'c4', author: 'jonas', status: 'pending', when: '15. Nov.', title: 'Kindheitshelden', body: '', context: '', photos: [ph(11, 1, 'Drei Pikachus, ein Batman')] },
    { id: 'b15', cat: 'c5', author: 'hannah', status: 'pending', when: '19. Nov.', title: 'Die Nacht vor der Mathe-Klausur', body: 'Acht Leute, ein Wohnzimmer, drei Pizzen und eine Wand voller Formeln. Gelernt haben wir vielleicht zwei Stunden, gelacht die ganze Nacht. Bestanden haben trotzdem alle.', context: 'Q2, Februar' },
    { id: 'b16', cat: 'c5', author: 'elias', status: 'pending', when: '21. Nov.', title: 'Sommerfest', body: 'Als die Lehrerband „Wonderwall“ gespielt hat und die ganze Stufe mitgesungen hat, auch die, die das Lied nicht kannten.', context: '' },
    { id: 'b17', cat: 'c6', author: 'me', status: 'withdrawn', when: '10. Nov.', title: 'Referat mit falscher Datei', body: 'Statt der Präsentation lief zehn Sekunden lang mein Urlaubsvideo.', context: '' },
    { id: 'b18', cat: 'c6', author: 'luis', status: 'pending', when: '18. Nov.', title: 'Der Feueralarm', body: 'Ich war es nicht. Aber ich stand am nächsten dran.', context: '' },
    { id: 'b19', cat: 'c7', author: 'me', status: 'accepted', when: '30. Okt.', title: 'Lehrer-Steckbriefe', body: 'Jede Lehrkraft beantwortet dieselben fünf Fragen wie wir. Am besten mit Kinderfoto.', context: 'Frau Albers fände das gut.',
      notes: [{ id: 'n2', kind: 'note', who: 'lena', when: '2. Nov.', text: 'Kommt auf die Seiten 40 bis 43.', resolved: false }, { id: 'n3', kind: 'request', who: 'me', when: '5. Nov.', text: 'Bitte noch „mit Lieblingsfach“ ergänzen.', resolved: true }] },
    { id: 'b20', cat: 'c7', author: 'greta', status: 'pending', when: '20. Nov.', title: 'Rätselseite', body: 'Ein Kreuzworträtsel nur mit Insidern aus unserer Stufe.', context: '' },
    { id: 'b21', cat: 'c7', author: 'theo', status: 'pending', when: '23. Nov.', title: 'Prognosen', body: 'Wer wird was? Jede Person bekommt eine Vorhersage, die Stufe stimmt ab.', context: '' },
    { id: 'b22', cat: 'c8', author: 'moritz', status: 'pending', when: '27. Nov.', title: 'Schulhof als Strand', body: 'Sand, Liegestühle, Eiswagen. Die Lehrkräfte bekommen Sonnencreme.', context: '' },
  ];

  // The viewer's own account (GET /me, passkeys, reminder preference, accepted consent).
  const ACCOUNT = {
    email: 'alex.kaiser@lmgu.de',
    passkeys: [{ id: 'k1', created: '2026-11-12' }],
    reminders: true,
    consented: '2026-09-14',
  };

  window.D = { ACCOUNT, COLLECTIONS, SUBMISSIONS, PEOPLE, byId, TEAM, ELIGIBLE, POLLS, first: (id) => byId[id].name.split(' ')[0] };
})();
