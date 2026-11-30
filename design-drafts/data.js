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

  // The viewer's own account (GET /me, passkeys, reminder preference, accepted consent).
  const ACCOUNT = {
    email: 'alex.kaiser@lmgu.de',
    passkeys: [{ id: 'k1', created: '2026-11-12' }],
    reminders: true,
    consented: '2026-09-14',
  };

  window.D = { ACCOUNT, PEOPLE, byId, TEAM, ELIGIBLE, POLLS, first: (id) => byId[id].name.split(' ')[0] };
})();
