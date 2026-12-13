/* UI: renders the domain for the logged-in person and turns clicks into commands.
   Plain JavaScript on purpose: it is the part most likely to be rebuilt (e.g. with a UI framework).
   It never writes data itself; it reads through the domain and calls termine / org / session. */
import { liveDates, sortDate, LBL, addDays } from '../domain';
import { IC } from './icons';
import { APP_URL } from '../config';

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const city = addr => (addr || '').split(',').pop().replace(/\d{5}/, '').trim();

/**
 * Starts the app in the current document.
 * @param {import('../domain').Domain} domain
 * @param {{ me: string } & Record<string, any>} S  UI session state; shared with main so the domain knows who acts.
 * @returns {{ render: () => void, rerender: () => void, refresh: () => void, toast: (msg: string) => void }}
 */
export function startApp(domain, S) {
  const { store, clock, fmt, access, availability, org, termine, session, present, places, history: History } = domain;
  const { wd, dayNum, mo, longDate, medDate, shortDate, stamp, fileSize } = fmt;
  Object.assign(S, { loggedIn: false, theme: 'system', allowErr: '',
    login: { step: 'email', email: S.loginEmail || '', err: S.notice || '', busy: false },
    ui: { pastOpen: false, cal: clock.today().slice(0, 7), calDay: clock.today(), calWho: 'me', group: '', filter: 'all', detail: '', venuesTab: 'venues' }, ...S });

  /* Short read helpers for the views. */
  const M = id => store.member(id), E = id => store.event(id), V = id => store.venue(id), G = id => store.group(id), D = id => store.detail(id);
  /* Show-Details of a Termin as small tags (what was sold). Archived ones still show. */
  const detailTags = (e, cls = '') => { const ns = (e.details || []).map(D).filter(Boolean); return ns.length ? `<span class="dtags ${cls}" aria-label="Show">${ns.map(d => `<span class="dtag">${esc(d.name)}</span>`).join('')}</span>` : ''; };
  const me = () => M(S.me);
  const today = () => clock.today();
  const can = (action, thing) => access.can(S.me, action, thing);
  const myGroups = () => access.groupsOf(S.me);
  const visibleEvents = () => access.visibleEvents(S.me);
  const needsAnswer = e => availability.needsAnswer(e, S.me);
  const unreadReason = e => History.reasons(store.unread(e.id, S.me));
  const isUnread = e => !!store.unread(e.id, S.me);
  const venueLine = e => { const v = V(e.venueId); return v ? v.name + (city(v.address) ? ', ' + city(v.address) : '') : 'Venue noch offen'; };
  const vmark = v => v.name.replace(/[^\p{L}\p{N} ]/gu, '').split(' ').filter(Boolean).map(w => w[0]).join('').slice(0, 2).toUpperCase();
  const nameOf = id => { const m = M(id); return m ? m.name + (m.removed ? ' (ehemalig)' : '') : 'Unbekannt'; };
  const first = id => (M(id)?.name || '').split(' ')[0];
  const forecastFor = (e, d) => { const slot = present.forecastSlot(e, d); return slot ? places.forecast(...slot) : null; };
  /* Run a command; show the reason instead of crashing when Access says no. */
  const run = fn => { try { return fn(); } catch (err) { toast(err.message || 'Fehler'); return null; } };

  /* ═════════════════════════════════════════════════════════════════════════
     UI (reads through the domain modules, changes data only via termine / org)
     ═════════════════════════════════════════════════════════════════════════ */

  /* ───────── Rendering helpers ───────── */
  const avatar = (id, size = 28) => { const m = M(id); const ini = m.name.split(' ').map(s => s[0]).join('').slice(0, 2); return `<span class="av" style="--h:${m.hue};width:${size}px;height:${size}px;font-size:${Math.round(size * .4)}px" aria-hidden="true">${ini}</span>`; };
  const avatarBtn = () => `<button class="avatar-btn" data-act="viewas" aria-label="Profil und Einstellungen (${esc(me().name)})">${avatar(S.me, 32)}</button>`;
  const topbar = (left = '<span></span>', right = '') => `<div class="topbar" id="topbar">${left}<div class="tb-right">${right}</div></div>`;
  function tix(e) {
    const ds = liveDates(e).map(d => d.date).sort(); const iso = ds[0];
    const cls = present.ticketClass(e);
    const more = e.status === 'draft' && ds.length > 1 ? `<span class="more num">+${ds.length - 1}</span>` : '';
    return `<span class="tix ${cls}" aria-hidden="true"><span class="wd">${wd(iso)}</span><span class="dn">${dayNum(iso)}</span><span class="mo">${mo(iso)}</span>${more}</span>`;
  }
  const timeTxt = d => d.start ? `${d.start}${d.end ? '–' + d.end : ''} Uhr` : '';
  function row(e) {
    const dsTxt = liveDates(e).map(d => longDate(d.date)).join(', ');
    let meta = '';
    if (e.status === 'cancelled') meta = `<span>Abgesagt</span>`;
    else if (e.status === 'draft') meta = `<span class="pill draft" style="height:20px;padding:0 7px;font-size:12px">Entwurf</span>`;
    else { const d = liveDates(e)[0]; if (d.start) meta = `<span class="num">${d.start} Uhr</span>`; }
    if (myGroups().length > 1) meta += `<span>${esc(G(e.groupId)?.name || '')}</span>`;
    if (present.phase(e) === 'confirmed') { const w = forecastFor(e, liveDates(e)[0]); if (w) meta += `<span class="wxs" aria-label="${w.text}, ${w.temp} Grad"><span aria-hidden="true">${w.icon}</span> <span class="num">${w.temp}°</span></span>`; }
    const why = unreadReason(e);
    return `<a class="row ${e.status === 'cancelled' ? 'is-cancelled' : ''}" href="#/event/${e.id}">
      ${tix(e)}
      <span class="body"><span class="sr">${esc(dsTxt)}. </span><span class="t" style="display:block">${esc(e.title)}</span>
        <span class="s" style="display:block">${esc(venueLine(e))}</span>${detailTags(e)}
        ${meta ? `<span class="m">${meta}</span>` : ''}${why ? `<span class="m need" style="display:flex">${esc(why)}</span>` : ''}</span>
      ${isUnread(e) ? '<span class="unread" role="img" aria-label="Ungelesen"></span>' : ''}
      ${IC.rowChev}</a>`;
  }

  /* ───────── Views ───────── */
  /* Filters for the Termine list. Add new ones here: [key, label, test(event)]. Tapping an active filter turns it off. */
  const FILTERS = [
    ['draft', 'Nicht bestätigt', e => e.status === 'draft'],
  ];
  const listHref = () => { const q = new URLSearchParams(); if (S.ui.filter && S.ui.filter !== 'all') q.set('f', S.ui.filter); if (S.ui.group) q.set('g', S.ui.group); if (S.ui.detail) q.set('d', S.ui.detail); const t = q.toString(); return '#/list' + (t ? '?' + t : ''); };
  /* Termine and venues belong to a group: without one, say what to do instead of showing no "+". */
  function noGroupHint() {
    if (access.role(S.me) === 'guest' || myGroups().length) return '';
    return access.role(S.me) === 'super'
      ? `<section class="sec"><div class="group"><div class="notes">Termine und Venues gehören immer zu einer Gruppe. Leg zuerst eine Gruppe an – du bist dann automatisch dabei.</div></div><a class="btn primary block" href="#/admin" style="margin-top:8px">Gruppe anlegen</a></section>`
      : `<section class="sec"><div class="group"><div class="notes">Du bist noch in keiner Gruppe. Bitte einen Admin, dich hinzuzufügen.</div></div></section>`;
  }
  function viewList() {
    const flt = FILTERS.find(f => f[0] === S.ui.filter);
    const groups = myGroups();
    const grp = groups.length > 1 && groups.find(g => g.id === S.ui.group);
    const base = visibleEvents().filter(e => !grp || e.groupId === grp.id);
    const chips = FILTERS.map(([k, l, test]) => {
      const n = base.filter(e => present.isUpcoming(e) && test(e)).length;
      return `<button class="chip" data-act="set-filter" data-f="${k}" aria-pressed="${!!flt && k === flt[0]}">${l}<span class="cn num">${n}</span></button>`; }).join('')
      + (groups.length > 1 ? groups.map(g => `<button class="chip" data-act="set-group" data-g="${g.id}" aria-pressed="${!!grp && grp.id === g.id}">${esc(g.name)}</button>`).join('') : '');
    /* Show-Detail filter: only tags that upcoming Termine here use; a stale ?d= is ignored. */
    const used = [...new Set(base.filter(present.isUpcoming).flatMap(e => e.details))].map(D).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name, 'de'));
    const det = used.some(d => d.id === S.ui.detail) ? S.ui.detail : '';
    const dchips = used.length ? `<div class="chips" role="group" aria-label="Nach Show filtern">${used.map(d => {
      const n = base.filter(e => present.isUpcoming(e) && e.details.includes(d.id)).length;
      return `<button class="chip" data-act="set-detail" data-d="${d.id}" aria-pressed="${det === d.id}">${esc(d.name)}<span class="cn num">${n}</span></button>`; }).join('')}</div>` : '';
    const evs = base.filter(flt ? flt[2] : () => true).filter(e => !det || e.details.includes(det)).sort((a, b) => sortDate(a).localeCompare(sortDate(b)));
    const need = evs.filter(needsAnswer);
    const upcoming = evs.filter(e => !need.includes(e) && present.isUpcoming(e));
    const past = evs.filter(e => !present.isUpcoming(e)).reverse();
    return topbar(`<div class="tb-left" role="group" aria-label="Filter">${chips}</div>`, `${can('event.create') ? `<button class="tb-btn" data-act="new-event" aria-label="Neuer Termin">${IC.plus}</button>` : ''}${avatarBtn()}`) +
      `<h1 class="sr">Termine</h1>` + dchips + noGroupHint() +
      (need.length ? `<section class="sec" aria-labelledby="h-need"><h2 class="sec-h" id="h-need">Deine Antwort fehlt <span class="aside num">${need.length}</span></h2><div class="group">${need.map(row).join('')}</div></section>` : '') +
      `<section class="sec" aria-labelledby="h-up"><h2 class="sec-h" id="h-up">Kommend</h2><div class="group">${upcoming.length ? upcoming.map(row).join('') : `<p class="empty">${det ? 'Keine passenden Termine.' : flt ? 'Keine offenen Entwürfe.' : access.role(S.me) === 'guest' ? 'Keine Einladungen.' : 'Keine Termine.'}</p>`}</div></section>` +
      (past.length ? `<section class="sec"><div class="group"><details class="plain" ${S.ui.pastOpen ? 'open' : ''} data-toggle="pastOpen"><summary><span style="font-weight:600">Vergangen & abgesagt</span>&nbsp;<span class="muted num">${past.length}</span>${IC.chevR.replace('<svg', '<svg class="chev"')}</summary><div class="group" style="border-radius:0">${past.map(row).join('')}</div></details></div></section>` : '');
  }

  function dateCard(e, d, mode) {
    const c = availability.counts(e, d), r = store.answer(e.id, d.id, S.me);
    const conflict = availability.conflict(e, d, S.me);
    const locked = mode === 'locked' || e.status === 'cancelled' || d.date < today() || !can('event.answer', e);
    const pct = k => (c[k] / c.total * 100).toFixed(2);
    const pressed = v => r === v || (v === 'no' && !r && !!conflict);
    const seg = ['yes', 'no'].map(v => `<button class="${v}" aria-pressed="${pressed(v)}" ${locked ? 'disabled' : ''} data-act="answer" data-e="${e.id}" data-d="${d.id}" data-v="${v}">${LBL[v]}</button>`).join('');
    const note = present.optionNote(e, d, S.me);
    const notes = note ? `<p class="note ${note.warn ? 'warn' : ''}">${esc(note.text).replace(/\n/g, '<br>')}</p>` : '';
    const reasonOf = id => { const x = can('blockers.see', id) && present.blockedReason(e, d, id); return x ? ` <span class="muted">(${esc(x)})</span>` : ''; };
    const who = ['yes', 'no', 'blocked', 'pending'].filter(k => c.by[k].length).map(k => `<dt><span class="dot ${k}"></span>${LBL[k]} <span class="muted num">${c.by[k].length}</span></dt><dd>${c.by[k].map(id => esc(first(id)) + (access.role(id) === 'guest' ? ' <span class="muted">(Gast)</span>' : '') + (k === 'blocked' ? reasonOf(id) : '')).join(', ')}</dd>`).join('');
    const editable = can('event.edit', e) && d.date >= today();
    let extra = '';
    if (mode === 'open' && editable && e.status === 'draft') extra = `<div class="btn-line"><button class="btn tinted small" data-act="confirm-date" data-e="${e.id}" data-d="${d.id}">Bestätigen</button></div>`;
    if (mode === 'confirmed' && d.date >= today()) extra = `<div class="btn-line"><button class="btn tinted small" data-act="export-ics" data-e="${e.id}">${IC.cal}In meinen Kalender</button></div>`;
    if (mode === 'locked' && editable && e.status === 'confirmed') extra = `<div class="btn-line"><button class="btn tinted small" data-act="switch-date" data-e="${e.id}" data-d="${d.id}">Stattdessen bestätigen</button></div>`;
    return `<article class="dcard ${mode}" aria-label="${esc(longDate(d.date))}">
      <div class="dt"><div><h3>${esc(longDate(d.date))}</h3>${timeTxt(d) ? `<div class="times num">${timeTxt(d)}</div>` : ''}${mode === 'open' ? weatherLine(e, d) : ''}</div>${mode === 'confirmed' ? '<span class="tag">Bestätigt</span>' : ''}</div>
      <div class="seg" role="group" aria-label="Deine Antwort für ${esc(longDate(d.date))}">${seg}</div>
      ${notes}
      <div class="bar" role="img" aria-label="${c.yes} Ja, ${c.no} Nein, ${c.blocked} blockiert, ${c.pending} offen">${['yes', 'no', 'blocked', 'pending'].filter(k => c[k]).map(k => `<span class="${k}" style="width:${pct(k)}%"></span>`).join('')}</div>
      <dl class="who-grid" aria-label="Antworten">${who}</dl>
      ${extra}
    </article>`;
  }

  function weatherCard(e) {
    if (e.status !== 'confirmed') return '';
    const d = liveDates(e)[0], w = forecastFor(e, d); if (!w) return '';
    return `<div class="wxcard"><span class="big" aria-hidden="true">${w.icon}</span><div><div class="t"><b class="num">${w.temp} °C</b> ${w.text}</div><div class="s num">Regen ${w.rain} %, ${esc(medDate(d.date))} um ${d.start}</div></div></div>`;
  }
  function weatherLine(e, d) {
    const w = forecastFor(e, d);
    return w ? `<p class="wx"><span class="ic" aria-hidden="true">${w.icon}</span><span>${w.text}, <b class="num">${w.temp} °C</b>, Regen ${w.rain} %</span></p>` : '';
  }

  function viewEvent(id) {
    const e = E(id);
    if (!e || !can('event.see', e)) return topbar(`<a class="back" href="${listHref()}">${IC.chevL}<span>Termine</span></a>`) + `<p class="empty">Termin nicht gefunden.</p>`;
    const grpName = G(e.groupId)?.name || '';
    const st = present.label(e);
    let callouts = '';
    const why = unreadReason(e);
    if (why) callouts += `<div class="callout">${IC.sync}<div><b>Neu:</b> ${esc(why)}</div></div>`;
    const dl = present.deadlines(e, S.me);
    if (dl) callouts += `<div class="callout ${dl.warn ? 'warn' : ''}">${IC.clock}<div>${dl.lines.join('<br>')}</div></div>`;
    let dates;
    if (e.status === 'confirmed') {
      const conf = e.dates.find(d => d.id === e.confirmedDateId), rest = e.dates.filter(d => d.id !== e.confirmedDateId);
      dates = dateCard(e, conf, 'confirmed') + (rest.length ? `<details class="who-list" style="margin:4px 4px 0"><summary>Andere Optionen (${rest.length})</summary><div style="margin-top:8px">${rest.map(d => dateCard(e, d, 'locked')).join('')}</div></details>` : '');
    } else dates = [...e.dates].sort((a, b) => a.date.localeCompare(b.date)).map(d => dateCard(e, d, 'open')).join('');

    const v = V(e.venueId);
    const files = e.files.map((f, i) => `<button class="cell pick" data-act="open-file" data-e="${e.id}" data-i="${i}"><span class="icobox">${/\.(jpe?g|png|heic|webp)$/i.test(f.name) ? IC.img : IC.doc}</span><span class="grow"><span class="trunc" style="display:block">${esc(f.name)}</span><span class="small muted num">${fileSize(f.size)}</span></span></button>`).join('');
    const guestRows = e.guests.map(M).filter(Boolean).map(m => `<div class="cell">${avatar(m.id, 28)}<span class="grow trunc">${esc(m.name)}</span><button class="rm" data-act="uninvite-guest" data-e="${e.id}" data-m="${m.id}" aria-label="${esc(m.name)} ausladen">${IC.minusC}</button></div>`).join('');
    const hist = (can('event.history', e) ? termine.history(e.id) : []).reverse().map(h => `<li><div><b>${esc(nameOf(h.by))}</b> ${esc(History.describe(h))}${h.late ? '<span class="late">verspätet</span>' : ''}</div><div class="when num">${stamp(h.at)}</div></li>`).join('');
    const edit = can('event.edit', e);

    return topbar(`<a class="back" href="${listHref()}">${IC.chevL}<span>Termine</span></a>`, (can('event.share', e) ? `<button class="tb-btn" data-act="share-event" data-e="${e.id}" aria-label="Link teilen">${IC.share}</button>` : '') + (edit ? `<button class="tb-btn" data-act="edit-event" data-e="${e.id}" ${e.status === 'cancelled' ? 'disabled style="opacity:.35"' : ''}>Bearbeiten</button>` : '')) +
      `<header class="dhead ${e.status === 'cancelled' ? 'cancelled' : ''}"><h1>${esc(e.title)}</h1><div class="tags"><span class="pill ${st[0]}">${st[1]}</span>${myGroups().length > 1 ? `<span class="badge">${esc(grpName)}</span>` : ''}</div>${detailTags(e, 'big')}
        <div class="who">${avatar(e.pointPerson, 24)}<span>Ansprechperson: <b>${esc(first(e.pointPerson))}</b></span></div></header>` +
      weatherCard(e) + callouts +
      (can('event.guests', e) ? `<section class="sec"><h2 class="sec-h">Gäste</h2><div class="group">${guestRows}<button class="add" data-act="invite-guest" data-e="${e.id}">${IC.plus}<span>Gast einladen</span></button></div></section>` : '') +
      `<section class="sec"><h2 class="sec-h">${e.status === 'confirmed' ? 'Termin' : 'Optionen'}</h2>${dates}</section>` +
      `<section class="sec"><h2 class="sec-h">Venue</h2><div class="group">${v ? venueCells(v, true) : '<p class="empty">Keine Venue</p>'}</div></section>` +
      (v && v.contacts.length ? `<section class="sec"><h2 class="sec-h">Kontakte</h2><div class="group">${contactCells(v.contacts)}</div></section>` : '') +
      (e.notes ? `<section class="sec"><h2 class="sec-h">Notizen</h2><div class="group"><div class="notes">${esc(e.notes)}</div></div></section>` : '') +
      (can('event.files', e) ? `<section class="sec"><h2 class="sec-h">Dateien</h2><div class="group">${files}
        <label class="add" style="cursor:pointer"><input type="file" class="sr" accept="application/pdf,image/*" multiple data-upload="${e.id}">${IC.upload}<span>${S.uploading === e.id ? 'Wird hochgeladen…' : 'PDF oder Bild hinzufügen'}</span></label></div><p class="hint">Dateien werden 7 Tage nach dem Auftritt automatisch gelöscht.</p></section>` : '') +
      (can('event.history', e) ? `<section class="sec"><div class="group"><details class="plain hist"><summary><span style="font-weight:600">Verlauf</span>&nbsp;<span class="muted num">${hist.length}</span>${IC.chevR.replace('<svg', '<svg class="chev"')}</summary><ul>${hist}</ul></details></div></section>` : '') +
      (edit ? `<section class="sec"><div class="group">
        ${present.phase(e) === 'confirmed' ? `<button class="cell act-cell" data-act="to-draft" data-e="${e.id}">Zurück zu Entwurf</button>` : ''}
        ${e.status === 'cancelled' ? `<button class="cell act-cell" data-act="restore-event" data-e="${e.id}">Wiederherstellen</button>` : `<button class="cell act-cell danger" data-act="cancel-event" data-e="${e.id}">Absagen</button>`}
      </div></section>` : '');
  }

  function viewCalendar() {
    const [y, m] = S.ui.cal.split('-').map(Number);
    const first1 = new Date(Date.UTC(y, m - 1, 1)), off = (first1.getUTCDay() + 6) % 7, days = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const people = access.calendarPeople(S.me);
    const who = people.includes(S.ui.calWho) ? S.ui.calWho : S.me;
    const blockerOn = iso => can('blockers.see', who) ? availability.blockerOf(who, iso) : null;
    const cells = [];
    for (let i = 0; i < off; i++) cells.push('<span></span>');
    for (let n = 1; n <= days; n++) {
      const iso = `${y}-${String(m).padStart(2, '0')}-${String(n).padStart(2, '0')}`;
      const evs = visibleEvents().filter(e => e.status !== 'cancelled' && liveDates(e).some(d => d.date === iso));
      const blk = !!blockerOn(iso);
      const marks = evs.slice(0, 2).map(e => `<i class="${e.status === 'confirmed' ? 'c' : 'd'}"></i>`).join('') + (blk ? '<i class="b"></i>' : '');
      const lab = `${longDate(iso)}${evs.length ? ', ' + evs.length + ' Termin' + (evs.length > 1 ? 'e' : '') : ''}${blk ? ', blockiert' : ''}`;
      cells.push(`<button class="${iso === today() ? 'today' : ''} ${iso < today() ? 'past' : ''} ${blk ? 'blk' : ''}" aria-pressed="${iso === S.ui.calDay}" aria-label="${esc(lab)}" data-act="cal-day" data-iso="${iso}"><span class="n">${n}</span><span class="marks">${marks}</span></button>`);
    }
    const sel = S.ui.calDay;
    const selEv = visibleEvents().filter(e => e.status !== 'cancelled' && liveDates(e).some(d => d.date === sel));
    const selBl = blockerOn(sel) ? [blockerOn(sel)] : [];
    const strip = `<div class="chips people" role="group" aria-label="Kalender von">${people.map(id => `<button class="chip" data-act="cal-who" data-w="${id}" aria-pressed="${id === who}">${avatar(id, 22)}${esc(id === S.me ? 'Ich' : first(id))}</button>`).join('')}</div>`;
    const nav = `<div class="tb-left mnav"><button data-act="cal-nav" data-dir="-1" aria-label="Vorheriger Monat">${IC.chevL}</button><span class="mlabel" aria-live="polite">${fmt.monthYear(first1)}</span><button data-act="cal-nav" data-dir="1" aria-label="Nächster Monat">${IC.chevR}</button></div>`;
    const list = can('blockers.see', who) ? availability.blockersOf(who) : [];
    const mine = who === S.me;
    return topbar(nav, `<button class="tb-btn" data-act="new-blocker" aria-label="Blocker eintragen">${IC.plus}</button>${avatarBtn()}`) + `<h1 class="sr">Kalender</h1>
      ${strip}
      <div class="cal"><div class="cal-wd" aria-hidden="true">${['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map(s => `<span>${s}</span>`).join('')}</div><div class="cal-grid">${cells.join('')}</div></div>
      ${selEv.length || selBl.length ? `<section class="sec"><h2 class="sec-h" style="font-size:17px">${esc(longDate(sel))}</h2><div class="group">
        ${selEv.map(row).join('')}
        ${selBl.map(b => `<div class="cell">${avatar(b.memberId)}<span class="grow"><span style="display:block">${esc(first(b.memberId))}</span><span class="small muted">${esc(b.reason)}</span></span></div>`).join('')}
      </div></section>` : ''}
      <section class="sec"><h2 class="sec-h" style="font-size:17px">${mine ? 'Deine Blocker' : 'Blocker von ' + esc(first(who))}</h2><div class="group">
        ${list.map(b => `<div class="cell"><span class="grow"><span style="display:block" class="num">${esc(fmt.range(b.from, b.to))}</span><span class="small muted">${esc(b.reason)}</span></span>${mine ? `<button class="rm" data-act="del-blocker" data-b="${b.id}" aria-label="Blocker ${esc(fmt.range(b.from, b.to))} löschen">${IC.trash}</button>` : ''}</div>`).join('')}
        ${mine ? `<button class="add" data-act="new-blocker">${IC.plus}<span>Blocker eintragen</span></button>` : (list.length ? '' : '<p class="empty">Keine Blocker</p>')}
      </div></section>
      <section class="sec"><button class="btn primary block" data-act="cal-sync">${IC.sync}Mit iPhone-Kalender verbinden</button></section>`;
  }

  function contactCells(list) {
    return list.length ? list.map(c => `<a class="cell" href="tel:${esc(c.phone.replace(/\s/g, ''))}" aria-label="${esc(c.name)} anrufen, ${esc(c.phone)}"><span class="icobox">${IC.phone}</span><span class="grow"><span style="display:block" class="trunc">${esc(c.name)}</span><span class="small muted">${esc(c.role)}</span></span><span class="linkcell num small">${esc(c.phone)}</span></a>`).join('') : '<p class="empty">Keine Kontakte</p>';
  }
  function venueCells(v, linkToVenue) {
    const mapUrl = v.place ? `https://maps.apple.com/?ll=${v.place.lat},${v.place.lon}&q=${encodeURIComponent(v.name)}` : 'https://maps.apple.com/?q=' + encodeURIComponent(v.name + ', ' + v.address);
    const head = `<span class="icobox">${IC.pin}</span><span class="grow"><span style="display:block">${esc(v.name)}</span><span class="small muted">${esc(v.address) || 'Keine Adresse'}</span></span>`;
    return (linkToVenue ? `<a class="cell" href="#/venue/${v.id}">${head}${IC.rowChev.replace('class="chev"', 'class="chev" style="width:9px;height:14px;color:var(--text3)"')}</a>` : `<div class="cell">${head}</div>`)
      + (v.address ? `<a class="cell act-cell" href="${mapUrl}" target="_blank" rel="noopener">In Karten öffnen</a>` : '')
      + (linkToVenue && v.notes ? `<div class="notes small muted">${esc(v.notes)}</div>` : '');
  }
  function venueEvents(v) { return visibleEvents().filter(e => e.venueId === v.id).sort((a, b) => sortDate(a).localeCompare(sortDate(b))); }
  /* The Venues tab also holds the Show-Details of the person's Gruppen (members only). */
  function venuesSwitch(cur) {
    return `<div class="sec"><div class="seg theme" role="group" aria-label="Ansicht">${[['venues', 'Venues'], ['show', 'Show']].map(([k, l]) => `<button data-act="venues-tab" data-t="${k}" aria-pressed="${cur === k}">${l}</button>`).join('')}</div></div>`;
  }
  function viewShow() {
    const gs = myGroups(), upcoming = visibleEvents().filter(present.isUpcoming);
    const drow = d => { const n = upcoming.filter(e => e.details.includes(d.id)).length;
      return `<button class="cell pick" data-act="edit-detail" data-d="${d.id}"><span class="grow">${esc(d.name)}</span><span class="small muted num">${n ? `${n} ${n === 1 ? 'Termin' : 'Termine'}` : ''}</span>${IC.rowChev}</button>`; };
    const sec = g => {
      const all = access.detailsFor(g.id, { includeArchived: true }), live = all.filter(d => !d.archived), arch = all.filter(d => d.archived);
      return `<section class="sec"><h2 class="sec-h">${gs.length > 1 ? esc(g.name) : 'Show-Details'}</h2><div class="group">${live.map(drow).join('')}
          <button class="add" data-act="new-detail" data-g="${g.id}">${IC.plus}<span>Show-Detail hinzufügen</span></button></div>
        ${arch.length ? `<div class="group" style="margin-top:12px"><details class="plain"><summary><span style="font-weight:600">Archiviert</span>&nbsp;<span class="muted num">${arch.length}</span>${IC.chevR.replace('<svg', '<svg class="chev"')}</summary><div class="group" style="border-radius:0">${arch.map(d => `<div class="cell"><span class="grow muted">${esc(d.name)}</span><button class="linkcell small" data-act="restore-detail" data-d="${d.id}">Wiederherstellen</button></div>`).join('')}</div></details></div>` : ''}</section>`;
    };
    return topbar('<span></span>', avatarBtn()) + `<h1 class="sr">Show-Details</h1>${venuesSwitch('show')}
      <p class="hint" style="margin:0 20px 14px">Was für einen Termin verkauft wurde, z. B. „Feuershow“, „LED“, „Keine Luftakrobatik“ oder „45 Minuten“.</p>${gs.map(sec).join('')}`;
  }
  function viewVenues() {
    if (S.ui.venuesTab === 'show' && can('detail.manage')) return viewShow();
    const list = access.visibleVenues(S.me).map(v => { const evs = venueEvents(v); return { v, evs, next: evs.find(present.isUpcoming) }; })
      .sort((a, b) => (a.next ? sortDate(a.next) : '9999').localeCompare(b.next ? sortDate(b.next) : '9999') || a.v.name.localeCompare(b.v.name, 'de'));
    const vrow = ({ v, evs, next }) => `<a class="row" href="#/venue/${v.id}"><span class="vmark" aria-hidden="true">${esc(vmark(v))}</span>
      <span class="body"><span class="t" style="display:block">${esc(v.name)}</span><span class="s" style="display:block">${esc(city(v.address) || 'Ort offen')}</span>
      <span class="m"><span class="num">${evs.length} ${evs.length === 1 ? 'Termin' : 'Termine'}</span>${next ? `<span>Nächster: ${esc(shortDate(sortDate(next)))}</span>` : ''}</span></span>${IC.rowChev}</a>`;
    const withNext = list.filter(x => x.next), rest = list.filter(x => !x.next);
    return topbar('<span></span>', `${can('venue.create') ? `<button class="tb-btn" data-act="new-venue" aria-label="Neue Venue">${IC.plus}</button>` : ''}${avatarBtn()}`) + `<h1 class="sr">Venues</h1>${can('detail.manage') ? venuesSwitch('venues') : ''}${noGroupHint()}
      ${withNext.length ? `<section class="sec"><h2 class="sec-h">Mit Terminen</h2><div class="group">${withNext.map(vrow).join('')}</div></section>` : ''}
      ${rest.length ? `<section class="sec"><h2 class="sec-h">Weitere</h2><div class="group">${rest.map(vrow).join('')}</div></section>` : ''}`;
  }
  function viewVenue(id) {
    const v = V(id);
    if (!v || !can('venue.see', v)) return topbar(`<a class="back" href="#/venues">${IC.chevL}<span>Venues</span></a>`) + '<p class="empty">Venue nicht gefunden.</p>';
    const evs = venueEvents(v), up = evs.filter(present.isUpcoming), past = evs.filter(e => !up.includes(e)).reverse();
    const shareTo = myGroups().filter(g => !v.groupIds.includes(g.id) && can('venue.share', { venue: v, group: g }));
    return topbar(`<a class="back" href="#/venues">${IC.chevL}<span>Venues</span></a>`, can('venue.edit', v) ? `<button class="tb-btn" data-act="edit-venue" data-v="${v.id}">Bearbeiten</button>` : '') +
      `<header class="dhead"><h1>${esc(v.name)}</h1><div class="who">${esc(city(v.address) || 'Ort offen')}${myGroups().length > 1 ? ', ' + esc(v.groupIds.map(g => G(g)?.name).filter(Boolean).join(' & ')) : ''}</div></header>
      ${can('event.create') ? `<section class="sec"><button class="btn primary block" data-act="new-event" data-v="${v.id}">${IC.plus}Neuer Termin hier</button>${shareTo.map(g => `<button class="btn tinted block" style="margin-top:8px" data-act="share-venue" data-v="${v.id}" data-g="${g.id}">Auch für ${esc(g.name)} freigeben</button>`).join('')}</section>` : ''}
      ${up.length ? `<section class="sec"><h2 class="sec-h">Kommend</h2><div class="group">${up.map(row).join('')}</div></section>` : ''}
      <section class="sec"><h2 class="sec-h">Adresse</h2><div class="group">${venueCells(v, false)}</div></section>
      <section class="sec"><h2 class="sec-h">Kontakte</h2><div class="group">${contactCells(v.contacts)}</div></section>
      ${v.notes ? `<section class="sec"><h2 class="sec-h">Infos</h2><div class="group"><div class="notes">${esc(v.notes)}</div></div></section>` : ''}
      ${past.length ? `<section class="sec"><h2 class="sec-h">Vergangen</h2><div class="group">${past.map(row).join('')}</div></section>` : ''}`;
  }

  const SHARE_URL = APP_URL;
  /* .ics export: iPhone offers "Zum Kalender hinzufügen" when opening the file. Times are local (floating). */
  function icsLines(e) {
    const d = liveDates(e)[0], v = V(e.venueId);
    const show = (e.details || []).map(D).filter(Boolean).map(x => x.name).join(', ');
    const desc = [show && 'Show: ' + show, e.notes].filter(Boolean).join('\n\n');
    const icsEsc = t => String(t).replace(/[\\;,]/g, m => '\\' + m).replace(/\n/g, '\\n');
    const stampOf = (iso, t) => iso.replace(/-/g, '') + 'T' + t.replace(':', '') + '00';
    let start, end;
    if (d.start) {
      start = 'DTSTART:' + stampOf(d.date, d.start);
      const endT = d.end || String((+d.start.slice(0, 2) + 2) % 24).padStart(2, '0') + d.start.slice(2);
      end = 'DTEND:' + stampOf(endT <= d.start ? addDays(d.date, 1) : d.date, endT);
    } else { start = 'DTSTART;VALUE=DATE:' + d.date.replace(/-/g, ''); end = 'DTEND;VALUE=DATE:' + addDays(d.date, 1).replace(/-/g, ''); }
    return ['BEGIN:VEVENT',
      `UID:${e.id}@showtime`, 'DTSTAMP:' + new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z', start, end,
      'SUMMARY:' + icsEsc(e.title), v ? 'LOCATION:' + icsEsc([v.name, v.address].filter(Boolean).join(', ')) : '',
      desc ? 'DESCRIPTION:' + icsEsc(desc) : '', `URL:${SHARE_URL}#/event/${e.id}`, 'END:VEVENT'].filter(Boolean);
  }
  function exportIcs(e, list) {
    const evs = list || [e];
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Showtime//DE', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Showtime', ...evs.flatMap(icsLines), 'END:VCALENDAR'];
    const url = URL.createObjectURL(new Blob([lines.join('\r\n')], { type: 'text/calendar' }));
    const a = document.createElement('a'); a.href = url; a.download = (list ? 'Showtime' : e.title.replace(/[^\p{L}\p{N}]+/gu, '-')) + '.ics';
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
    toast(list ? `${evs.length} Termine exportiert` : 'Kalendereintrag erstellt');
  }
  const PUSH_TEXT = {
    on: 'Du bekommst eine Mitteilung bei neuen Terminen, Änderungen und einen Tag vor Antwortfristen.',
    off: 'Lass dich bei neuen Terminen, Änderungen und vor Antwortfristen benachrichtigen.',
    denied: 'Mitteilungen sind blockiert. Erlaube sie in den iPhone-Einstellungen → Mitteilungen → Showtime.',
    install: 'Auf dem iPhone gehen Mitteilungen nur in der App vom Home-Bildschirm: In Safari Teilen → „Zum Home-Bildschirm“, dann von dort öffnen.',
    unsupported: 'Dieser Browser unterstützt keine Mitteilungen.',
  };
  const shareMsg = () => `Showtime: ${SHARE_URL}\nIn Safari öffnen → Teilen → „Zum Home-Bildschirm“, dann mit deiner E-Mail anmelden.`;
  function viewAdmin() {
    const groups = access.adminGroups(S.me), sup = access.role(S.me) === 'super';
    if (!groups.length && !sup) return topbar('<span></span>', avatarBtn()) + `<h1 class="sr">Admin</h1><p class="empty">Nur für Admins.</p>`;
    const people = store.members().filter(m => !m.removed && !m.guest), guests = store.members().filter(m => !m.removed && m.guest);
    const grow = (href, mark, name, sub) => `<a class="row" href="${href}"><span class="vmark" aria-hidden="true">${mark}</span><span class="body"><span class="t" style="display:block">${esc(name)}</span><span class="s" style="display:block">${sub}</span></span>${IC.rowChev}</a>`;
    return topbar('<span></span>', avatarBtn()) + `<h1 class="sr">Admin</h1>
      <section class="sec"><h2 class="sec-h">Gruppen</h2><div class="group">
        ${groups.map(g => grow(`#/group/${g.id}`, esc(g.name.slice(0, 2).toUpperCase()), g.name, `${g.members.filter(id => !M(id)?.removed).length} Mitglieder${g.guests.length ? `, ${g.guests.length} ${g.guests.length === 1 ? 'Gast' : 'Gäste'}` : ''}`)).join('')}
        ${sup ? grow('#/group/all', IC.people.replace('<svg', '<svg style="width:22px;height:22px"'), 'Alle Personen', `${people.length} Personen`) + grow('#/group/guests', IC.guest.replace('<svg', '<svg style="width:22px;height:22px"'), 'Gäste', `${guests.length} ${guests.length === 1 ? 'Gast' : 'Gäste'}`) : ''}
        ${can('group.create') ? `<button class="add" data-act="new-group">${IC.plus}<span>Neue Gruppe</span></button>` : ''}
      </div></section>
      ${sup ? `<section class="sec"><h2 class="sec-h">Einladen</h2><div class="group"><div class="invite">
        <div class="msg" style="margin-top:0">${esc(shareMsg())}</div>
        <div style="display:flex;gap:8px"><button class="btn tinted small" data-act="copy-invite">${IC.copy}Kopieren</button><button class="btn primary small" data-act="share-invite">${IC.share}Teilen</button></div>
      </div></div></section>` : ''}`;
  }
  function viewPeople(kind) {
    const back = topbar(`<a class="back" href="#/admin">${IC.chevL}<span>Admin</span></a>`);
    if (!can('people.manage')) return back + '<p class="empty">Nur für Admins.</p>';
    const guestsOnly = kind === 'guests';
    const list = store.members().filter(m => !m.removed && !!m.guest === guestsOnly), rem = store.members().filter(m => m.removed && !!m.guest === guestsOnly);
    const sub = m => guestsOnly ? store.events().filter(e => e.guests.includes(m.id)).map(e => e.title).join(', ') || m.email : access.groupsOf(m.id).map(g => g.name).join(', ') || m.email;
    return back + `<header class="dhead"><h1>${guestsOnly ? 'Gäste' : 'Alle Personen'}</h1><div class="who">${list.length} ${guestsOnly ? (list.length === 1 ? 'Gast' : 'Gäste') : 'Personen'}</div></header>
      <section class="sec"><div class="group">
        ${list.length ? list.map(m => `<div class="cell">${avatar(m.id, 32)}<span class="grow"><span style="display:block" class="trunc">${esc(m.name)}${m.id === S.me ? ' <span class="muted">(du)</span>' : ''}</span><span class="small muted trunc" style="display:block">${esc(sub(m))}</span></span>${m.superAdmin ? '<span class="badge acc">Super-Admin</span>' : `<button class="rm" data-act="remove-member" data-m="${m.id}" aria-label="${esc(m.name)} entfernen">${IC.minusC}</button>`}</div>`).join('') : '<p class="empty">Niemand</p>'}
      </div></section>
      ${rem.length ? `<section class="sec"><h2 class="sec-h">Entfernt</h2><div class="group">${rem.map(m => `<div class="cell">${avatar(m.id, 32)}<span class="grow trunc muted">${esc(m.name)}</span><button class="btn tinted small" data-act="restore-member" data-m="${m.id}">Wiederherstellen</button></div>`).join('')}</div></section>` : ''}`;
  }
  function viewGroup(id) {
    if (id === 'all' || id === 'guests') return viewPeople(id);
    const g = G(id);
    if (!g || !can('group.manage', g)) return topbar(`<a class="back" href="#/admin">${IC.chevL}<span>Admin</span></a>`) + '<p class="empty">Gruppe nicht gefunden.</p>';
    const mem = g.members.map(M).filter(m => m && !m.removed), guests = g.guests.map(M).filter(m => m && !m.removed);
    const roles = can('group.roles');
    return topbar(`<a class="back" href="#/admin">${IC.chevL}<span>Admin</span></a>`) +
      `<header class="dhead"><h1>${esc(g.name)}</h1><div class="who">${mem.length} Mitglieder</div></header>
      <section class="sec"><h2 class="sec-h">Mitglieder</h2><div class="group">
        ${mem.map(m => { const adm = g.admins.includes(m.id); return `<div class="cell">${avatar(m.id, 32)}<span class="grow"><span style="display:block" class="trunc">${esc(m.name)}${m.id === S.me ? ' <span class="muted">(du)</span>' : ''}</span><span class="small muted trunc" style="display:block">${esc(m.email)}</span></span>
          ${m.superAdmin ? '<span class="btn small primary static" style="width:132px">Super-Admin</span>' : roles ? `<button class="btn small ${adm ? 'primary' : 'tinted'}" style="min-width:76px" data-act="toggle-group-admin" data-g="${g.id}" data-m="${m.id}" aria-pressed="${adm}" aria-label="${esc(m.name)}: ${adm ? 'Admin, tippen für User' : 'User, tippen für Admin'}">${adm ? 'Admin' : 'User'}</button>` : `<span class="badge ${adm ? 'acc' : ''}">${adm ? 'Admin' : 'User'}</span>`}
          ${m.superAdmin ? '' : m.id === S.me ? '<span class="rm" aria-hidden="true"></span>' : `<button class="rm" data-act="remove-from-group" data-g="${g.id}" data-m="${m.id}" aria-label="${esc(m.name)} aus ${esc(g.name)} entfernen">${IC.minusC}</button>`}</div>`; }).join('')}
      </div></section>
      <section class="sec"><h2 class="sec-h">Person hinzufügen</h2>
        <form class="group" data-form="group-add" data-g="${g.id}" novalidate>
          <div class="field"><label for="ga-name">Name</label><input id="ga-name" name="name" autocomplete="off" placeholder="Kim Brandt…"></div>
          <div class="field"><label for="ga-mail">E-Mail</label><input id="ga-mail" name="email" type="email" inputmode="email" autocomplete="off" spellcheck="false" autocapitalize="off" placeholder="kim@beispiel.de…"></div>
          <button class="add" type="submit">${IC.plus}<span>Hinzufügen</span></button>
        </form>${S.allowErr ? `<p class="err" role="alert">${esc(S.allowErr)}</p>` : ''}</section>
      <section class="sec"><h2 class="sec-h">Gäste</h2><div class="group">
        ${guests.length ? guests.map(m => `<div class="cell">${avatar(m.id, 32)}<span class="grow"><span style="display:block" class="trunc">${esc(m.name)}</span><span class="small muted trunc" style="display:block">${esc(m.email)}</span></span><button class="rm" data-act="forget-guest" data-g="${g.id}" data-m="${m.id}" aria-label="${esc(m.name)} aus der Gästeliste entfernen">${IC.minusC}</button></div>`).join('') : '<p class="empty">Gäste lädst du direkt am Termin ein.</p>'}
      </div></section>`;
  }

  function viewLogin() {
    const L = S.login;
    const brand = `<div class="brand"><span class="tix" aria-hidden="true"><span class="wd">${wd(today())}</span><span class="dn">${dayNum(today())}</span><span class="mo">${mo(today())}</span></span><h1 translate="no">Showtime</h1></div>`;
    if (L.step === 'email') return `<div class="login">${brand}
      <form data-form="login-email" novalidate><div class="group"><div class="field"><label for="lg-mail" class="sr">E-Mail</label><input id="lg-mail" name="email" type="email" inputmode="email" autocomplete="email" spellcheck="false" autocapitalize="off" placeholder="E-Mail-Adresse…" value="${esc(L.email)}" ${L.err ? 'aria-invalid="true" aria-describedby="lg-err"' : ''}></div></div>
      ${L.err ? `<p class="err" id="lg-err" role="alert" style="margin:0 4px 12px">${esc(L.err)}</p>` : ''}
      <button class="btn primary block" type="submit" ${L.busy ? 'disabled' : ''}>${L.busy ? 'Wird gesendet…' : 'Code senden'}</button></form>
      ${S.demo ? '<p class="hint">Demo: lena@ (Super-Admin), max@ (Admin Band), mia@ (Admin Duo), kai@ (Gast), jeweils @example.de. Code ist vorausgefüllt.</p>' : ''}</div>`;
    return `<div class="login">${brand}
      <form data-form="login-code" novalidate><p style="margin:0 0 12px;font-size:15px">Code an <b>${esc(L.email)}</b> gesendet.${S.demo ? '' : ' Du kannst auch auf den Link in der E-Mail tippen.'}</p>
      <div class="group"><div class="field"><label for="lg-code" class="sr">6-stelliger Code</label><input id="lg-code" name="code" class="code-input" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]*" maxlength="6" spellcheck="false" placeholder="000000" value="${S.demo ? '123456' : ''}" ${L.err ? 'aria-invalid="true" aria-describedby="lg-err"' : ''}></div></div>
      ${L.err ? `<p class="err" id="lg-err" role="alert" style="margin:0 4px 12px">${esc(L.err)}</p>` : ''}
      <button class="btn primary block" type="submit" ${L.busy ? 'disabled' : ''}>${L.busy ? 'Einen Moment…' : 'Anmelden'}</button>
      <button class="btn tinted block" type="button" data-act="login-back" style="margin-top:8px">Andere E-Mail</button></form></div>`;
  }

  /* ───────── Router ───────── */
  const main = document.getElementById('main'), tabbar = document.getElementById('tabbar'), app = document.getElementById('app');
  let lastRoute = '';
  function parse() { const [path, qs] = location.hash.replace(/^#\/?/, '').split('?'); const [v, id] = (path || 'list').split('/'); return { v, id, q: new URLSearchParams(qs || '') }; }
  function render(keepScroll) {
    let { v, id, q } = parse();
    if (v === 'list') { S.ui.filter = q.get('f') || 'all'; S.ui.group = q.get('g') || ''; S.ui.detail = q.get('d') || ''; }
    if (v === 'blockers') v = 'calendar';
    if (S.loggedIn && ((v === 'calendar' && !can('calendar.view')) || (['admin', 'group'].includes(v) && !can('admin.view')))) v = 'list';
    if (!S.loggedIn) v = 'login';
    if (S.loggedIn && v === 'login') v = 'list';
    const html = { list: viewList, event: () => viewEvent(id), calendar: viewCalendar, venues: viewVenues, venue: () => viewVenue(id), admin: viewAdmin, group: () => viewGroup(id), login: viewLogin }[v] || viewList;
    const y = window.scrollY;
    main.innerHTML = html();
    if (v === 'event' && E(id) && can('event.see', E(id))) termine.markRead(id);
    const route = v + '/' + (id || '');
    if (route !== lastRoute) { window.scrollTo(0, 0); lastRoute = route; } else if (keepScroll) window.scrollTo(0, y);
    app.classList.toggle('no-tabs', v === 'login');
    tabbar.hidden = v === 'login';
    if (S.loggedIn) {
      const needN = visibleEvents().filter(needsAnswer).length;
      const tabs = [['list', 'Termine', IC.list, needN]];
      if (can('calendar.view')) tabs.push(['calendar', 'Kalender', IC.cal]);
      tabs.push(['venues', 'Venues', IC.pin]);
      if (can('admin.view')) tabs.push(['admin', 'Admin', IC.shield]);
      const cur = v === 'event' ? 'list' : v === 'venue' ? 'venues' : v === 'group' ? 'admin' : v;
      tabbar.innerHTML = tabs.map(([k, l, ic, b]) => `<a href="${k === 'list' ? listHref() : '#/' + k}" ${cur === k ? 'aria-current="page"' : ''}>${ic}<span>${l}</span>${b ? `<span class="tb-badge num" aria-label="${b} offen">${b}</span>` : ''}</a>`).join('');
      // weather is fetched after rendering, never during it
      places.prefetch(visibleEvents().filter(present.isUpcoming).flatMap(e => liveDates(e).map(d => present.forecastSlot(e, d)).filter(Boolean)));
    }
    document.title = v === 'event' && E(id) ? `${E(id).title} – Showtime` : v === 'venue' && V(id) ? `${V(id).name} – Showtime` : 'Showtime';
    onScroll();
  }
  const rerender = () => render(true);
  window.addEventListener('hashchange', () => render());
  function onScroll() { const t = document.getElementById('topbar'); if (t) t.classList.toggle('scrolled', window.scrollY > 4); }
  window.addEventListener('scroll', onScroll, { passive: true });

  /* ───────── Toast / banner ───────── */
  let toastT;
  function toast(msg) { const t = document.getElementById('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2400); }
  let bannerT;
  function showPush(eid, title, body) {
    const b = document.getElementById('banner');
    b.innerHTML = `<button data-act="open-push" data-e="${eid}"><span class="appic" aria-hidden="true">S</span><span style="flex:1;min-width:0"><span class="bt"><span translate="no">Showtime</span><span>jetzt</span></span><span class="bh" style="display:block">${esc(title)}</span><span class="bb" style="display:block">${esc(body)}</span></span></button>`;
    requestAnimationFrame(() => b.classList.add('show'));
    clearTimeout(bannerT); bannerT = setTimeout(hidePush, 6500);
  }
  const hidePush = () => document.getElementById('banner').classList.remove('show');
  function demoPush() {
    const e = visibleEvents().filter(needsAnswer).sort((a, b) => sortDate(a).localeCompare(sortDate(b)))[0];
    if (e) showPush(e.id, e.status === 'draft' ? `Neuer Entwurf: ${e.title}` : `Bestätigt: ${e.title}`, e.deadline && !present.isLate(e) ? `Antwort bis ${medDate(e.deadline)}` : 'Deine Antwort fehlt');
    else { const c = visibleEvents().find(x => present.phase(x) === 'confirmed'); if (!c) return; showPush(c.id, `Bestätigt: ${c.title}`, `${longDate(liveDates(c)[0].date)} steht fest`); }
  }

  /* ───────── Sheets & alerts ─────────
     A sheet owns its draft and its errors: { title, ok, draft, errors, body(sheet), onOk(sheet), dirty(sheet), okDisabled(sheet) }.
     Inputs bind with data-bind="path" into the open sheet's draft. */
  const root = document.getElementById('sheet-root');
  let sheet = null, opener = null;
  function openSheet(s) { if (!sheet) opener = document.activeElement; sheet = { errors: {}, ...s }; renderSheet(true); document.body.classList.add('modal-open'); }
  function renderSheet(first) {
    if (!sheet) { root.className = ''; root.innerHTML = ''; return; }
    const sb = root.querySelector('.sheet-b'), y = sb ? sb.scrollTop : 0;
    root.className = 'open';
    if (sheet.alert) {
      root.innerHTML = `<div class="scrim" data-act="sheet-close" aria-hidden="true" style="background:rgba(0,0,0,.3)"></div><div class="alert" role="alertdialog" aria-modal="true" aria-labelledby="al-t" aria-describedby="al-p"><div class="ab"><h2 id="al-t">${esc(sheet.title)}</h2><p id="al-p">${esc(sheet.msg)}</p></div><div class="ac"><button data-act="sheet-close">Abbrechen</button><button data-act="alert-ok" class="${sheet.danger ? 'danger' : ''}">${esc(sheet.ok)}</button></div></div>`;
    } else {
      root.innerHTML = `<div class="scrim" data-act="sheet-close" aria-hidden="true"></div><div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sh-t">
        <div class="sheet-h"><div class="l"><button data-act="sheet-close">Abbrechen</button></div><h2 id="sh-t">${esc(sheet.title)}</h2><div class="r">${sheet.ok ? `<button data-act="sheet-ok" ${sheet.okDisabled && sheet.okDisabled(sheet) ? 'disabled style="opacity:.35"' : ''}>${esc(sheet.ok)}</button>` : ''}</div></div>
        <div class="sheet-b">${sheet.body(sheet)}</div></div>`;
      const nb = root.querySelector('.sheet-b'); if (nb && !first) nb.scrollTop = y;
    }
    if (first) { const f = root.querySelector(sheet.alert ? '.ac button:last-child' : '.sheet-h button'); f && f.focus(); }
  }
  function closeSheet() { sheet = null; renderSheet(); document.body.classList.remove('modal-open'); if (opener && document.contains(opener)) opener.focus(); }
  const confirmAlert = (title, msg, ok, onOk, danger = false) => openSheet({ alert: true, title, msg, ok, onOk, danger });
  /* Show errors returned by a command and focus the first invalid field. */
  function showErrors(errors) {
    sheet.errors = errors; renderSheet();
    const f = root.querySelector('[aria-invalid="true"]') || root.querySelector('.sheet .err');
    if (f) { f.scrollIntoView?.({ block: 'center', behavior: 'smooth' }); if (f.matches('input,select,textarea')) f.focus({ preventScroll: true }); }
    toast(Object.values(errors).length > 1 ? 'Bitte markierte Felder ausfüllen' : Object.values(errors)[0]);
  }
  const errMsg = (s, k) => s.errors[k] ? `<p class="err" id="err-${k}" role="alert">${esc(s.errors[k])}</p>` : '';
  /* Marks a field as the one an error key belongs to; while the error stands it is highlighted. */
  const inv = (s, k) => `data-err="${k}"` + (s.errors[k] ? ` aria-invalid="true" aria-describedby="err-${k}"` : '');
  /* Typing into a highlighted field clears its error right away. */
  function clearErr(t) {
    const k = t.dataset.err; if (!k || !sheet?.errors[k]) return;
    delete sheet.errors[k];
    root.querySelectorAll(`[data-err="${k}"]`).forEach(el => { el.removeAttribute('aria-invalid'); el.removeAttribute('aria-describedby'); });
    root.querySelector('#err-' + k)?.remove();
  }
  document.addEventListener('keydown', ev => {
    if (ev.key === 'Escape' && sheet) { ev.preventDefault(); ACT['sheet-close'](); }
    if (ev.key === 'Enter' && ev.target.id === 'f-dnew') { ev.preventDefault(); ACT['f-new-detail'](); }
    if (ev.key === 'Tab' && sheet) { // simple focus trap
      const f = [...root.querySelectorAll('button:not([disabled]),input,select,textarea,a[href],summary')]; if (!f.length) return;
      const a = f[0], z = f[f.length - 1];
      if (ev.shiftKey && document.activeElement === a) { ev.preventDefault(); z.focus(); } else if (!ev.shiftKey && document.activeElement === z) { ev.preventDefault(); a.focus(); }
    }
  });
  const getPath = (o, p) => p.split('.').reduce((a, k) => a[k], o);
  function setPath(obj, path, val) { const p = path.split('.'); let o = obj; while (p.length > 1) o = o[p.shift()]; o[p[0]] = val; }

  /* ───────── Termin form ─────────
     The form keeps its own editing state and hands termine.save() a plain TerminDraft. */
  let tmp = 1;
  const blankDate = () => ({ key: 'n' + (tmp++), date: '', start: '', end: '' });
  function eventSheet(e, venueId = '') {
    const gs = myGroups(), vg = venueId && gs.find(g => (V(venueId)?.groupIds || []).includes(g.id));
    const groupId = e ? e.groupId : ((vg && vg.id) || (gs.find(g => g.id === S.ui.group) || gs[0])?.id);
    const draft = e
      ? { id: e.id, status: e.status, confirmedDateId: e.confirmedDateId, groupId, title: e.title, pointPerson: e.pointPerson, deadline: e.deadline, confirmBy: e.confirmBy, venueId: e.venueId, notes: e.notes, details: [...e.details],
          dates: e.dates.map(d => ({ key: d.id, id: d.id, date: d.date, start: d.start, end: d.end })) }
      : { groupId, title: '', pointPerson: S.me, deadline: '', confirmBy: '', venueId, notes: '', details: [], dates: [blankDate()] };
    draft.nv = { name: '', address: '', contacts: [], place: null }; draft.dnew = '';
    const snap = JSON.stringify(draft);
    openSheet({ title: e ? 'Termin bearbeiten' : 'Neuer Termin', ok: e ? 'Speichern' : 'Anlegen', draft, body: formBody, onOk: saveForm, dirty: s => JSON.stringify(s.draft) !== snap });
  }
  const toTerminDraft = f => ({
    id: f.id, groupId: f.groupId, title: f.title, pointPerson: f.pointPerson, deadline: f.deadline, confirmBy: f.confirmBy, notes: f.notes, details: f.details,
    options: f.dates.map(d => ({ id: d.id, date: d.date, start: d.start, end: d.end })),
    venue: f.venueId === '__new' ? { new: f.nv } : f.venueId ? { id: f.venueId } : null,
  });
  function formBody(s) {
    const f = s.draft, conf = f.status === 'confirmed';
    const members = (G(f.groupId)?.members || []).map(M).filter(m => m && !m.removed);
    if (!members.some(m => m.id === f.pointPerson)) f.pointPerson = members.some(m => m.id === S.me) ? S.me : members[0]?.id;
    const opt = members.map(m => `<option value="${m.id}" ${m.id === f.pointPerson ? 'selected' : ''}>${esc(m.name)}</option>`).join('');
    const gsel = myGroups().length > 1 ? `<div class="field"><label for="f-group">Gruppe</label><select id="f-group" data-bind="groupId" data-rerender>${myGroups().map(g => `<option value="${g.id}" ${g.id === f.groupId ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select></div>` : '';
    const dates = f.dates.map((d, i) => {
      if (conf && d.id && d.id !== f.confirmedDateId) return '';
      return `<div class="date-edit"><div class="top"><label style="flex:1;flex-direction:column">${conf ? (d.id ? 'Bestätigter Termin' : 'Neue Option') : 'Option ' + (i + 1)}<input type="date" value="${d.date}" data-bind="dates.${i}.date" aria-label="Datum ${conf ? '' : 'Option ' + (i + 1)}" ${i === 0 ? inv(s, 'dates') : ''}></label>
        ${(!conf && f.dates.length > 1) || (conf && !d.id) ? `<button type="button" class="rm" data-act="f-rm-date" data-i="${i}" aria-label="Option ${i + 1} entfernen">${IC.minusC}</button>` : ''}</div>
        <div class="times"><label>Beginn<input type="time" value="${d.start}" data-bind="dates.${i}.start"></label><label>Ende<input type="time" value="${d.end}" data-bind="dates.${i}.end"></label></div></div>`;
    }).join('');
    const venues = access.venuesFor(f.groupId).concat(f.venueId && f.venueId !== '__new' && !access.venuesFor(f.groupId).some(v => v.id === f.venueId) ? [V(f.venueId)] : []);
    const vopts = `<option value="">Noch offen</option>` + venues.filter(Boolean).sort((a, b) => a.name.localeCompare(b.name, 'de')).map(v => `<option value="${v.id}" ${v.id === f.venueId ? 'selected' : ''}>${esc(v.name)}</option>`).join('') + `<option value="__new" ${f.venueId === '__new' ? 'selected' : ''}>Neue Venue…</option>`;
    const cv = f.venueId && f.venueId !== '__new' ? V(f.venueId) : null;
    const venueBlock = f.venueId === '__new'
      ? `<div class="field"><label for="f-nvname">Name</label><input id="f-nvname" value="${esc(f.nv.name)}" data-bind="nv.name" autocomplete="off" placeholder="z. B. Kellerbühne…" data-suggest="poi" data-name-path="nv.name" data-addr-path="nv.address" data-place-path="nv.place" aria-autocomplete="list" aria-controls="sg-f-nvname" aria-expanded="false" ${inv(s, 'venue')}></div><div class="suggest" id="sg-f-nvname" role="listbox" aria-label="Vorschläge" hidden></div>
         <div class="field col"><label for="f-nvaddr">Adresse</label><textarea id="f-nvaddr" class="addr" rows="2" data-bind="nv.address" autocomplete="off" placeholder="Straße, PLZ Ort…" data-suggest="addr" data-name-path="nv.name" data-addr-path="nv.address" data-place-path="nv.place" aria-autocomplete="list" aria-controls="sg-f-nvaddr" aria-expanded="false">${esc(f.nv.address)}</textarea><p class="addr-hint" id="ph-f-nvaddr" ${placeOk(f.nv.place, f.nv.address) ? '' : 'hidden'}>${IC.pin}Position gespeichert</p></div><div class="suggest" id="sg-f-nvaddr" role="listbox" aria-label="Vorschläge" hidden></div>
         ${contactEditor(f.nv.contacts, 'nv.contacts')}`
      : cv ? `<div class="vsum">${esc(cv.address || 'Keine Adresse')}<br>${cv.contacts.length} ${cv.contacts.length === 1 ? 'Kontakt' : 'Kontakte'}</div>` : '';
    return `<div class="sec"><div class="group">${gsel}
        <div class="field"><label for="f-title">Titel</label><input id="f-title" value="${esc(f.title)}" data-bind="title" autocomplete="off" placeholder="z. B. Clubnacht…" ${inv(s, 'title')}></div>
        <div class="field"><label for="f-pp">Ansprechperson</label><select id="f-pp" data-bind="pointPerson">${opt}</select></div>
      </div>${errMsg(s, 'title')}${errMsg(s, 'group')}${errMsg(s, 'pointPerson')}</div>
      ${showPicker(s)}
      <div class="sec"><h3 class="sec-h" style="font-size:17px">${conf ? 'Termin' : 'Optionen'}</h3><div class="group">${dates}
        <button type="button" class="add" data-act="f-add-date">${IC.plus}<span>${conf ? 'Neue Option' : 'Option hinzufügen'}</span></button></div>
        ${conf ? '<p class="sec-foot">Setzt den Termin zurück auf Entwurf.</p>' : ''}
        ${errMsg(s, 'dates')}</div>
      <div class="sec"><h3 class="sec-h" style="font-size:17px">Fristen</h3><div class="group">
        <div class="field"><label for="f-dl">Antwort bis</label><input id="f-dl" type="date" value="${f.deadline}" data-bind="deadline"></div>
        ${conf ? '' : `<div class="field"><label for="f-cb">Venue-Zusage bis</label><input id="f-cb" type="date" value="${f.confirmBy}" data-bind="confirmBy"></div>`}
      </div></div>
      <div class="sec"><h3 class="sec-h" style="font-size:17px">Venue</h3><div class="group">
        <div class="field"><label for="f-venue">Venue</label><select id="f-venue" data-bind="venueId" data-rerender>${vopts}</select></div>
        ${venueBlock}</div>${errMsg(s, 'venue')}
  </div>
      <div class="sec"><h3 class="sec-h" style="font-size:17px">Notizen</h3><div class="group"><div class="field col"><label for="f-notes" class="sr">Notizen</label><textarea id="f-notes" data-bind="notes" placeholder="Notizen…">${esc(f.notes)}</textarea></div></div></div>`;
  }
  /* Tap tags on and off; "Neu" creates a tag of the Gruppe right away and picks it. */
  function showPicker(s) {
    const f = s.draft, opts = access.detailsFor(f.groupId);
    const kept = f.details.map(D).filter(d => d && d.archived && d.groupId === f.groupId); // archived but still on this Termin
    const chip = d => `<button type="button" class="chip" data-act="f-toggle-detail" data-d="${d.id}" aria-pressed="${f.details.includes(d.id)}">${esc(d.name)}</button>`;
    return `<div class="sec"><h3 class="sec-h" style="font-size:17px">Show</h3><div class="group">
        ${opts.length || kept.length ? `<div class="dpick" role="group" aria-label="Show-Details" ${inv(s, 'details')}>${[...opts, ...kept].map(chip).join('')}</div>` : ''}
        <div class="field"><label for="f-dnew" class="sr">Neues Show-Detail</label><input id="f-dnew" data-bind="dnew" value="${esc(f.dnew)}" autocomplete="off" enterkeyhint="done" placeholder="Neues Detail, z. B. Feuershow…" style="text-align:left" ${inv(s, 'dnew')}><button type="button" class="linkcell" data-act="f-new-detail">Hinzufügen</button></div>
      </div>${errMsg(s, 'details')}${errMsg(s, 'dnew')}</div>`;
  }
  function contactEditor(list, path) {
    return list.map((c, i) => `<div class="contact-edit"><label class="full">Name<input value="${esc(c.name)}" data-bind="${path}.${i}.name" autocomplete="off" placeholder="z. B. Katrin Vogel…"></label><button type="button" class="rm" data-act="f-rm-contact" data-path="${path}" data-i="${i}" aria-label="Kontakt ${i + 1} entfernen" style="grid-row:span 2">${IC.minusC}</button>
        <label>Rolle<input value="${esc(c.role)}" data-bind="${path}.${i}.role" autocomplete="off" placeholder="Booking…"></label><label>Telefon<input type="tel" inputmode="tel" value="${esc(c.phone)}" data-bind="${path}.${i}.phone" autocomplete="off" placeholder="+49 151…"></label></div>`).join('')
      + `<button type="button" class="add" data-act="f-add-contact" data-path="${path}">${IC.plus}<span>Kontakt hinzufügen</span></button>`;
  }
  function saveForm(s) {
    const res = run(() => termine.save(toTerminDraft(s.draft)));
    if (!res) return;
    if (res.errors) return showErrors(res.errors);
    closeSheet();
    if (res.created) { location.hash = '#/event/' + res.id; toast('Entwurf angelegt'); }
    else { rerender(); toast(res.changes ? 'Änderungen gespeichert' : 'Keine Änderungen'); }
  }

  /* ───────── Address suggestions (via places) ───────── */
  let sgTimer, sgAbort;
  const sgItems = {};
  /* A saved position counts while the address text is the one it was picked for (same rule as the domain). */
  const placeOk = (place, address) => !!place && place.address.trim() === (address || '').trim();
  function hideSuggest(input) { const box = document.getElementById('sg-' + input.id); if (box) box.hidden = true; input.setAttribute('aria-expanded', 'false'); }
  function suggest(input) {
    clearTimeout(sgTimer);
    const q = input.value.trim();
    if (q.length < 3) return hideSuggest(input);
    sgTimer = setTimeout(async () => {
      sgAbort?.abort(); sgAbort = new AbortController();
      try {
        const items = await places.suggest(q, sgAbort.signal);
        const box = document.getElementById('sg-' + input.id);
        if (!box || document.activeElement !== input) return;
        if (!items.length) return hideSuggest(input);
        sgItems[input.id] = items;
        box.innerHTML = items.map((x, i) => `<button type="button" role="option" data-act="pick-suggest" data-input="${input.id}" data-i="${i}">${IC.pin}${input.dataset.suggest === 'poi' && x.name ? `<span class="sn">${esc(x.name)}</span><span class="sa">${esc(x.address)}</span>` : `<span class="sn" style="font-weight:500">${esc(x.address)}</span>${x.name ? `<span class="sa">${esc(x.name)}</span>` : ''}`}</button>`).join('')
          + '<div class="sg-attr">Vorschläge: © OpenStreetMap-Mitwirkende</div>';
        box.hidden = false; input.setAttribute('aria-expanded', 'true');
      } catch { /* offline or aborted: just no suggestions */ }
    }, 250);
  }
  function pickSuggestion(d) {
    const input = document.getElementById(d.input), x = sgItems[d.input]?.[+d.i]; if (!input || !x || !sheet?.draft) return;
    const fill = (path, val) => { setPath(sheet.draft, path, val); const el = root.querySelector(`[data-bind="${path}"]`); if (el) el.value = val; };
    if (input.dataset.suggest === 'poi' && x.name) fill(input.dataset.namePath, x.name);
    fill(input.dataset.addrPath, x.address);
    setPath(sheet.draft, input.dataset.placePath, x.place); // keep the map position, not just the text
    syncPlaceHint(input.dataset.addrPath);
    hideSuggest(input);
    const addrEl = root.querySelector(`[data-bind="${input.dataset.addrPath}"]`); (addrEl || input).focus();
    if (addrEl) hideSuggest(addrEl);
  }
  /* Shows "Position gespeichert" only while the address still matches the picked suggestion. */
  function syncPlaceHint(addrPath) {
    const el = root.querySelector(`[data-bind="${addrPath}"]`); if (!el || !sheet?.draft) return;
    const hint = root.querySelector('#ph-' + el.id); if (hint) hint.hidden = !placeOk(getPath(sheet.draft, el.dataset.placePath), el.value);
  }
  document.addEventListener('focusout', ev => { const t = ev.target; if (t.dataset && t.dataset.suggest) setTimeout(() => { if (!root.contains(document.activeElement) || !document.activeElement.closest('#sg-' + t.id)) hideSuggest(t); }, 150); });

  /* ───────── Guests ───────── */
  function guestSheet(e) {
    const saved = () => G(e.groupId).guests.map(M).filter(m => m && !m.removed && !E(e.id).guests.includes(m.id));
    openSheet({ title: 'Gast einladen', ok: 'Einladen', draft: { name: '', email: '' }, onOk: s => {
      const res = run(() => termine.invite(e.id, s.draft)); if (!res) return;
      if (res.errors) return showErrors(res.errors);
      closeSheet(); rerender(); toast(`${res.member.name.split(' ')[0]} eingeladen`);
    }, body: s => `${saved().length ? `<div class="sec"><h3 class="sec-h" style="font-size:17px">Bisherige Gäste</h3><div class="group">${saved().map(m => `<button class="cell pick" data-act="pick-guest" data-e="${e.id}" data-m="${m.id}">${avatar(m.id, 28)}<span class="grow">${esc(m.name)}</span><span class="linkcell small">Einladen</span></button>`).join('')}</div></div>` : ''}
      <div class="sec"><h3 class="sec-h" style="font-size:17px">Neuer Gast</h3><div class="group">
        <div class="field"><label for="gs-name">Name</label><input id="gs-name" data-bind="name" autocomplete="off" placeholder="Kim Brandt…" value="${esc(s.draft.name)}" ${inv(s, 'name')}></div>
        <div class="field"><label for="gs-mail">E-Mail</label><input id="gs-mail" data-bind="email" type="email" inputmode="email" autocomplete="off" spellcheck="false" autocapitalize="off" placeholder="kim@beispiel.de…" value="${esc(s.draft.email)}" ${inv(s, 'email')}></div>
      </div>${errMsg(s, 'name')}${errMsg(s, 'email')}<p class="sec-foot">Sieht nur diesen Termin und seine Venue.</p></div>` });
  }

  /* ───────── Venue form ───────── */
  function venueSheet(v) {
    const draft = v ? { id: v.id, name: v.name, address: v.address, contacts: v.contacts.map(c => ({ ...c })), notes: v.notes, place: v.place || null }
      : { name: '', address: '', contacts: [], notes: '', groupId: (myGroups().find(g => g.id === S.ui.group) || myGroups()[0])?.id };
    const snap = JSON.stringify(draft);
    openSheet({ title: v ? 'Venue bearbeiten' : 'Neue Venue', ok: v ? 'Speichern' : 'Anlegen', draft, onOk: saveVenue, dirty: s => JSON.stringify(s.draft) !== snap, body: s => `
      <div class="sec"><div class="group">${!s.draft.id && myGroups().length > 1 ? `<div class="field"><label for="v-group">Gruppe</label><select id="v-group" data-bind="groupId">${myGroups().map(g => `<option value="${g.id}" ${g.id === s.draft.groupId ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select></div>` : ''}
        <div class="field"><label for="v-name">Name</label><input id="v-name" value="${esc(s.draft.name)}" data-bind="name" autocomplete="off" placeholder="z. B. Kellerbühne…" data-suggest="poi" data-name-path="name" data-addr-path="address" data-place-path="place" aria-autocomplete="list" aria-controls="sg-v-name" aria-expanded="false" ${inv(s, 'name')}></div><div class="suggest" id="sg-v-name" role="listbox" aria-label="Vorschläge" hidden></div>
        <div class="field col"><label for="v-addr">Adresse</label><textarea id="v-addr" class="addr" rows="2" data-bind="address" autocomplete="off" placeholder="Straße, PLZ Ort…" data-suggest="addr" data-name-path="name" data-addr-path="address" data-place-path="place" aria-autocomplete="list" aria-controls="sg-v-addr" aria-expanded="false">${esc(s.draft.address)}</textarea><p class="addr-hint" id="ph-v-addr" ${placeOk(s.draft.place, s.draft.address) ? '' : 'hidden'}>${IC.pin}Position gespeichert</p></div><div class="suggest" id="sg-v-addr" role="listbox" aria-label="Vorschläge" hidden></div>
      </div>${errMsg(s, 'name')}</div>
      <div class="sec"><h3 class="sec-h" style="font-size:17px">Kontakte</h3><div class="group">${contactEditor(s.draft.contacts, 'contacts')}</div></div>
      <div class="sec"><h3 class="sec-h" style="font-size:17px">Infos</h3><div class="group"><div class="field col"><label for="v-notes" class="sr">Venue-Infos</label><textarea id="v-notes" data-bind="notes" placeholder="Laden, Parken, Backline…">${esc(s.draft.notes)}</textarea></div></div>
  </div>` });
  }
  function saveVenue(s) {
    const res = run(() => org.saveVenue(s.draft)); if (!res) return;
    if (res.errors) return showErrors(res.errors);
    closeSheet();
    if (!s.draft.id) { location.hash = '#/venue/' + res.venue.id; toast('Venue angelegt'); } else { rerender(); toast('Venue gespeichert'); }
  }

  /* ───────── Show-Detail form ───────── */
  function detailSheet(d, groupId) {
    const draft = d ? { id: d.id, name: d.name } : { name: '', groupId }, snap = JSON.stringify(draft);
    openSheet({ title: d ? 'Show-Detail' : 'Neues Show-Detail', ok: d ? 'Speichern' : 'Anlegen', draft, dirty: s => JSON.stringify(s.draft) !== snap,
      onOk: s => {
        const before = store.details().length, res = run(() => org.saveDetail(s.draft)); if (!res) return;
        if (res.errors) return showErrors(res.errors);
        closeSheet(); rerender();
        toast(d ? 'Gespeichert' : store.details().length > before ? `„${res.detail.name}“ angelegt` : `„${res.detail.name}“ gibt es schon`);
      },
      body: s => `<div class="sec"><div class="group"><div class="field"><label for="sd-name">Name</label><input id="sd-name" data-bind="name" autocomplete="off" placeholder="z. B. Feuershow…" value="${esc(s.draft.name)}" ${inv(s, 'name')}></div></div>${errMsg(s, 'name')}
        ${d ? '<p class="sec-foot">Umbenennen ändert es bei allen Terminen.</p>' : ''}</div>
        ${d && !d.archived ? `<div class="sec"><div class="group"><button class="cell act-cell danger" data-act="archive-detail">Archivieren</button></div></div>` : ''}` });
  }

  /* ───────── Blocker form + conflict resolution ───────── */
  function blockerSheet(iso = '') {
    openSheet({ kind: 'blocker', title: 'Neuer Blocker', ok: 'Weiter', draft: { from: iso, to: iso, reason: 'Nicht verfügbar', step: 1, conflicts: [], autos: [] },
      body: blockerBody, onOk: blockerNext, okDisabled: s => s.draft.step === 2 && s.draft.conflicts.some(c => !c.choice) });
  }
  function blockerBody(s) {
    const b = s.draft;
    if (b.step === 1) return `<div class="sec"><div class="group">
        <div class="field"><label for="b-from">Von</label><input id="b-from" type="date" value="${b.from}" data-bind="from" min="${today()}" ${inv(s, 'from')}></div>
        <div class="field"><label for="b-to">Bis</label><input id="b-to" type="date" value="${b.to}" data-bind="to" min="${b.from || today()}" ${inv(s, 'to')}></div>
        <div class="field"><label for="b-reason">Grund</label><input id="b-reason" value="${esc(b.reason)}" data-bind="reason" autocomplete="off" placeholder="Nicht verfügbar…"></div>
      </div>${errMsg(s, 'from')}${errMsg(s, 'to')}<p class="sec-foot">Ganztägig, für alle sichtbar.</p></div>`;
    return `${b.conflicts.length ? `<div class="callout warn" style="margin-top:4px">${IC.alert}<div>Hier hast du schon zugesagt.</div></div>
      <div class="sec"><h3 class="sec-h" style="font-size:17px">Konflikte</h3><div class="group">
      ${b.conflicts.map((c, i) => `<div class="conf"><div class="ct">${esc(c.e.title)}</div><div class="small muted">${esc(medDate(c.d.date))}, „Ja“</div>
        <div class="seg2" role="group" aria-label="Entscheidung für ${esc(c.e.title)}"><button class="no" aria-pressed="${c.choice === 'no'}" data-act="b-choice" data-i="${i}" data-v="no">Absagen</button><button class="keep" aria-pressed="${c.choice === 'keep'}" data-act="b-choice" data-i="${i}" data-v="keep">Trotzdem dabei</button></div></div>`).join('')}
      </div></div>` : ''}
      ${b.autos.length ? `<div class="sec"><h3 class="sec-h" style="font-size:17px">Wird abgesagt</h3><div class="group">${b.autos.map(a => `<div class="cell"><span class="grow"><span style="display:block" class="trunc">${esc(a.e.title)}</span><span class="small muted">${esc(medDate(a.d.date))}</span></span></div>`).join('')}</div></div>` : ''}`;
  }
  function blockerNext(s) {
    const b = s.draft;
    if (b.step === 1) {
      const p = termine.previewBlocker(b.from, b.to);
      if (p.errors) return showErrors(p.errors);
      Object.assign(b, { to: p.to, conflicts: p.conflicts.map(x => ({ ...x, choice: '' })), autos: p.autos });
      if (b.conflicts.length || b.autos.length) { b.step = 2; s.errors = {}; s.ok = 'Speichern'; return renderSheet(); }
    }
    const decisions = Object.fromEntries(b.conflicts.map(c => [`${c.e.id}:${c.d.id}`, c.choice]));
    const res = run(() => termine.addBlocker({ from: b.from, to: b.to, reason: b.reason }, decisions)); if (!res) return;
    if (res.errors) return showErrors(res.errors);
    closeSheet(); rerender();
    toast(res.declined ? `Blocker gespeichert, ${res.declined} ${res.declined === 1 ? 'Absage' : 'Absagen'}` : 'Blocker gespeichert');
  }

  /* ───────── Actions ───────── */
  const ACT = {
    'viewas': () => { if (S.device) S.device.pushState().then(p => { S.push = p; if (sheet) renderSheet(); }).catch(() => {}); ACT['profile'](); },
    'push-on': () => { S.device.enablePush().then(p => { S.push = p; toast(p === 'on' ? 'Mitteilungen sind an' : 'Mitteilungen sind nicht erlaubt'); }).catch(() => toast('Mitteilungen konnten nicht eingeschaltet werden')).finally(() => sheet && renderSheet()); },
    'push-off': () => { S.device.disablePush().then(p => { S.push = p; toast('Mitteilungen sind aus'); }).catch(() => {}).finally(() => sheet && renderSheet()); },
    'profile': () => openSheet({ title: me().name, body: () => `<div class="sec"><h3 class="sec-h" style="font-size:17px">Darstellung</h3><div class="seg theme" role="group" aria-label="Darstellung">${[['system', 'System'], ['light', 'Hell'], ['dark', 'Dunkel']].map(([k, l]) => `<button data-act="set-theme" data-t="${k}" aria-pressed="${S.theme === k}">${l}</button>`).join('')}</div></div>
        ${S.device ? `<div class="sec"><h3 class="sec-h" style="font-size:17px">Mitteilungen</h3><div class="group"><div class="notes">${esc(PUSH_TEXT[S.push || 'off'])}</div></div>
          ${S.push === 'on' ? '<button class="btn tinted block" data-act="push-off">Mitteilungen ausschalten</button>' : S.push === 'off' ? '<button class="btn primary block" data-act="push-on">Mitteilungen einschalten</button>' : ''}</div>` : ''}
        ${S.demo ? `<div class="sec"><h3 class="sec-h" style="font-size:17px">Ansicht als… <span class="aside">nur in der Demo</span></h3><div class="group">${store.members().filter(m => !m.removed).map(m => `<button class="cell pick" data-act="pick-user" data-m="${m.id}" aria-pressed="${m.id === S.me}">${avatar(m.id, 32)}<span class="grow">${esc(m.name)} ${m.superAdmin ? '<span class="badge acc">Super-Admin</span>' : m.guest ? '<span class="badge">Gast</span>' : store.groups().filter(g => g.admins.includes(m.id)).map(g => `<span class="badge">Admin ${esc(g.name)}</span>`).join(' ')}</span>${m.id === S.me ? `<span style="color:var(--accent)" aria-hidden="true">✓</span>` : ''}</button>`).join('')}</div></div>` : ''}
        <div class="sec"><div class="group">${S.demo ? '<button class="cell act-cell" data-act="demo-push">Push-Mitteilung simulieren</button>' : ''}<button class="cell act-cell danger" data-act="logout">Abmelden</button></div></div>` }),
    'pick-user': d => { S.me = d.m; S.ui.group = ''; S.ui.detail = ''; closeSheet(); const { v, id } = parse(); if (v === 'list') history.replaceState(null, '', listHref()); if ((v === 'event' && E(id) && !can('event.see', E(id))) || (v === 'venue' && V(id) && !can('venue.see', V(id)))) location.hash = '#/list'; rerender(); toast(`Ansicht: ${first(d.m)}`); },
    'set-filter': d => { S.ui.filter = S.ui.filter === d.f ? 'all' : d.f; history.replaceState(null, '', listHref()); rerender(); },
    'set-detail': d => { S.ui.detail = S.ui.detail === d.d ? '' : d.d; history.replaceState(null, '', listHref()); rerender(); },
    'venues-tab': d => { S.ui.venuesTab = d.t; rerender(); },
    'new-detail': d => detailSheet(null, d.g),
    'edit-detail': d => detailSheet(D(d.d)),
    'restore-detail': d => { run(() => org.setDetailArchived(d.d, false)); rerender(); toast(`„${D(d.d)?.name}“ ist wieder wählbar`); },
    'archive-detail': () => { const id = sheet.draft.id; closeSheet(); confirmAlert(`„${D(id)?.name}“ archivieren?`, 'Bleibt bei bestehenden Terminen sichtbar, lässt sich aber nicht mehr auswählen.', 'Archivieren', () => { run(() => org.setDetailArchived(id, true)); rerender(); toast('Archiviert'); }); },
    'f-toggle-detail': d => { const l = sheet.draft.details, i = l.indexOf(d.d); if (i < 0) l.push(d.d); else l.splice(i, 1); delete sheet.errors.details; renderSheet(); root.querySelector(`[data-act="f-toggle-detail"][data-d="${d.d}"]`)?.focus(); },
    'f-new-detail': () => {
      const f = sheet.draft, res = run(() => org.saveDetail({ groupId: f.groupId, name: f.dnew })); if (!res) return;
      if (res.errors) return showErrors({ ...sheet.errors, dnew: res.errors.name });
      if (!f.details.includes(res.detail.id)) f.details.push(res.detail.id);
      f.dnew = ''; delete sheet.errors.details; renderSheet(); root.querySelector('#f-dnew')?.focus();
    },
    'set-group': d => { S.ui.group = S.ui.group === d.g ? '' : d.g; if (S.ui.detail && S.ui.group && D(S.ui.detail)?.groupId !== S.ui.group) S.ui.detail = ''; history.replaceState(null, '', listHref()); rerender(); },
    'pick-suggest': d => pickSuggestion(d),
    'set-theme': d => { applyTheme(d.t); renderSheet(); },
    'new-venue': () => venueSheet(null),
    'edit-venue': d => venueSheet(V(d.v)),
    'demo-push': () => { closeSheet(); setTimeout(demoPush, 300); },
    'open-file': d => {
      // open the tab right away (iOS blocks pop-ups opened after waiting), then point it at the file
      const w = window.open('', '_blank');
      termine.fileUrl(d.e, Number(d.i)).then(url => {
        if (url) { if (w) w.location.href = url; else location.href = url; } else { w?.close(); toast('Diese Datei gibt es nur in der Demo'); }
      }).catch(() => { w?.close(); toast('Datei konnte nicht geöffnet werden'); });
    },
    'logout': () => { closeSheet(); if (S.auth) { S.auth.signOut().finally(() => { location.hash = '#/login'; location.reload(); }); return; } S.loggedIn = false; S.login = { step: 'email', email: '', err: '' }; location.hash = '#/login'; render(); },
    'login-back': () => { S.login = { step: 'email', email: S.login.email, err: '' }; render(); },
    'open-push': d => { hidePush(); location.hash = '#/event/' + d.e; },
    'new-event': d => eventSheet(null, d.v || ''),
    'edit-event': d => eventSheet(E(d.e)),
    'sheet-close': () => {
      if (sheet && sheet.alert && sheet.back) { sheet = sheet.back; renderSheet(true); return; }
      if (sheet && sheet.dirty && sheet.dirty(sheet)) { openSheet({ alert: true, title: 'Änderungen verwerfen?', msg: '', ok: 'Verwerfen', danger: true, onOk: () => {}, back: sheet }); return; }
      closeSheet();
    },
    'sheet-ok': () => sheet.onOk(sheet),
    'alert-ok': () => { const f = sheet.onOk; closeSheet(); f(); },
    'f-add-date': () => { sheet.draft.dates.push(blankDate()); renderSheet(); const ins = root.querySelectorAll('.date-edit input[type=date]'); ins[ins.length - 1]?.focus(); },
    'f-rm-date': d => { sheet.draft.dates.splice(+d.i, 1); renderSheet(); },
    'f-add-contact': d => { getPath(sheet.draft, d.path).push({ name: '', role: '', phone: '' }); renderSheet(); const ins = root.querySelectorAll('.contact-edit input'); ins[ins.length - 3]?.focus(); },
    'f-rm-contact': d => { getPath(sheet.draft, d.path).splice(+d.i, 1); renderSheet(); },
    'answer': d => {
      const res = run(() => termine.answer(d.e, d.d, d.v));
      if (res && res.clashes) {
        const { title, msg } = present.clashDialog(E(d.e).dates.find(x => x.id === d.d), res.clashes);
        return confirmAlert(title, msg, 'Trotzdem Ja', () => { run(() => termine.answer(d.e, d.d, d.v, { force: true })); rerender(); });
      }
      rerender();
    },
    'confirm-date': d => {
      const e = E(d.e), dt = e.dates.find(x => x.id === d.d);
      confirmAlert(`${medDate(dt.date)} bestätigen?`, present.summary(availability.counts(e, dt)), 'Bestätigen', () => { run(() => termine.confirm(e.id, dt.id)); rerender(); toast('Termin bestätigt'); });
    },
    'switch-date': d => {
      const e = E(d.e), dt = e.dates.find(x => x.id === d.d);
      confirmAlert(`Auf ${medDate(dt.date)} wechseln?`, present.summary(availability.counts(e, dt)), 'Wechseln', () => { run(() => termine.move(e.id, dt.id)); rerender(); toast('Termin verschoben'); });
    },
    'share-event': async d => {
      const e = E(d.e), url = `${SHARE_URL}#/event/${e.id}`, when = liveDates(e).map(x => shortDate(x.date)).join(' / ');
      const text = `${e.title} (${when})`;
      if (navigator.share) { try { await navigator.share({ title: e.title, text, url }); } catch {} }
      else { try { await navigator.clipboard.writeText(`${text}\n${url}`); toast('Link kopiert'); } catch { toast(url); } }
    },
    'to-draft': d => confirmAlert('Zurück zu Entwurf?', 'Antworten bleiben erhalten.', 'Zurücksetzen', () => { run(() => termine.toDraft(d.e)); rerender(); toast('Wieder Entwurf'); }),
    'cancel-event': d => confirmAlert('Termin absagen?', 'Lässt sich wiederherstellen.', 'Absagen', () => { run(() => termine.cancel(d.e)); rerender(); toast('Termin abgesagt'); }, true),
    'restore-event': d => { run(() => termine.restore(d.e)); rerender(); toast('Termin wiederhergestellt'); },
    'cal-nav': d => { const [y, m] = S.ui.cal.split('-').map(Number); const nd = new Date(Date.UTC(y, m - 1 + (+d.dir), 1)); S.ui.cal = nd.toISOString().slice(0, 7); rerender(); },
    'cal-sync': () => {
      const confirmed = visibleEvents().filter(e => present.phase(e) === 'confirmed');
      openSheet({ title: 'iPhone-Kalender', body: () => `<div class="sec"><div class="group"><div class="notes">Bestätigte Termine deiner Gruppen erscheinen in deinem Kalender und bleiben aktuell. Blocker werden nicht übertragen.</div></div></div>
        <div class="sec"><button class="btn primary block" data-act="cal-subscribe">${IC.sync}Abonnieren</button><button class="btn tinted block" style="margin-top:8px" data-act="cal-export">${IC.cal}Einmalig exportieren (${confirmed.length})</button>${S.device ? '<button class="btn tinted block" style="margin-top:8px" data-act="cal-copy">Link kopieren (für andere Kalender)</button>' : ''}</div>
        <div class="sec"><p class="hint">Der Link ist persönlich. Teile ihn nicht, sonst sieht jemand anderes deine Termine.</p></div>` });
    },
    'cal-subscribe': () => {
      if (!S.device) { closeSheet(); toast('In der Demo nicht verfügbar'); return; }
      S.device.calendarUrl().then(u => { closeSheet(); location.href = u.webcal; }).catch(() => toast('Kalender-Link konnte nicht erstellt werden'));
    },
    'cal-copy': () => {
      if (!S.device) { toast('In der Demo nicht verfügbar'); return; }
      S.device.calendarUrl().then(u => navigator.clipboard.writeText(u.https)).then(() => toast('Kalender-Link kopiert')).catch(() => toast('Kopieren hat nicht geklappt'));
    },
    'cal-export': () => { closeSheet(); exportIcs(null, visibleEvents().filter(e => present.phase(e) === 'confirmed')); },
    'cal-who': d => { S.ui.calWho = d.w; rerender(); },
    'export-ics': d => exportIcs(E(d.e)),
    'cal-day': d => { S.ui.calDay = d.iso; rerender(); },
    'new-blocker': d => blockerSheet(d.iso || ''),
    'del-blocker': d => { const b = availability.blockersOf(S.me).find(x => x.id === d.b); if (!b) return; confirmAlert('Blocker löschen?', fmt.range(b.from, b.to), 'Löschen', () => { run(() => termine.removeBlocker(d.b)); rerender(); toast('Blocker gelöscht'); }, true); },
    'b-choice': d => { sheet.draft.conflicts[+d.i].choice = d.v; renderSheet(); },
    'copy-invite': async () => { try { await navigator.clipboard.writeText(shareMsg()); toast('Einladung kopiert'); } catch { toast('Kopieren nicht möglich'); } },
    'share-invite': async () => { if (navigator.share) { try { await navigator.share({ title: 'Showtime', text: shareMsg(), url: SHARE_URL }); } catch {} } else { ACT['copy-invite'](); } },
    'toggle-group-admin': d => { const on = run(() => org.toggleAdmin(d.g, d.m)); rerender(); if (on !== null) toast(`${first(d.m)} ist jetzt ${on ? 'Admin' : 'User'} in ${G(d.g).name}`); },
    'remove-from-group': d => { const g = G(d.g), m = M(d.m); confirmAlert(`${m.name} aus ${g.name} entfernen?`, 'Antworten bleiben erhalten.', 'Entfernen', () => { run(() => org.removeFromGroup(g.id, m.id)); rerender(); toast(`${first(m.id)} entfernt`); }, true); },
    'forget-guest': d => { run(() => org.forgetGuest(d.g, d.m)); rerender(); },
    'new-group': () => openSheet({ title: 'Neue Gruppe', ok: 'Anlegen', draft: { name: '' },
      body: s => `<div class="sec"><div class="group"><div class="field"><label for="ng-name">Name</label><input id="ng-name" data-bind="name" autocomplete="off" placeholder="z. B. Trio…" value="${esc(s.draft.name)}" ${inv(s, 'name')}></div></div>${errMsg(s, 'name')}</div>`,
      onOk: s => { const res = run(() => org.createGroup(s.draft.name)); if (!res) return; if (res.errors) return showErrors(res.errors); closeSheet(); location.hash = '#/group/' + res.group.id; toast('Gruppe angelegt'); } }),
    'share-venue': d => { run(() => org.shareVenue(d.v, d.g)); rerender(); toast(`Für ${G(d.g).name} freigegeben`); },
    'uninvite-guest': d => { const m = M(d.m); confirmAlert(`${m.name} ausladen?`, '', 'Ausladen', () => { run(() => termine.uninvite(d.e, d.m)); rerender(); }, true); },
    'invite-guest': d => guestSheet(E(d.e)),
    'pick-guest': d => { const res = run(() => termine.invite(d.e, d.m)); closeSheet(); rerender(); if (res?.member) toast(`${first(res.member.id)} eingeladen`); },
    'remove-member': d => { const m = M(d.m); confirmAlert(`${m.name} entfernen?`, 'Lässt sich rückgängig machen.', 'Entfernen', () => { run(() => org.setRemoved(m.id, true)); rerender(); toast(`${first(m.id)} entfernt`); }, true); },
    'restore-member': d => { run(() => org.setRemoved(d.m, false)); rerender(); toast(`${first(d.m)} ist wieder dabei`); },
  };
  document.addEventListener('click', ev => {
    const t = ev.target.closest('[data-act]'); if (!t || t.disabled) return;
    const f = ACT[t.dataset.act]; if (!f) return;
    ev.preventDefault(); f(t.dataset, t, ev);
  });
  /* One binding scheme: data-bind="path" writes into the open sheet's draft. */
  function bindInput(t) {
    if (!t.dataset.bind || !sheet?.draft) return;
    setPath(sheet.draft, t.dataset.bind, t.value);
    clearErr(t);
    if (sheet.errors[t.dataset.bind]) delete sheet.errors[t.dataset.bind];
    if (sheet.kind === 'blocker' && t.dataset.bind === 'from') { const to = root.querySelector('#b-to'); if (to) { to.min = t.value; if (!sheet.draft.to || sheet.draft.to < t.value) { sheet.draft.to = t.value; to.value = t.value; } } }
  }
  document.addEventListener('input', ev => { bindInput(ev.target); if (ev.target.dataset.suggest) suggest(ev.target); if (ev.target.dataset.suggest === 'addr') syncPlaceHint(ev.target.dataset.bind); });
  document.addEventListener('change', ev => {
    const t = ev.target;
    bindInput(t);
    if (t.dataset.bind === 'groupId' && sheet?.draft?.details) sheet.draft.details = sheet.draft.details.filter(id => D(id)?.groupId === sheet.draft.groupId);
    if ('rerender' in t.dataset && sheet) { renderSheet(); root.querySelector('#' + t.id)?.focus(); }
    if (t.dataset.upload && t.files.length && !S.uploading) {
      const eid = t.dataset.upload, list = [...t.files];
      S.uploading = eid; rerender();
      termine.addFiles(eid, list)
        .then(res => toast(res.errors ? res.errors.files : res.added === 1 ? 'Datei hinzugefügt' : `${res.added} Dateien hinzugefügt`))
        .catch(() => toast('Hochladen hat nicht geklappt'))
        .finally(() => { S.uploading = ''; rerender(); });
    }
  });
  document.addEventListener('toggle', ev => { const t = ev.target; if (t.dataset && t.dataset.toggle) S.ui[t.dataset.toggle] = t.open; }, true);
  document.addEventListener('submit', ev => {
    const f = ev.target.dataset.form; if (!f) return; ev.preventDefault();
    const fd = new FormData(ev.target);
    if (f === 'login-email' && S.auth) {
      if (S.login.busy) return;
      S.login.email = String(fd.get('email') || '').trim().toLowerCase(); S.login.busy = true; render();
      S.auth.requestCode(S.login.email).then(res => {
        S.login.busy = false;
        if (res.errors) S.login.err = res.errors.email; else { S.login.err = ''; S.login.step = 'code'; S.login.email = res.email; }
        render(); setTimeout(() => (document.getElementById('lg-code') || document.getElementById('lg-mail'))?.focus(), 30);
      });
      return;
    }
    if (f === 'login-code' && S.auth) {
      if (S.login.busy) return;
      S.login.busy = true; render();
      S.auth.verify(S.login.email, String(fd.get('code') || '')).then(res => {
        if (res.errors) { S.login.busy = false; S.login.err = res.errors.code; render(); document.getElementById('lg-code')?.focus(); return; }
        location.hash = '#/list'; location.reload();
      });
      return;
    }
    if (f === 'login-email') {
      const res = session.requestCode(String(fd.get('email') || ''));
      S.login.email = String(fd.get('email') || '').trim().toLowerCase();
      if (res.errors) S.login.err = res.errors.email; else { S.login.err = ''; S.login.step = 'code'; S.login.email = res.email; }
      render(); setTimeout(() => (document.getElementById('lg-code') || document.getElementById('lg-mail'))?.focus(), 30);
    }
    if (f === 'login-code') {
      const res = session.verify(S.login.email, String(fd.get('code') || ''));
      if (res.errors) { S.login.err = res.errors.code; render(); document.getElementById('lg-code')?.focus(); return; }
      S.me = res.memberId; S.loggedIn = true; location.hash = '#/list'; render();
      if (S.demo) setTimeout(demoPush, 1800);
    }
    if (f === 'group-add') {
      const gid = ev.target.dataset.g;
      const res = run(() => org.addToGroup(gid, { name: String(fd.get('name') || ''), email: String(fd.get('email') || '') }));
      if (res) { S.allowErr = res.errors ? Object.values(res.errors)[0] : ''; if (res.member) toast(`${res.member.name.split(' ')[0]} ist jetzt in ${G(gid).name}`); }
      rerender();
    }
  });

  function applyTheme(t) {
    S.theme = t;
    const rootEl = document.documentElement;
    if (t === 'system') rootEl.removeAttribute('data-theme'); else rootEl.dataset.theme = t;
    document.querySelectorAll('meta[name="theme-color"]').forEach(m => {
      if (!m.dataset.orig) m.dataset.orig = m.content;
      m.content = t === 'system' ? m.dataset.orig : (t === 'dark' ? '#242A3B' : '#F2F2F7');
    });
    try { localStorage.setItem('showtime-theme', t); } catch {}
  }
  let savedTheme = 'system';
  try { savedTheme = localStorage.getItem('showtime-theme') || 'system'; } catch {}
  applyTheme(savedTheme);

  render();
  /* refresh: re-render unless a sheet is open (used when forecasts arrive). */
  return { render, rerender, toast, refresh: () => { if (!sheet) rerender(); } };
}
