import type { Answer, HistoryEntry, Id, Status, StoreSeed, TerminRecord } from '../domain';

/* Demo data (?demo), written for 28 Nov 2026 (use fixedClock('2026-11-28')).
   Nested shape for readability; toStoreSeed() turns it into the store's records. */
type DemoEvent = TerminRecord & { guests: Id[]; history: HistoryEntry[] };
type DemoState = Omit<StoreSeed, 'events' | 'history' | 'eventGuests'> & { events: DemoEvent[] };

function demoState(): DemoState {
  const H = (at: string, by: Id, kind: HistoryEntry['kind'], data: object = {}) => ({ at, by, kind, ...data }) as HistoryEntry;
  /* Phone numbers are Bundesnetzagentur "Drama Numbers" (Berlin 030 23125 000–999): reserved for media, never assigned to anyone. */
  const contacts = {
    g9: [ { name: 'Katrin Vogel', role: 'Booking', phone: '+49 30 23125 101' }, { name: 'Ali Demir', role: 'Technik', phone: '+49 30 23125 102' } ],
    kk: [ { name: 'Gabriele Sommer', role: 'Veranstaltungsbüro', phone: '+49 30 23125 103' } ],
    rw: [ { name: 'Henrik Albers', role: 'Programm', phone: '+49 30 23125 104' } ],
    kb: [ { name: 'Nora Lindqvist', role: 'Booking', phone: '+49 30 23125 105' }, { name: 'Bernd Ott', role: 'Technik', phone: '+49 30 23125 106' } ],
    gh: [ { name: 'Clara Berger', role: 'Braut', phone: '+49 30 23125 107' } ],
    sh: [ { name: 'Dr. Ute Krämer', role: 'Dramaturgie', phone: '+49 30 23125 108' } ],
    lh: [ { name: 'Petra Lang', role: 'Programm', phone: '+49 30 23125 109' } ],
  };
  const venues = [
    { id: 'v1', name: 'Gebäude 9', address: 'Deutz-Mülheimer Str. 127, 51063 Köln', contacts: contacts.g9, notes: 'Backline vom Haus (Drums + Bass-Amp). Laden über die Rampe hinten links.', groupIds: ['g1'] },
    { id: 'v2', name: 'Kulturkirche Nippes', address: 'Siebachstr. 85, 50733 Köln', contacts: contacts.kk, notes: 'Parken im Hof, Einfahrt über die Siebachstraße. Kirche ist kalt – warme Kleidung für den Soundcheck.', groupIds: ['g1', 'g2'] },
    { id: 'v3', name: 'Rheinwiesen, Bühne Süd', address: 'Rheinuferpromenade, 40213 Düsseldorf', contacts: contacts.rw, notes: '', groupIds: ['g1'] },
    { id: 'v4', name: 'Kellerbühne', address: 'Lange Reihe 41, 20099 Hamburg', contacts: contacts.kb, notes: 'Enge Treppe zum Keller: Cases nur bis 60 cm Breite. Hotel Am Markt hat Bandrabatt.', groupIds: ['g1'] },
    { id: 'v5', name: 'Gut Heimendahl', address: 'Heimendahler Weg 3, 47647 Kerken', contacts: contacts.gh, notes: '', groupIds: ['g1'] },
    { id: 'v6', name: 'Nordlicht GmbH', address: 'Hafenstr. 2, 48153 Münster', contacts: [], notes: '', groupIds: ['g1'] },
    { id: 'v7', name: 'Schauspielhaus, Kammerspiele', address: 'Königsallee 15, 44789 Bochum', contacts: contacts.sh, notes: '', groupIds: ['g1'] },
    { id: 'v8', name: 'Literaturhaus', address: 'Großer Griechenmarkt 39, 50676 Köln', contacts: contacts.lh, notes: '', groupIds: ['g2'] },
  ];
  const ev = (id: Id, groupId: Id, venueId: Id, title: string, status: Status, pointPerson: Id, dates: [Id, string, string, string][], rest: Partial<DemoEvent> = {}): DemoEvent => ({
    id, groupId, venueId, title, status, pointPerson, createdBy: pointPerson,
    dates: dates.map(([did, date, start, end]) => ({ id: did, date, start, end })),
    confirmedDateId: null, deadline: '', confirmBy: '', notes: '', files: [], details: [], guests: [], history: [], ...rest,
  });
  const events = [
    ev('e1', 'g1', 'v1', 'Clubnacht im Gebäude 9', 'draft', 'm2', [['d11', '2026-12-12', '22:00', '23:30'], ['d12', '2026-12-13', '21:00', '22:30'], ['d13', '2026-12-19', '22:00', '23:30']],
      { deadline: '2026-12-03', confirmBy: '2026-12-05', details: ['sd1', 'sd2'], notes: 'Doppelkonzert mit Support-Act.\n60 Minuten Set, Backline vom Haus (Drums + Bass-Amp).\nGästeliste: 2 Plätze pro Person.',
        history: [H('2026-11-21T18:02:00Z', 'm2', 'created')] }),
    ev('e2', 'g1', 'v2', 'Weihnachtskonzert in der Kulturkirche', 'confirmed', 'm1', [['d21', '2026-12-20', '19:30', '21:30'], ['d22', '2026-12-22', '19:30', '21:30']],
      { confirmedDateId: 'd21', deadline: '2026-11-10', details: ['sd3'], notes: 'Akustisch, kein Schlagzeug. Kirche ist kalt – warme Kleidung für den Soundcheck.\nParken im Hof, Einfahrt über die Siebachstraße.',
        files: [{ name: 'Vertrag_Kulturkirche_2026.pdf', size: 248000 }],
        history: [H('2026-10-28T10:00:00Z', 'm1', 'created'), H('2026-11-12T16:40:00Z', 'm1', 'confirmed', { date: '2026-12-20' }),
          H('2026-11-12T16:45:00Z', 'm1', 'fileAdded', { name: 'Vertrag_Kulturkirche_2026.pdf' }), H('2026-11-24T08:31:00Z', 'm4', 'blockerDecision', { date: '2026-12-20', keep: false })] }),
    ev('e3', 'g1', 'v3', 'Stadtfest – Bühne am Rhein', 'draft', 'm3', [['d31', '2027-05-22', '17:00', '18:15'], ['d32', '2027-05-23', '15:00', '16:15']],
      { deadline: '2026-12-10', confirmBy: '2027-01-15', details: ['sd4', 'sd5'], notes: 'Open Air, 75 Minuten. Gage wird noch verhandelt.', history: [H('2026-11-18T12:20:00Z', 'm3', 'created')] }),
    ev('e4', 'g1', 'v4', 'Abend in der Kellerbühne', 'confirmed', 'm5', [['d41', '2027-01-23', '20:30', '22:30'], ['d42', '2027-01-30', '20:30', '22:30']],
      { confirmedDateId: 'd41', deadline: '2026-11-25', guests: ['m8'], details: ['sd6', 'sd7'], notes: 'Zwei Sets à 45 Minuten. Übernachtung im Hotel Am Markt ist gebucht (3 Zimmer).',
        files: [{ name: 'Kellerbuehne_Vertrag.pdf', size: 612000 }],
        history: [H('2026-11-02T09:10:00Z', 'm5', 'created'), H('2026-11-26T19:03:00Z', 'm5', 'confirmed', { date: '2027-01-23' }), H('2026-11-26T19:05:00Z', 'm5', 'guestInvited', { name: 'Kai Brenner' })] }),
    ev('e5', 'g1', 'v5', 'Hochzeit Familie Berger', 'draft', 'm5', [['d51', '2027-06-12', '19:00', '23:59'], ['d52', '2027-06-13', '16:00', '20:00']],
      { deadline: '2026-12-15', confirmBy: '2027-01-10', notes: 'Tanzsets ab 21 Uhr, vorher Sektempfang akustisch.', history: [H('2026-11-27T20:15:00Z', 'm5', 'created')] }),
    ev('e6', 'g1', 'v2', 'Herbstkonzert in der Kulturkirche', 'confirmed', 'm2', [['d61', '2026-11-14', '20:00', '21:30']],
      { confirmedDateId: 'd61', history: [H('2026-10-01T10:00:00Z', 'm2', 'created'), H('2026-10-09T10:00:00Z', 'm2', 'confirmed', { date: '2026-11-14' })] }),
    ev('e7', 'g1', 'v6', 'Firmenfeier Nordlicht', 'cancelled', 'm6', [['d71', '2026-12-05', '19:00', '22:00']],
      { prevStatus: 'draft', deadline: '2026-11-20', notes: 'Kunde hat das Budget gestrichen.', history: [H('2026-11-03T10:00:00Z', 'm6', 'created'), H('2026-11-19T10:00:00Z', 'm6', 'cancelled')] }),
    ev('e8', 'g1', 'v7', 'Theaternacht im Schauspielhaus', 'confirmed', 'm4', [['d81', '2027-02-06', '20:00', '21:00'], ['d82', '2027-02-13', '20:00', '21:00'], ['d83', '2027-02-20', '20:00', '21:00']],
      { confirmedDateId: 'd82', deadline: '2026-11-15', guests: ['m8'], notes: 'Live-Musik zur Lesung, 3 Blöcke. Probe am Nachmittag.', files: [{ name: 'Buehnenplan.jpg', size: 1840000 }],
        history: [H('2026-10-20T10:00:00Z', 'm1', 'created'), H('2026-11-01T10:00:00Z', 'm1', 'changed', { field: 'pointPerson', from: 'Lena Hoffmann', to: 'Jonas Klein' }),
          H('2026-11-17T21:48:00Z', 'm5', 'answered', { date: '2027-02-13', value: 'yes', late: true }), H('2026-11-20T10:00:00Z', 'm4', 'confirmed', { date: '2027-02-13' })] }),
    ev('e9', 'g1', 'v4', 'Frühjahrsabend in der Kellerbühne', 'draft', 'm5', [['d91', '2027-04-17', '20:30', '22:30'], ['d92', '2027-04-24', '20:30', '22:30']],
      { deadline: '2026-12-20', confirmBy: '2027-01-31', details: ['sd6'], notes: 'Gleiches Programm wie im Januar, Nora fragt nach einem Zusatztermin.', history: [H('2026-11-26T19:10:00Z', 'm5', 'created')] }),
    ev('e10', 'g1', 'v1', 'Clubnacht im Oktober', 'confirmed', 'm2', [['d101', '2026-10-17', '22:00', '23:30']],
      { confirmedDateId: 'd101', history: [H('2026-09-01T10:00:00Z', 'm2', 'created'), H('2026-09-10T10:00:00Z', 'm2', 'confirmed', { date: '2026-10-17' })] }),
    ev('e13', 'g1', 'v1', 'Adventsabend im Gebäude 9', 'confirmed', 'm2', [['d131', '2026-12-03', '20:00', '22:00']],
      { confirmedDateId: 'd131', details: ['sd8'], notes: 'Kurzes Set, 45 Minuten.', history: [H('2026-11-05T10:00:00Z', 'm2', 'created'), H('2026-11-12T10:00:00Z', 'm2', 'confirmed', { date: '2026-12-03' })] }),
    ev('e11', 'g2', 'v8', 'Lesung mit Musik', 'draft', 'm5', [['d111', '2026-12-20', '18:00', '19:30'], ['d112', '2026-12-27', '18:00', '19:30']],
      { deadline: '2026-12-08', confirmBy: '2026-12-10', details: ['sd10'], notes: 'Zwei Sets zwischen den Lesungen, unplugged.', history: [H('2026-11-27T21:00:00Z', 'm5', 'created')] }),
    ev('e12', 'g2', 'v2', 'Duo im Kirchenschiff', 'confirmed', 'm5', [['d121', '2027-02-27', '19:00', '20:30']],
      { confirmedDateId: 'd121', history: [H('2026-11-10T10:00:00Z', 'm5', 'created'), H('2026-11-15T10:00:00Z', 'm5', 'confirmed', { date: '2027-02-27' })] }),
  ];
  const answers: Record<string, Answer> = {};
  const yes = (e: Id, d: Id, ...ms: Id[]) => ms.forEach(m => answers[`${e}:${d}:${m}`] = 'yes');
  const no = (e: Id, d: Id, ...ms: Id[]) => ms.forEach(m => answers[`${e}:${d}:${m}`] = 'no');
  yes('e1', 'd11', 'm2', 'm4', 'm5'); yes('e1', 'd12', 'm2', 'm3', 'm5', 'm6'); no('e1', 'd12', 'm4'); yes('e1', 'd13', 'm3', 'm6');
  yes('e2', 'd21', 'm1', 'm2', 'm3', 'm5'); no('e2', 'd21', 'm4'); yes('e2', 'd22', 'm2'); no('e2', 'd22', 'm1');
  yes('e3', 'd31', 'm2', 'm3', 'm5'); yes('e3', 'd32', 'm3'); no('e3', 'd32', 'm6');
  yes('e4', 'd41', 'm2', 'm3', 'm4', 'm5', 'm8'); yes('e4', 'd42', 'm2'); no('e4', 'd42', 'm5');
  yes('e5', 'd51', 'm5', 'm2'); yes('e5', 'd52', 'm5');
  yes('e6', 'd61', 'm1', 'm2', 'm3', 'm4', 'm5', 'm6');
  yes('e8', 'd82', 'm1', 'm2', 'm3', 'm4', 'm5'); yes('e8', 'd81', 'm1'); no('e8', 'd81', 'm3');
  yes('e9', 'd91', 'm1', 'm5'); yes('e9', 'd92', 'm1', 'm5');
  yes('e10', 'd101', 'm1', 'm2', 'm3', 'm4', 'm5', 'm6');
  yes('e13', 'd131', 'm1', 'm2', 'm3', 'm4', 'm5');
  yes('e11', 'd112', 'm5'); yes('e12', 'd121', 'm1', 'm5');
  return {
    members: [
      { id: 'm1', name: 'Lena Hoffmann', email: 'lena@example.de', superAdmin: true, hue: 262 },
      { id: 'm2', name: 'Max Becker', email: 'max@example.de', hue: 205 },
      { id: 'm3', name: 'Sophie Wagner', email: 'sophie@example.de', hue: 340 },
      { id: 'm4', name: 'Jonas Klein', email: 'jonas@example.de', hue: 150 },
      { id: 'm5', name: 'Mia Schulz', email: 'mia@example.de', hue: 30 },
      { id: 'm6', name: 'Tom Richter', email: 'tom@example.de', hue: 185 },
      { id: 'm7', name: 'Paul Neumann', email: 'paul@example.de', hue: 95, removed: true },
      { id: 'm8', name: 'Kai Brenner', email: 'kai@example.de', guest: true, hue: 15 },
    ],
    groups: [
      { id: 'g1', name: 'Band', members: ['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7'], admins: ['m2'], guests: ['m8'] },
      { id: 'g2', name: 'Duo', members: ['m1', 'm5'], admins: ['m5'], guests: [] },
    ],
    blockers: [
      { id: 'b1', memberId: 'm4', from: '2026-12-18', to: '2026-12-21', reason: 'Familienbesuch in Leipzig' },
      { id: 'b2', memberId: 'm3', from: '2026-12-12', to: '2026-12-12', reason: 'Nicht verfügbar' },
      { id: 'b3', memberId: 'm6', from: '2027-01-20', to: '2027-01-25', reason: 'Tour mit Kopfkino' },
      { id: 'b4', memberId: 'm1', from: '2027-06-10', to: '2027-06-14', reason: 'Urlaub' },
      { id: 'b5', memberId: 'm7', from: '2026-12-01', to: '2026-12-31', reason: 'Elternzeit' },
    ],
    /* Show-Details: what was sold for a Termin. */
    details: [
      { id: 'sd1', groupId: 'g1', name: 'Mit Support-Act' }, { id: 'sd2', groupId: 'g1', name: '60 Minuten' },
      { id: 'sd3', groupId: 'g1', name: 'Akustisch' }, { id: 'sd4', groupId: 'g1', name: 'Open Air' },
      { id: 'sd5', groupId: 'g1', name: '75 Minuten' }, { id: 'sd6', groupId: 'g1', name: 'Zwei Sets' },
      { id: 'sd7', groupId: 'g1', name: 'Übernachtung' }, { id: 'sd8', groupId: 'g1', name: '45 Minuten' },
      { id: 'sd9', groupId: 'g1', name: 'Mit Bläsern', archived: true },
      { id: 'sd10', groupId: 'g2', name: 'Unplugged' },
    ],
    venues, events, answers,
    unread: {
      'e5:m1': [{ kind: 'autoBlocked', cause: 'blocker' }],
      'e1:m1': [{ kind: 'created' }],
      'e11:m1': [{ kind: 'created' }],
      'e4:m8': [{ kind: 'guestInvited' }],
    },
  };
}

/* Demo data uses a nested shape for readability; the store keeps Verlauf and Gäste as their own records. */
function toStoreSeed(st: DemoState): StoreSeed {
  const history: StoreSeed['history'] = [], eventGuests: StoreSeed['eventGuests'] = [];
  const events: TerminRecord[] = st.events.map(({ history: h, guests, ...e }) => {
    h.forEach(x => history.push({ eventId: e.id, ...x }));
    guests.forEach(m => eventGuests.push({ eventId: e.id, memberId: m }));
    return e;
  });
  return { ...st, events, history, eventGuests };
}

export const demoSeed = (): StoreSeed => toStoreSeed(demoState());
