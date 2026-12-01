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
     Quotes and photos have one collection each: whose quote it is comes from its source (a teacher or
     someone from the year), and photos carry a tag instead (one of PHOTO_TAGS, set by the Redaktion, or the
     uploader's own). Memories and ideas come in several kinds (a pill picks one; short: the pill's word,
     prompt: the text field's placeholder). end: days from today (null = open until the Redaktion closes
     it). repeatable: several per person. */
  const COLLECTIONS = [
    { id: 'c1', name: 'Zitate', kind: 'quote', status: 'open', end: null, repeatable: true, reminders: true },
    { id: 'c3', name: 'Fotos', kind: 'photo', status: 'open', end: null, repeatable: true },
    { id: 'c5', name: 'Schönste Erinnerung an die Oberstufe', short: 'Schönste Erinnerung', kind: 'memory', status: 'open', end: 25, repeatable: false, reminders: true,
      prompt: 'Ein Moment, an den du dich in zehn Jahren noch erinnerst …' },
    { id: 'c6', name: 'Peinlichste Momente', short: 'Peinlichster Moment', kind: 'memory', status: 'open', end: null, repeatable: true,
      prompt: 'Der Moment, über den die Stufe heute noch lacht …' },
    { id: 'c7', name: 'Ideen für die Abizeitung', short: 'Abizeitung', kind: 'idea', status: 'open', end: null, repeatable: true,
      prompt: 'Eine Rubrik, ein Spiel, eine Seite, die nicht fehlen darf …' },
    { id: 'c8', name: 'Abistreich', short: 'Abistreich', kind: 'idea', status: 'open', end: 9, repeatable: true,
      prompt: 'Was machen wir am letzten Schultag mit der Schule?' },
    { id: 's1', name: 'Steckbrief', kind: 'steckbrief', status: 'open', end: 30, repeatable: false, reminders: true },
  ];
  // Tags a photo can get at upload (the Redaktion keeps this list); anyone can also type their own.
  const PHOTO_TAGS = ['Abifahrt Mallorca', 'Mottowoche', 'Sportfest', 'Unterricht', 'Pausen'];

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
    { id: 'b7', cat: 'c1', author: 'carla', status: 'pending', when: '20. Nov.', title: 'Ben', body: 'Ich hab nicht verschlafen, ich hab nur später angefangen.', context: '' },
    { id: 'b8', cat: 'c1', author: 'paul', status: 'pending', when: '22. Nov.', title: 'Mia', body: 'Wenn ich das Abi schaffe, schafft es jeder. Das ist kein Kompliment.', context: 'Lerngruppe vor Mathe' },
    { id: 'b9', cat: 'c3', tag: 'Abifahrt Mallorca', author: 'me', status: 'pending', when: '24. Nov.', title: 'Erster Abend am Strand', body: '', context: '',
      photos: [ph(1, 1.5, 'Sonnenuntergang am ersten Abend'), ph(2, 0.75, 'Lena und Sophie'), ph(3, 1.33, '')] },
    { id: 'b10', cat: 'c3', tag: 'Abifahrt Mallorca', author: 'sophie', status: 'pending', when: '25. Nov.', title: 'Bootstour', body: '', context: 'Tag 3',
      photos: [ph(4, 1.78, 'Die halbe Stufe auf einem Boot'), ph(5, 1, '')] },
    { id: 'b11', cat: 'c3', tag: 'Abifahrt Mallorca', author: 'ben', status: 'pending', when: '25. Nov.', title: 'Palma', body: '', context: '', photos: [ph(6, 0.8, 'Kathedrale'), ph(7, 1.5, '')] },
    { id: 'b12', cat: 'c3', tag: 'Abifahrt Mallorca', author: 'mia', status: 'pending', when: '26. Nov.', title: 'Letzter Abend', body: '', context: '', photos: [ph(8, 1.33, 'Alle zusammen')] },
    { id: 'b13', cat: 'c3', tag: 'Mottowoche', author: 'me', status: 'pending', when: '14. Nov.', title: 'Zeitreise-Tag', body: '', context: '', photos: [ph(9, 0.75, '2000er'), ph(10, 1.5, '')] },
    { id: 'b14', cat: 'c3', tag: 'Mottowoche', author: 'jonas', status: 'pending', when: '15. Nov.', title: 'Kindheitshelden', body: '', context: '', photos: [ph(11, 1, 'Drei Pikachus, ein Batman')] },
    { id: 'b15', cat: 'c5', author: 'hannah', status: 'pending', when: '19. Nov.', title: 'Die Nacht vor der Mathe-Klausur', body: 'Acht Leute, ein Wohnzimmer, drei Pizzen und eine Wand voller Formeln. Gelernt haben wir vielleicht zwei Stunden, gelacht die ganze Nacht. Bestanden haben trotzdem alle.', context: 'Q2, Februar' },
    { id: 'b16', cat: 'c5', author: 'elias', status: 'pending', when: '21. Nov.', title: 'Sommerfest', body: 'Als die Lehrerband „Wonderwall“ gespielt hat und die ganze Stufe mitgesungen hat, auch die, die das Lied nicht kannten.', context: '' },
    { id: 'b17', cat: 'c6', author: 'me', status: 'withdrawn', when: '10. Nov.', title: 'Referat mit falscher Datei', body: 'Statt der Präsentation lief zehn Sekunden lang mein Urlaubsvideo.', context: '' },
    { id: 'b18', cat: 'c6', author: 'luis', status: 'pending', when: '18. Nov.', title: 'Der Feueralarm', body: 'Ich war es nicht. Aber ich stand am nächsten dran.', context: '' },
    { id: 'b19', cat: 'c7', author: 'me', status: 'accepted', when: '30. Okt.', title: 'Lehrer-Steckbriefe', body: 'Jede Lehrkraft beantwortet dieselben fünf Fragen wie wir. Am besten mit Kinderfoto.', context: 'Frau Albers fände das gut.',
      notes: [{ id: 'n2', kind: 'note', who: 'lena', when: '2. Nov.', text: 'Kommt auf die Seiten 40 bis 43.', resolved: false }, { id: 'n3', kind: 'request', who: 'me', when: '5. Nov.', text: 'Bitte noch „mit Lieblingsfach“ ergänzen.', resolved: true }] },
    { id: 'b20', cat: 'c7', author: 'greta', status: 'pending', when: '20. Nov.', title: 'Rätselseite', body: 'Ein Kreuzworträtsel nur mit Insidern aus unserer Stufe.', context: '' },
    { id: 'b21', cat: 'c7', author: 'theo', status: 'pending', when: '23. Nov.', title: 'Prognosen', body: 'Wer wird was? Jede Person bekommt eine Vorhersage, die Stufe stimmt ab.', context: '' },
    { id: 'b22', cat: 'c8', author: 'moritz', status: 'pending', when: '27. Nov.', title: 'Schulhof als Strand', body: 'Sand, Liegestühle, Eiswagen. Die Lehrkräfte bekommen Sonnencreme.', context: '' },
    // Steckbriefe (kind steckbrief): answers by template key, photos by slot.
    { id: 'sb1', cat: 's1', author: 'lena', status: 'pending', when: '20. Nov.', title: 'Steckbrief', body: '', context: '', photos: { foto: ph(21, 0.8), kinderfoto: ph(22, 0.8) },
      answers: { name: 'Lena Fischer', spitzname: 'Leni', geburtstag: '04.03.', fehltage: 'zwölf, alle berechtigt', lieblingsfach: 'Deutsch', hassfach: 'Physik', lieblingsessen: 'Lasagne', pausensnack: 'Bäcker', lieblingsort: 'Bank vor der Bibliothek', song: 'Mr. Brightside – The Killers', typ_morgen: 'körperlich anwesend', typ_reihe: 'erste Reihe', typ_hausaufgaben: 'gemacht', in_zehn_jahren: 'Journalistin in Hamburg', ohne: 'Kaffee und Sophie', letzte_worte: 'Danke für alles, ihr Chaoten.', unterschrift: 'Lena' } },
    { id: 'sb2', cat: 's1', author: 'paul', status: 'pending', when: '22. Nov.', title: 'Steckbrief', body: '', context: '', photos: { foto: ph(23, 0.8) },
      answers: { name: 'Paul Meyer', spitzname: 'Paule', lieblingsfach: 'Sport', hassfach: 'Latein', typ_morgen: 'noch im Bett', typ_reihe: 'letzte Reihe', typ_hausaufgaben: 'im Bus gemacht', ausrede: 'Mein Hund hat das WLAN gefressen.' } },
    { id: 'sb3', cat: 's1', author: 'carla', status: 'pending', when: '25. Nov.', title: 'Steckbrief', body: '', context: '', photos: { foto: ph(24, 0.8), kinderfoto: ph(25, 0.8) },
      answers: { name: 'Carla Schulz', spitzname: 'Caro', geburtstag: '19.11.', lieblingsfach: 'Kunst', lieblingsessen: 'Sushi', song: 'Dancing Queen – ABBA', typ_morgen: 'hellwach', typ_reihe: 'goldene Mitte', in_zehn_jahren: 'Mit eigenem Atelier', vermissen: 'Die Pausen auf dem Dach', nicht_vermissen: 'Mathe in der siebten Stunde' } },
  ];

  /* Administration. Every account (the year group above, plus people waiting for approval and guests who
     are not part of the year group), the activity log, the mail status and log, ticket areas, documents. */
  const ACCOUNTS = [
    ...PEOPLE.map((p, i) => ({ id: p.id, name: p.name, role: p.role, admitted: true, cohort: true,
      email: `${p.name.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(' ', '.')}@lmgu.de`,
      content: i < 22, grants: p.id === 'lena' ? ['c1', 'c2', 'p7'] : p.id === 'paul' ? ['c3'] : [] })),
    { id: 'nina', name: 'Nina Vogel', role: 'student', admitted: false, cohort: true, email: 'nina.vogel@lmgu.de', content: false, grants: [] },
    { id: 'tom', name: 'Tom Berger', role: 'student', admitted: false, cohort: true, email: 'tom.berger@lmgu.de', content: false, grants: [] },
    { id: 'albers', name: 'Katrin Albers', role: 'student', admitted: true, cohort: false, email: 'k.albers@lmgu.de', content: true, grants: [] },
  ];

  // GET /admin/audit (recent first) and GET /admin/status
  const AUDIT = [
    { action: 'submission.created', actor: 'Moritz Schmid', entity: 'Abistreich', day: 'Heute', time: '09:41' },
    { action: 'user.updated', actor: 'Alex Kaiser', entity: 'Mia Weber', day: 'Heute', time: '08:15' },
    { action: 'poll.status', actor: 'Lena Fischer', entity: 'Unser Abimotto', day: 'Heute', time: '07:58' },
    { action: 'correction.created', actor: 'Alex Kaiser', entity: 'Lehrer-Steckbriefe', day: 'Gestern', time: '21:03' },
    { action: 'ticket.reviewed', actor: 'Lena Fischer', entity: 'Grußwort der Schulleitung einholen', day: 'Gestern', time: '18:22' },
    { action: 'attachment.created', actor: 'Sophie Schmitt', entity: 'Bootstour', day: 'Gestern', time: '16:47' },
    { action: 'category.created', actor: 'Paul Meyer', entity: 'Fotos vom Sportfest', day: 'Gestern', time: '12:10' },
    { action: 'document.updated', actor: 'Jonas Hartmann', entity: 'Sitzung 27. November', day: '27. Nov.', time: '19:30' },
    { action: 'user.deleted', actor: 'Alex Kaiser', entity: 'Testkonto', day: '27. Nov.', time: '10:02' },
    { action: 'submission.status', actor: 'Finn Wagner', entity: 'Herr Brandt', day: '26. Nov.', time: '14:18' },
  ];
  const SYSTEM = { backupStale: false, backupLast: 'heute, 04:12', uploadMB: 1236.4 };

  // GET /admin/email/status, settings and messages (destinations are masked, never full addresses)
  const EMAIL = {
    provider: 'Brevo', configured: true, day: '30. Nov.',
    used: 34, reserved: 2, limit: 300, login: 20, reminder: 14, pending: 0, failed: 1, credits: 266,
    settings: { daily: 300, reminders: 150, loginReserve: 150, pauseReminders: false, pauseAll: false },
    messages: [
      { id: 'm1', to: 'n•••@lmgu.de', kind: 'login', status: 'delivered', when: 'Heute, 09:12', attempts: [['Angenommen', '09:12'], ['Zugestellt', '09:12']] },
      { id: 'm2', to: 'c•••@lmgu.de', kind: 'reminder', status: 'delivered', when: 'Heute, 08:00', attempts: [['Angenommen', '08:00'], ['Zugestellt', '08:01']] },
      { id: 'm3', to: 'f•••@lmgu.de', kind: 'reminder', status: 'failed', when: 'Heute, 08:00', attempts: [['Angenommen', '08:00'], ['Fehlgeschlagen: Postfach voll', '08:03']] },
      { id: 'm4', to: 'a•••@lmgu.de', kind: 'login', status: 'accepted', when: 'Heute, 07:55', attempts: [['Angenommen', '07:55']] },
      { id: 'm5', to: 'l•••@lmgu.de', kind: 'login', status: 'delivered', when: 'Gestern, 22:40', attempts: [['Angenommen', '22:40'], ['Zugestellt', '22:40']] },
      { id: 'm6', to: 'e•••@lmgu.de', kind: 'reminder', status: 'delivered', when: 'Gestern, 08:00', attempts: [['Angenommen', '08:00'], ['Zugestellt', '08:00']] },
    ],
  };

  // Ticket areas (Bereiche): labels only.
  const AREAS = ['Texte', 'Zitate', 'Fotos', 'Layout', 'Werbung', 'Druck', 'Orga'];

  // Shared Redaktion documents (kind meeting | note, markdown body). unread: changed by someone else since you looked.
  const DOCUMENTS = [
    { id: 'd1', title: 'Sitzung 27. November', kind: 'meeting', by: 'jonas', edited: '27. Nov.', unread: true,
      body: '<h3>Anwesend</h3><p>Lena, Paul, Jonas, Sophie, Ben, Alex</p><h3>Beschlüsse</h3><ul><li>Abgabe aller Texte bis 15. Januar</li><li>Druckerei: Angebot von Druckhaus Weber annehmen</li><li>Fotos der Mottowoche: Sophie sortiert vor</li></ul><h3>Offen</h3><p>Wer übernimmt das Layout der Lehrerseiten?</p>' },
    { id: 'd2', title: 'Seitenplan', kind: 'note', by: 'lena', edited: '25. Nov.', unread: false,
      // Saving it answers 409 once: Lena changed it meanwhile (shows the conflict alert)
      remote: { by: 'lena', body: '<p>Gesamt 100 Seiten.</p><ul><li>1–4: Grußworte</li><li>5–62: Steckbriefe</li><li>63–74: Fahrten und Feste</li><li>75–90: Zitate und Rubriken</li><li>91–100: Sponsoren</li></ul>' },
      body: '<p>Gesamt 96 Seiten.</p><ul><li>1–4: Grußworte</li><li>5–60: Steckbriefe</li><li>61–72: Fahrten und Feste</li><li>73–88: Zitate und Rubriken</li><li>89–96: Sponsoren</li></ul>' },
    { id: 'd3', title: 'Sitzung 13. November', kind: 'meeting', by: 'me', edited: '13. Nov.', unread: false,
      body: '<h3>Beschlüsse</h3><ul><li>Neues Ticketsystem ausprobieren</li><li>Motto-Umfrage startet am 20. November</li></ul>' },
    { id: 'd4', title: 'Kontakte Sponsoren', kind: 'note', by: 'ben', edited: '2. Nov.', unread: true,
      body: '<p>Alle zwölf haben zugesagt. Rechnungen gehen an den Förderverein.</p>' },
  ];

  // The viewer's own account (GET /me, passkeys, reminder preference, accepted consent).
  const ACCOUNT = {
    email: 'alex.kaiser@lmgu.de',
    passkeys: [{ id: 'k1', created: '2026-11-12' }],
    reminders: true,
    consented: '2026-09-14',
  };

  window.D = { ACCOUNTS, AUDIT, SYSTEM, EMAIL, AREAS, DOCUMENTS, ACCOUNT, COLLECTIONS, PHOTO_TAGS, SUBMISSIONS, PEOPLE, byId, TEAM, ELIGIBLE, POLLS, first: (id) => byId[id].name.split(' ')[0] };
})();
