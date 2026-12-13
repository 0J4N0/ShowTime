import { describe, expect, it } from 'vitest';
import { boot, ok } from './helpers';
import { createDomain, createMemoryStore, fakePlaces, fixedClock } from '../src/domain';

const NO_ACCESS = 'Keine Berechtigung';

describe('demo data', () => {
  it('only uses reserved, unassigned phone numbers (Drama Numbers, Berlin 030 23125 xxx)', () => {
    const phones = boot().store.venues().flatMap(v => v.contacts.map(c => c.phone));
    expect(phones.length).toBeGreaterThan(0);
    for (const p of phones) expect(p).toMatch(/^\+49 30 23125 \d{3}$/);
  });
});

describe('storage seam', () => {
  it('reads are copies: editing one changes nothing', () => {
    const { E } = boot();
    const x = E('e1'); x.title = 'kaputt'; x.dates.length = 0;
    expect(E('e1').title).toBe('Clubnacht im Gebäude 9');
    expect(E('e1').dates).toHaveLength(3);
  });
  it('Verlauf and Gäste are their own records', () => {
    const { E, store } = boot();
    expect('history' in E('e4')).toBe(false);
    expect(E('e4').guests).toEqual(['m8']);
    expect(store.history('e4')).toHaveLength(3);
  });
});

describe('availability (day ledger)', () => {
  const lenaOnLesung = (d: ReturnType<typeof boot>) => d.availability.state(d.E('e11'), d.opt('e11'), 'm1');
  it('a confirmed show that day blocks; cancel, restore and move follow it', () => {
    const d = boot();
    expect(lenaOnLesung(d)).toBe('blocked');
    d.termine.cancel('e2'); expect(lenaOnLesung(d)).toBe('pending');
    d.termine.restore('e2'); expect(lenaOnLesung(d)).toBe('blocked');
    d.termine.move('e2', 'd22'); expect(lenaOnLesung(d)).toBe('pending');
  });
  it('deleting a blocker unblocks without cleanup', () => {
    const d = boot();
    expect(d.availability.state(d.E('e5'), d.opt('e5'), 'm1')).toBe('blocked');
    d.termine.removeBlocker('b4');
    expect(d.availability.state(d.E('e5'), d.opt('e5'), 'm1')).toBe('pending');
  });
  it('an explicit answer wins over a conflict', () => {
    const d = boot();
    expect(d.availability.state(d.E('e2'), d.opt('e2'), 'm4')).toBe('no');
  });
  it('day ledger lists blocker, Ja and open Options', () => {
    const L = boot().availability.day('m4', '2026-12-19');
    expect(!!L.blocker).toBe(true);
    expect(L.yes).toEqual([]);
    expect(L.open.map(x => x.e.id)).toEqual(['e1']);
  });
  it('counts and needsAnswer', () => {
    const d = boot();
    const c = d.availability.counts(d.E('e1'), d.opt('e1'));
    expect([c.yes, c.no, c.blocked, c.pending]).toEqual([3, 0, 1, 2]);
    expect(d.availability.needsAnswer(d.E('e1'), 'm1')).toBe(true);
    expect(d.availability.needsAnswer(d.E('e1'), 'm8')).toBe(false);
  });
});

