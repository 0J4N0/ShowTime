/* Drives the domain modules through their interfaces. Run: npm install && npm test
   The page is booted in jsdom with the fake Places adapter and a pinned clock. */
const { JSDOM } = require('jsdom');
const fs = require('fs');
const path = require('path');
const html = fs.readFileSync(path.join(__dirname, '..', 'showtime-mockup.html'), 'utf8').replace(/^render\(\);$/m, 'S.loggedIn=true; render();');

function boot(today = '2026-11-28') {
  const dom = new JSDOM(html, { runScripts: 'dangerously', url: 'https://x.test/#/list', pretendToBeVisual: true,
    beforeParse(w) { w.scrollTo = () => {}; w.SHOWTIME_PLACES = 'fake'; w.SHOWTIME_TODAY = today; } });
  const w = dom.window, errs = [];
  w.addEventListener('error', e => errs.push(e.message));
  return { w, ev: s => w.eval(s), errs, as: id => w.eval(`S.me='${id}'`) };
}
let pass = 0, fail = 0;
const t = (name, fn) => { try { fn(); pass++; console.log('  ✓', name); } catch (e) { fail++; console.log('  ✗', name, '→', e.message); } };
const eq = (a, b, m = '') => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m} expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`); };
const throwsNoAccess = fn => { let msg = ''; try { fn(); } catch (e) { msg = e.message; } eq(msg, 'Keine Berechtigung'); };
const J = (ev, expr) => JSON.parse(ev(`JSON.stringify(${expr})`));

console.log('Storage seam');
{ const { ev } = boot();
  t('reads are copies: editing one changes nothing', () => { ev("const x = E('e1'); x.title = 'kaputt'; x.dates.length = 0;"); eq(ev("E('e1').title"), 'Clubnacht im Gebäude 9'); eq(ev("E('e1').dates.length"), 3); });
  t('Verlauf and Gäste are their own records', () => { eq(ev("'history' in E('e4')"), false); eq(J(ev, "E('e4').guests"), ['m8']); eq(ev("store.history('e4').length"), 3); });
}
console.log('Availability (day ledger)');
{ const { ev } = boot(); const st = () => ev("availability.state(E('e11'), E('e11').dates[0], 'm1')");
  t('a confirmed show that day blocks', () => eq(st(), 'blocked'));
  t('cancelling the show unblocks', () => { ev("termine.cancel('e2')"); eq(st(), 'pending'); });
  t('restoring blocks again', () => { ev("termine.restore('e2')"); eq(st(), 'blocked'); });
  t('moving the show unblocks', () => { ev("termine.move('e2','d22')"); eq(st(), 'pending'); });
  t('deleting a blocker unblocks', () => { eq(ev("availability.state(E('e5'),E('e5').dates[0],'m1')"), 'blocked'); ev("termine.removeBlocker('b4')"); eq(ev("availability.state(E('e5'),E('e5').dates[0],'m1')"), 'pending'); });
  t('explicit answer wins over a conflict', () => eq(ev("availability.state(E('e2'),E('e2').dates[0],'m4')"), 'no'));
  t('day ledger lists blocker, Ja and open Options', () => { const L = J(ev, "(({blocker,yes,open}) => ({b: !!blocker, yes: yes.map(x=>x.e.id), open: open.map(x=>x.e.id)}))(availability.day('m4','2026-12-19'))"); eq(L, { b: true, yes: [], open: ['e1'] }); });
  t('counts and needsAnswer', () => { const c = J(ev, "(c => [c.yes,c.no,c.blocked,c.pending])(availability.counts(E('e1'),E('e1').dates[0]))"); eq(c, [3, 0, 1, 2]); eq(ev("availability.needsAnswer(E('e1'),'m1')"), true); eq(ev("availability.needsAnswer(E('e1'),'m8')"), false); });
}
console.log('Termine');
{ const { ev, as } = boot();
  t('Ja on a day with another Ja asks first', () => { const o = J(ev, "termine.answer('e11','d111','yes')"); eq(o.clashes[0].kind, 'show'); eq(o.clashes[0].confirmed, true); eq(ev("store.answer('e11','d111','m1')"), null); });
  t('force saves it', () => { ev("termine.answer('e11','d111','yes',{force:true})"); eq(ev("store.answer('e11','d111','m1')"), 'yes'); });
  t('Ja with own blocker asks first', () => { as('m3'); eq(J(ev, "termine.answer('e1','d11','yes')").clashes[0].kind, 'blocker'); as('m1'); });
  t('save: invalid draft returns errors and writes nothing', () => { const n = ev('store.events().length'); const r = J(ev, "termine.save({groupId:'g1',title:' ',options:[],venue:{new:{name:''}}})"); eq(Object.keys(r.errors).sort(), ['dates', 'title', 'venue']); eq(ev('store.events().length'), n); eq(ev('store.venues().length'), 8); });
  t('save: create with a new venue in one command', () => { const r = J(ev, "termine.save({groupId:'g2',title:'Matinee',pointPerson:'m5',options:[{date:'2027-03-07',start:'11:00',end:''}],venue:{new:{name:'Zeche',address:'Prinz-Regent-Str. 50, 44795 Bochum',contacts:[]}}})"); eq(r.created, true); eq(ev(`V(E('${r.id}').venueId).name`), 'Zeche'); eq(J(ev, `V(E('${r.id}').venueId).groupIds`), ['g2']); });
  t('two drafts on the same day also warn', () => { const id = J(ev, "termine.save({groupId:'g1',title:'X',pointPerson:'m1',options:[{date:'2027-05-22',start:'20:00'}]})").id; eq(J(ev, "termine.answer('e3','d31','yes')").ok, true); const o = J(ev, `termine.answer('${id}', E('${id}').dates[0].id, 'yes')`); eq(o.clashes[0].confirmed, false); });
  t('confirm records history and unread reasons', () => { ev("termine.confirm('e1','d12')"); eq(ev("store.history('e1').at(-1).kind"), 'confirmed'); eq(ev("History.describe(store.history('e1').at(-1))"), 'hat So., 13. Dez. bestätigt'); eq(ev("History.reasons(store.unread('e1','m2'))"), 'Bestätigt: So., 13. Dez.'); });
  t('moving an option date clears its answers', () => { ev("termine.save({...E('e3'), options:[{id:'d31',date:'2027-05-29',start:'17:00',end:'18:15'},{id:'d32',date:'2027-05-23',start:'15:00',end:'16:15'}], venue:{id:'v3'}})"); eq(ev("store.answer('e3','d31','m2')"), null); eq(ev("History.reasons(store.unread('e3','m2'))"), 'Datum geändert: 22. Mai → 29. Mai'); });
  t('adding an option to a confirmed Termin makes it a draft', () => { ev("termine.save({...E('e4'), options:[...E('e4').dates, {date:'2027-02-06',start:'20:30'}], venue:{id:'v4'}})"); eq(ev("E('e4').status"), 'draft'); });
  t('blocker: validation, decisions required, then saved', () => { eq(J(ev, "termine.addBlocker({from:''})").errors.from, 'Startdatum fehlt.'); eq(J(ev, "termine.addBlocker({from:'2027-02-13',to:'2027-02-13'})").errors.decisions, 'Entscheide jeden Konflikt.'); const r = J(ev, "termine.addBlocker({from:'2027-02-13',to:'2027-02-13',reason:'Arzt'},{'e8:d82':'keep'})"); eq(r.declined, 0); eq(ev("store.history('e8').at(-1).kind"), 'blockerDecision'); });
  t('invite: validates, creates a guest, marks it unread', () => { eq(Object.keys(J(ev, "termine.invite('e1',{name:'',email:'x'})").errors).sort(), ['email', 'name']); const m = J(ev, "termine.invite('e1',{name:'Eva Gast',email:'eva@example.de'})").member; eq(ev(`M('${m.id}').guest`), true); eq(J(ev, "E('e1').guests"), [m.id]); eq(ev(`History.reasons(store.unread('e1','${m.id}'))`), 'Einladung'); });
  t('uninvite + toDraft + addFiles', () => { ev("termine.uninvite('e4','m8')"); eq(J(ev, "E('e4').guests"), []); ev("termine.confirm('e9','d91'); termine.toDraft('e9')"); eq(ev("E('e9').status"), 'draft'); ev("termine.addFiles('e9',[{name:'a.pdf',size:10}])"); eq(ev("E('e9').files.length"), 1); });
}
console.log('Org');
{ const { ev, as } = boot();
  t('saveVenue validates and creates for a group', () => { eq(J(ev, "org.saveVenue({name:'',groupId:'g1'})").errors.name, 'Name fehlt.'); const v = J(ev, "org.saveVenue({name:'Zeche',address:'x',contacts:[{name:'',phone:''}],groupId:'g1'})").venue; eq(v.contacts, []); eq(v.groupIds, ['g1']); });
  t('shareVenue needs membership of the target group', () => { ev("org.shareVenue('v4','g2')"); eq(J(ev, "V('v4').groupIds"), ['g1', 'g2']); as('m2'); throwsNoAccess(() => ev("org.shareVenue('v1','g2')")); as('m1'); });
  t('addToGroup: validation, existing person, new person', () => { eq(J(ev, "org.addToGroup('g2',{email:'nope'})").errors.email, 'E-Mail fehlt.'); eq(J(ev, "org.addToGroup('g2',{email:'tom@example.de'})").member.id, 'm6'); eq(J(ev, "G('g2').members").includes('m6'), true); eq(J(ev, "org.addToGroup('g2',{email:'tom@example.de'})").errors.email, 'Tom ist schon in Duo.'); eq(J(ev, "org.addToGroup('g2',{name:'Kim',email:'kim@example.de'})").member.invited, true); });
  t('removeFromGroup also drops admin role', () => { ev("org.toggleAdmin('g2','m6'); org.removeFromGroup('g2','m6')"); eq(J(ev, "G('g2').admins").includes('m6'), false); });
  t('forgetGuest + setRemoved', () => { ev("org.forgetGuest('g1','m8')"); eq(J(ev, "G('g1').guests"), []); ev("org.setRemoved('m6', true)"); eq(ev("M('m6').removed"), true); ev("org.setRemoved('m6', false)"); });
  t('createGroup validates', () => { eq(J(ev, "org.createGroup(' ')").errors.name, 'Name fehlt.'); eq(J(ev, "org.createGroup('Trio')").group.name, 'Trio'); });
}
console.log('Access');
{ const { ev, as } = boot();
  t('guest sees only invited events', () => eq(ev("access.visibleEvents('m8').map(e=>e.id).sort().join()"), 'e4,e8'));
  t('guest cannot see files or edit, can answer', () => { eq(ev("access.can('m8','event.files',E('e4'))"), false); eq(ev("access.can('m8','event.edit',E('e4'))"), false); eq(ev("access.can('m8','event.answer',E('e4'))"), true); });
  t('commands refuse what access forbids', () => { as('m8'); throwsNoAccess(() => ev("termine.addFiles('e4',[{name:'x.pdf',size:1}])")); throwsNoAccess(() => ev("termine.history('e4')")); as('m1'); });
  t('group admin cannot change roles, super admin can', () => { as('m2'); throwsNoAccess(() => ev("org.toggleAdmin('g1','m3')")); as('m1'); eq(ev("org.toggleAdmin('g1','m3')"), true); });
  t('blockers are only visible to people sharing a group', () => { eq(ev("access.can('m8','blockers.see','m4')"), false); eq(ev("access.can('m2','blockers.see','m4')"), true); });
}
console.log('Clock');
{ const later = boot('2026-12-10');
  t('deadlines follow the injected clock', () => { eq(later.ev("present.isLate(E('e1'))"), true); eq(later.ev("present.deadlines(E('e1'),'m1').warn"), true); });
  t('past answers are refused', () => throwsNoAccess(() => later.ev("termine.answer('e13','d131','no')")));
}
console.log('Present');
{ const { ev } = boot();
  t('labels and notes', () => { eq(J(ev, "present.label(E('e7'))"), ['cancelled', 'Abgesagt']); eq(ev("present.optionNote(E('e11'),E('e11').dates[0],'m1').text"), 'Automatisch abgesagt: du spielst „Weihnachtskonzert in der Kulturkirche“'); eq(ev("present.summary(availability.counts(E('e1'),E('e1').dates[1]))"), '4 Ja, 1 Nein, 1 offen'); });
  t('forecast window is 0–7 days', () => { eq(!!ev("present.forecastSlot(E('e13'),E('e13').dates[0])"), true); eq(ev("present.forecastSlot(E('e2'),E('e2').dates[0])"), null); });
}
console.log('Session');
{ const { ev } = boot();
  t('login checks allowlist and code', () => { eq(J(ev, "session.requestCode('x@y.de')").errors.email, 'Diese E-Mail ist nicht freigeschaltet.'); eq(J(ev, "session.verify('lena@example.de','12')").errors.code, 'Der Code hat 6 Ziffern.'); eq(J(ev, "session.verify('lena@example.de','123456')").memberId, 'm1'); });
}
console.log('UI');
{ const { w, ev, errs } = boot();
  const go = h => { w.location.hash = h; w.dispatchEvent(new w.HashChangeEvent('hashchange')); };
  go('#/event/e13');
  setTimeout(() => {
    t('forecast arrives via the fake adapter after render', () => { const c = w.document.querySelector('.wxcard')?.textContent || ''; if (!c.includes('Bewölkt')) throw new Error('no weather card'); });
    t('every view renders for every role', () => { for (const who of ['m1', 'm2', 'm5', 'm6', 'm8']) { ev(`S.me='${who}'`); for (const h of ['#/list', '#/event/e1', '#/event/e4', '#/event/e11', '#/calendar', '#/venues', '#/venue/v2', '#/admin', '#/group/g1', '#/group/all']) go(h); } if (errs.length) throw new Error(errs.join(' | ')); });
    t('guest event page hides files, history, guests', () => { ev("S.me='m8'"); go('#/event/e4'); if (/Dateien|Verlauf|Gast einladen|Bearbeiten/.test(w.document.querySelector('main').textContent)) throw new Error('leak'); });
    console.log(`\n${pass} passed, ${fail} failed`);
    process.exitCode = fail ? 1 : 0;
  }, 50);
}