describe('termine', () => {
  it('Ja on a day with another Ja asks first; force saves it', () => {
    const d = boot();
    const r = d.termine.answer('e11', 'd111', 'yes');
    expect('clashes' in r && r.clashes[0]).toMatchObject({ kind: 'show', confirmed: true });
    expect(d.store.answer('e11', 'd111', 'm1')).toBeNull();
    d.termine.answer('e11', 'd111', 'yes', { force: true });
    expect(d.store.answer('e11', 'd111', 'm1')).toBe('yes');
  });
  it('Ja with own blocker asks first', () => {
    const d = boot(); d.as('m3');
    const r = d.termine.answer('e1', 'd11', 'yes');
    expect('clashes' in r && r.clashes[0].kind).toBe('blocker');
  });
  it('save: invalid draft returns errors and writes nothing', () => {
    const d = boot(); const n = d.store.events().length;
    const r = d.termine.save({ groupId: 'g1', title: ' ', options: [], venue: { new: { name: '' } } });
    expect('errors' in r && Object.keys(r.errors).sort()).toEqual(['dates', 'title', 'venue']);
    expect(d.store.events()).toHaveLength(n);
    expect(d.store.venues()).toHaveLength(8);
  });
  it('save: create with a new venue in one command', () => {
    const d = boot();
    const r = ok(d.termine.save({ groupId: 'g2', title: 'Matinee', pointPerson: 'm5', options: [{ date: '2027-03-07', start: '11:00' }], venue: { new: { name: 'Zeche', address: 'Prinz-Regent-Str. 50, 44795 Bochum' } } }));
    const v = d.store.venue(d.E(r.id).venueId)!;
    expect([r.created, v.name, v.groupIds]).toEqual([true, 'Zeche', ['g2']]);
  });
  it('two drafts on the same day also warn', () => {
    const d = boot();
    const { id } = ok(d.termine.save({ groupId: 'g1', title: 'X', pointPerson: 'm1', options: [{ date: '2027-05-22', start: '20:00' }] }));
    expect(d.termine.answer('e3', 'd31', 'yes')).toEqual({ ok: true });
    const r = d.termine.answer(id, d.opt(id).id, 'yes');
    expect('clashes' in r && r.clashes[0]).toMatchObject({ kind: 'show', confirmed: false });
  });
  it('confirm records Verlauf and unread reasons', () => {
    const d = boot();
    d.termine.confirm('e1', 'd12');
    const last = d.store.history('e1').at(-1)!;
    expect(last.kind).toBe('confirmed');
    expect(d.history.describe(last)).toBe('hat So., 13. Dez. bestätigt');
    expect(d.history.reasons(d.store.unread('e1', 'm2'))).toBe('Bestätigt: So., 13. Dez.');
  });
  it('moving an option date clears its answers and tells the group', () => {
    const d = boot(); const e = d.E('e3');
    ok(d.termine.save({ ...e, options: [{ id: 'd31', date: '2027-05-29', start: '17:00', end: '18:15' }, { id: 'd32', date: '2027-05-23', start: '15:00', end: '16:15' }], venue: { id: 'v3' } }));
    expect(d.store.answer('e3', 'd31', 'm2')).toBeNull();
    expect(d.history.reasons(d.store.unread('e3', 'm2'))).toBe('Datum geändert: 22. Mai → 29. Mai');
  });
  it('adding an option to a confirmed Termin makes it a draft', () => {
    const d = boot(); const e = d.E('e4');
    ok(d.termine.save({ ...e, options: [...e.dates, { date: '2027-02-06', start: '20:30' }], venue: { id: 'v4' } }));
    expect(d.E('e4').status).toBe('draft');
  });
  it('blocker: validation, decisions required, then saved', () => {
    const d = boot();
    expect(d.termine.addBlocker({ from: '' })).toEqual({ errors: { from: 'Startdatum fehlt.' } });
    expect(d.termine.addBlocker({ from: '2027-02-13' })).toEqual({ errors: { decisions: 'Entscheide jeden Konflikt.' } });
    expect(d.termine.addBlocker({ from: '2027-02-13', reason: 'Arzt' }, { 'e8:d82': 'keep' })).toEqual({ declined: 0 });
    expect(d.store.history('e8').at(-1)!.kind).toBe('blockerDecision');
  });
  it('invite: validates, creates a guest, marks it unread', () => {
    const d = boot();
    const bad = d.termine.invite('e1', { name: '', email: 'x' });
    expect('errors' in bad && Object.keys(bad.errors).sort()).toEqual(['email', 'name']);
    const { member } = ok(d.termine.invite('e1', { name: 'Eva Gast', email: 'eva@example.de' }));
    expect(d.store.member(member.id)!.guest).toBe(true);
    expect(d.E('e1').guests).toEqual([member.id]);
    expect(d.history.reasons(d.store.unread('e1', member.id))).toBe('Einladung');
  });
  it('uninvite, toDraft, addFiles', async () => {
    const d = boot();
    d.termine.uninvite('e4', 'm8'); expect(d.E('e4').guests).toEqual([]);
    d.termine.confirm('e9', 'd91'); d.termine.toDraft('e9'); expect(d.E('e9').status).toBe('draft');
    await d.termine.addFiles('e9', [{ name: 'a.pdf', size: 10, type: 'application/pdf' }]); expect(d.E('e9').files).toHaveLength(1);
    expect(d.E('e9').files[0].path).toMatch(/^e9\//);
    expect(await d.termine.addFiles('e9', [{ name: 'big.pdf', size: 21 * 1024 * 1024 }])).toEqual({ errors: { files: 'big.pdf ist größer als 20 MB.' } });
    expect(await d.termine.addFiles('e9', [{ name: 'song.mp3', size: 10, type: 'audio/mpeg' }])).toEqual({ errors: { files: 'song.mp3: nur PDFs oder Bilder.' } });
    expect(d.E('e9').files).toHaveLength(1);
  });
});

describe('org', () => {
  it('saveVenue validates and creates for a group', () => {
    const d = boot();
    expect(d.org.saveVenue({ name: '', groupId: 'g1' })).toEqual({ errors: { name: 'Name fehlt.' } });
    const { venue } = ok(d.org.saveVenue({ name: 'Zeche', address: 'x', contacts: [{ name: '', role: '', phone: '' }], groupId: 'g1' }));
    expect([venue.contacts, venue.groupIds]).toEqual([[], ['g1']]);
  });
  it('shareVenue needs membership of the target group', () => {
    const d = boot();
    d.org.shareVenue('v4', 'g2'); expect(d.store.venue('v4')!.groupIds).toEqual(['g1', 'g2']);
    d.as('m2'); expect(() => d.org.shareVenue('v1', 'g2')).toThrow(NO_ACCESS);
  });
  it('addToGroup: validation, existing person, new person', () => {
    const d = boot();
    expect(d.org.addToGroup('g2', { email: 'nope' })).toEqual({ errors: { email: 'E-Mail fehlt.' } });
    expect(ok(d.org.addToGroup('g2', { email: 'tom@example.de' })).member.id).toBe('m6');
    expect(d.org.addToGroup('g2', { email: 'tom@example.de' })).toEqual({ errors: { email: 'Tom ist schon in Duo.' } });
    expect(ok(d.org.addToGroup('g2', { name: 'Kim', email: 'kim@example.de' })).member.invited).toBe(true);
  });
  it('removeFromGroup also drops the admin role; forgetGuest; setRemoved', () => {
    const d = boot();
    d.org.addToGroup('g2', { email: 'tom@example.de' }); d.org.toggleAdmin('g2', 'm6'); d.org.removeFromGroup('g2', 'm6');
    expect(d.store.group('g2')!.admins).not.toContain('m6');
    d.org.forgetGuest('g1', 'm8'); expect(d.store.group('g1')!.guests).toEqual([]);
    d.org.setRemoved('m6', true); expect(d.store.member('m6')!.removed).toBe(true);
  });
  it('createGroup validates', () => {
    const d = boot();
    expect(d.org.createGroup(' ')).toEqual({ errors: { name: 'Name fehlt.' } });
    const g = ok(d.org.createGroup('Trio')).group;
    expect(g.name).toBe('Trio');
    expect(g.members).toEqual(['m1']); // the creator is in it
  });
  it('a Super-Admin sees Admin even before any group exists', () => {
    const d = createDomain({ store: createMemoryStore({ members: [{ id: 'j', name: 'Jan', email: 'j@example.de', hue: 0, superAdmin: true }], groups: [], venues: [], blockers: [], events: [], history: [], eventGuests: [], answers: {}, unread: {} }),
      clock: fixedClock('2026-11-28'), actor: () => 'j', places: fakePlaces });
    expect(d.access.can('j', 'admin.view')).toBe(true);
    expect(d.access.can('j', 'group.create')).toBe(true);
  });
});

describe('show details', () => {
  it('saveDetail: validates, reuses a same name (and brings it back), refuses a rename to a taken name', () => {
    const d = boot();
    expect(d.org.saveDetail({ groupId: 'g1', name: '  ' })).toEqual({ errors: { name: 'Name fehlt.' } });
    const fire = ok(d.org.saveDetail({ groupId: 'g1', name: ' Feuershow ' })).detail;
    expect(fire).toMatchObject({ groupId: 'g1', name: 'Feuershow' });
    expect(ok(d.org.saveDetail({ groupId: 'g1', name: 'feuershow' })).detail.id).toBe(fire.id);
    expect(ok(d.org.saveDetail({ groupId: 'g1', name: 'mit bläsern' })).detail).toEqual({ id: 'sd9', groupId: 'g1', name: 'Mit Bläsern' });
    expect(d.org.saveDetail({ id: fire.id, name: 'Akustisch' })).toEqual({ errors: { name: '„Akustisch“ gibt es schon.' } });
    d.org.setDetailArchived('sd8', true);
    expect(d.org.saveDetail({ id: fire.id, name: '45 minuten' })).toEqual({ errors: { name: '„45 Minuten“ gibt es schon (archiviert).' } });
    expect(ok(d.org.saveDetail({ id: fire.id, name: 'Feuer' })).detail.name).toBe('Feuer');
    expect(ok(d.org.saveDetail({ groupId: 'g2', name: 'Feuer' })).detail.id).not.toBe(fire.id); // each Gruppe has its own
  });
  it('detailsFor lists a Gruppe by name; archived only when asked', () => {
    const d = boot();
    expect(d.access.detailsFor('g1').map(x => x.name)).toEqual(['45 Minuten', '60 Minuten', '75 Minuten', 'Akustisch', 'Mit Support-Act', 'Open Air', 'Übernachtung', 'Zwei Sets']);
    expect(d.access.detailsFor('g1', { includeArchived: true }).map(x => x.id)).toContain('sd9');
    expect(d.access.detailsFor('g2').map(x => x.name)).toEqual(['Unplugged']);
  });
  it('only members of the Gruppe manage its tags', () => {
    const d = boot();
    d.as('m2'); expect(() => d.org.saveDetail({ groupId: 'g2', name: 'X' })).toThrow('Keine Berechtigung');
    expect(() => d.org.setDetailArchived('sd10', true)).toThrow('Keine Berechtigung');
    expect(() => d.org.saveDetail({ id: 'sd10', name: 'X' })).toThrow('Keine Berechtigung');
    d.as('m8'); expect(() => d.org.saveDetail({ groupId: 'g1', name: 'X' })).toThrow('Keine Berechtigung');
    expect(d.access.can('m8', 'detail.manage')).toBe(false);
  });
  it('save: tags must be from the Gruppe and not archived; left out means unchanged', () => {
    const d = boot(); const e = d.E('e3');
    expect(d.termine.save({ ...e, options: e.dates, venue: { id: 'v3' }, details: ['sd10'] })).toEqual({ errors: { details: '„Unplugged“ gehört zu einer anderen Gruppe.' } });
    expect(d.termine.save({ ...e, options: e.dates, venue: { id: 'v3' }, details: ['sd9'] })).toEqual({ errors: { details: '„Mit Bläsern“ ist archiviert.' } });
    expect(d.termine.save({ ...e, options: e.dates, venue: { id: 'v3' }, details: ['nope'] })).toEqual({ errors: { details: 'Show-Detail nicht gefunden.' } });
    expect(d.termine.save({ ...e, options: e.dates, groupId: 'g2', pointPerson: 'm5', venue: { id: 'v3' }, details: undefined })).toEqual({ errors: { details: '„Open Air“ gehört zu einer anderen Gruppe.' } });
    ok(d.termine.save({ ...e, options: e.dates, venue: { id: 'v3' }, details: undefined }));
    expect(d.E('e3').details).toEqual(['sd4', 'sd5']);
    const { id } = ok(d.termine.save({ groupId: 'g1', title: 'Neu', options: [{ date: '2027-03-01' }], details: ['sd3', 'sd3', 'sd8'] }));
    expect(d.E(id).details).toEqual(['sd3', 'sd8']);
  });
  it('an archived tag stays on its Termin and in the list of names', () => {
    const d = boot();
    d.org.setDetailArchived('sd4', true);
    const e = d.E('e3');
    ok(d.termine.save({ ...e, options: e.dates, title: 'Stadtfest', venue: { id: 'v3' } }));
    expect(d.E('e3').details).toEqual(['sd4', 'sd5']);
    expect(d.store.detail('sd4')!.name).toBe('Open Air');
  });
  it('changing tags is one Verlauf entry and tells the group', () => {
    const d = boot(); const e = d.E('e3');
    ok(d.termine.save({ ...e, options: e.dates, venue: { id: 'v3' }, details: ['sd5', 'sd3'] }));
    const last = d.store.history('e3').at(-1)!;
    expect(d.history.describe(last)).toBe('hat Show-Details geändert: +Akustisch, −Open Air');
    expect(d.history.reasons(d.store.unread('e3', 'm2'))).toBe('Show geändert: +Akustisch, −Open Air');
    ok(d.termine.save({ ...d.E('e3'), options: e.dates, venue: { id: 'v3' }, details: ['sd3', 'sd5'] })); // only the order changed
    expect(d.store.history('e3').at(-1)).toEqual(last);
  });
});

describe('access', () => {
  it('guest sees only invited events; cannot see files or edit; can answer', () => {
    const d = boot();
    expect(d.access.visibleEvents('m8').map(e => e.id).sort()).toEqual(['e4', 'e8']);
    expect(d.access.can('m8', 'event.files', d.E('e4'))).toBe(false);
    expect(d.access.can('m8', 'event.edit', d.E('e4'))).toBe(false);
    expect(d.access.can('m8', 'event.answer', d.E('e4'))).toBe(true);
  });
  it('commands refuse what access forbids', async () => {
    const d = boot(); d.as('m8');
    await expect(d.termine.addFiles('e4', [{ name: 'x.pdf', size: 1 }])).rejects.toThrow(NO_ACCESS);
    expect(() => d.termine.history('e4')).toThrow(NO_ACCESS);
  });
  it('group admin cannot change roles, super admin can', () => {
    const d = boot();
    d.as('m2'); expect(() => d.org.toggleAdmin('g1', 'm3')).toThrow(NO_ACCESS);
    d.as('m1'); expect(d.org.toggleAdmin('g1', 'm3')).toBe(true);
  });
  it('blockers are only visible to people sharing a group; Max cannot manage the Duo', () => {
    const d = boot();
    expect(d.access.can('m8', 'blockers.see', 'm4')).toBe(false);
    expect(d.access.can('m2', 'blockers.see', 'm4')).toBe(true);
    expect(d.access.can('m2', 'group.manage', d.store.group('g2'))).toBe(false);
  });
});

describe('clock', () => {
  it('deadlines follow the injected clock; past answers are refused', () => {
    const d = boot('2026-12-10');
    expect(d.present.isLate(d.E('e1'))).toBe(true);
    expect(d.present.deadlines(d.E('e1'), 'm1')!.warn).toBe(true);
    expect(() => d.termine.answer('e13', 'd131', 'no')).toThrow(NO_ACCESS);
  });
});

describe('present', () => {
  it('labels, notes, summary, forecast window', () => {
    const d = boot();
    expect(d.present.label(d.E('e7'))).toEqual(['cancelled', 'Abgesagt']);
    expect(d.present.optionNote(d.E('e11'), d.opt('e11'), 'm1')!.text).toBe('Automatisch abgesagt: du spielst „Weihnachtskonzert in der Kulturkirche“');
    expect(d.present.summary(d.availability.counts(d.E('e1'), d.opt('e1', 1)))).toBe('4 Ja, 1 Nein, 1 offen');
    expect(d.present.forecastSlot(d.E('e13'), d.opt('e13'))).not.toBeNull();
    expect(d.present.forecastSlot(d.E('e2'), d.opt('e2'))).toBeNull();
  });
});

describe('session', () => {
  it('login checks the allowlist and the code', () => {
    const d = boot();
    expect(d.session.requestCode('x@y.de')).toEqual({ errors: { email: 'Diese E-Mail ist nicht freigeschaltet.' } });
    expect(d.session.verify('lena@example.de', '12')).toEqual({ errors: { code: 'Der Code hat 6 Ziffern.' } });
    expect(d.session.verify('lena@example.de', '123456')).toEqual({ memberId: 'm1' });
  });
});

describe('venue positions', () => {
  const place = { lat: 51.18, lon: 10.05, address: 'Klosterstraße 1, 37269 Eschwege', street: 'Klosterstraße 1', postcode: '37269', city: 'Eschwege' };
  it('a picked position is saved with the venue', () => {
    const d = boot();
    const { venue } = ok(d.org.saveVenue({ name: 'Kloster', address: place.address, place, groupId: 'g1' }));
    expect(venue.place).toMatchObject({ lat: 51.18, lon: 10.05, city: 'Eschwege' });
  });
  it('editing the address by hand drops the old position', () => {
    const d = boot();
    const { venue } = ok(d.org.saveVenue({ name: 'Kloster', address: place.address, place, groupId: 'g1' }));
    const edited = ok(d.org.saveVenue({ ...venue, address: 'Marktplatz 3, 37269 Eschwege' })).venue;
    expect(edited.place).toBeUndefined();
  });
  it('a two-line address is stored on one line', () => {
    const { venue } = ok(boot().org.saveVenue({ name: 'X', address: 'Klosterstraße 1\n37269 Eschwege', groupId: 'g1' }));
    expect(venue.address).toBe('Klosterstraße 1, 37269 Eschwege');
  });
  it('a new venue created with a Termin keeps its position', () => {
    const d = boot();
    const { id } = ok(d.termine.save({ groupId: 'g1', title: 'Kloster', options: [{ date: '2027-03-01' }], venue: { new: { name: 'Kloster', address: place.address, place } } }));
    expect(d.store.venue(d.E(id).venueId)!.place?.lat).toBe(51.18);
  });
  it('weather uses the saved position instead of looking the address up again', async () => {
    let geocodes = 0, asked: unknown = null;
    const { createPlaces } = await import('../src/domain/places');
    const places = createPlaces({ search: async () => [], geocode: async () => { geocodes++; return { lat: 0, lon: 0 }; }, hour: async at => { asked = at; return { code: 0, temp: 1, rain: 0 }; } }, () => {});
    const v = { id: 'v9', name: 'Kloster', address: place.address, contacts: [], notes: '', groupIds: ['g1'], place };
    await places.prefetch([[v, { id: 'o', date: '2026-12-01', start: '20:00', end: '' }]]);
    expect(geocodes).toBe(0);
    expect(asked).toEqual({ lat: 51.18, lon: 10.05 });
  });
});

describe('places', () => {
  it('forecasts load via prefetch and are then read from cache', async () => {
    const d = boot(); const slot = d.present.forecastSlot(d.E('e13'), d.opt('e13'))!;
    expect(d.places.forecast(...slot)).toBeNull();
    await d.places.prefetch([slot]);
    expect(d.places.forecast(...slot)).toMatchObject({ text: 'Bewölkt', temp: 5, rain: 20 });
  });
});
