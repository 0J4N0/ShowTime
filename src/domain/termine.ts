import type { Access } from './access';
import { fileProblem, type FilesAdapter, type UploadFile } from './files';
import type { Availability, Clash } from './availability';
import type { Org } from './org';
import { guard, isEmail, isLateOn, liveDates, optionOf } from './rules';
import type { Store } from './store';
import type { Answer, ChangedField, Clock, Contact, DateOption, Place, Errors, Failed, HistoryEntry, HistoryEvent, Id, Iso, Member, OptionChange, Termin } from './types';

/** What save() takes. Independent of any form. Options without id are new. */
export interface TerminDraft {
  id?: Id; groupId: Id; title: string; pointPerson?: Id; deadline?: Iso; confirmBy?: Iso; notes?: string;
  options: { id?: Id; date: Iso; start?: string; end?: string }[];
  /** Show-Detail ids of the Gruppe. Left out: unchanged (empty for a new Termin). */
  details?: Id[];
  venue?: { id: Id } | { new: { name: string; address?: string; contacts?: Contact[]; place?: Place | null } } | null;
}

/* ───────── Termine ─────────
   Every change to a Termin. Commands validate input (return { errors }), throw only when Access says no,
   record the Verlauf and mark the Termin unread for the people it concerns. */
export function createTermine({ store, access, availability, org, actor, clock, files }:
  { store: Store; access: Access; availability: Availability; org: Org; actor: () => Id; clock: Clock; files: FilesAdapter }) {
  const record = (eid: Id, ev: HistoryEvent): HistoryEntry => { const entry = { at: clock.now(), by: actor(), ...ev } as HistoryEntry; store.addHistory(eid, entry); return entry; };
  const notify = (e: Termin, entries: HistoryEntry[], except = actor()) => access.participants(e).forEach(m => { if (m.id !== except) store.markUnread(e.id, m.id, entries); });
  const get = (eid: Id): Termin => { const e = store.event(eid); if (!e) throw new Error('Termin nicht gefunden'); return e; };
  const opt = (e: Termin, did: Id | null): DateOption => { const d = optionOf(e, did); if (!d) throw new Error('Option nicht gefunden'); return d; };
  /* Players of a confirmed Auftritt see their other open Options that day flagged (nothing is stored as "Nein"). */
  const flagSameDay = (eid: Id) => {
    const e = get(eid), d = liveDates(e)[0]; if (!d || e.status !== 'confirmed') return;
    access.participants(e).filter(m => store.answer(e.id, d.id, m.id) === 'yes').forEach(m =>
      availability.day(m.id, d.date).open.forEach(({ e: o }) => { if (o.id !== e.id) store.markUnread(o.id, m.id, [{ kind: 'autoBlocked', cause: 'show' }]); }));
  };
  /** The Show-Details a save ends up with: as given (without repeats), or unchanged when left out. */
  const detailsOf = (f: TerminDraft, existing: Termin | null): Id[] => f.details ? [...new Set(f.details)] : existing?.details || [];
  const validate = (f: TerminDraft, existing: Termin | null): Errors | null => {
    const errors: Errors = {};
    const group = f.groupId ? store.group(f.groupId) : null;
    if (!f.title || !f.title.trim()) errors.title = 'Titel fehlt.';
    if (!(f.options || []).some(o => o.date)) errors.dates = 'Datum fehlt.';
    if (!group) errors.group = 'Gruppe fehlt.';
    if (f.venue && 'new' in f.venue && !(f.venue.new.name || '').trim()) errors.venue = 'Name der Venue fehlt.';
    if (group && f.pointPerson && !group.members.includes(f.pointPerson)) errors.pointPerson = 'Ansprechperson gehört nicht zur Gruppe.';
    if (existing && existing.status === 'confirmed' && !f.options.some(o => o.id === existing.confirmedDateId && o.date)) errors.dates = 'Der bestätigte Termin braucht ein Datum.';
    const bad = detailsOf(f, existing).map(id => store.detail(id)).find(d => !d || d.groupId !== f.groupId || (d.archived && !existing?.details.includes(d.id)));
    if (bad !== undefined) errors.details = bad && bad.groupId !== f.groupId ? `„${bad.name}“ gehört zu einer anderen Gruppe.` : bad ? `„${bad.name}“ ist archiviert.` : 'Show-Detail nicht gefunden.';
    return Object.keys(errors).length ? errors : null;
  };

  const api = {
    /** Saves an Antwort. Returns { clashes } instead of saving when "Ja" collides; call again with { force: true }. */
    answer(eid: Id, did: Id, value: Answer, { force = false } = {}): { ok: true } | { clashes: Clash[] } | Failed {
      const e = get(eid), d = optionOf(e, did), who = actor();
      guard(access.can(who, 'event.answer', e) && d && d.date >= clock.today() && e.status !== 'cancelled');
      if (value !== 'yes' && value !== 'no') return { errors: { value: 'Ungültige Antwort.' } };
      if (store.answer(eid, did, who) === value) return { ok: true };
      if (value === 'yes' && !force) { const clashes = availability.clashes(e, d!, who); if (clashes.length) return { clashes }; }
      store.setAnswer(eid, did, who, value);
      record(eid, { kind: 'answered', date: d!.date, value, late: isLateOn(e, clock.today()) });
      if (e.status === 'confirmed' && value === 'yes') flagSameDay(eid);
      return { ok: true };
    },
    confirm(eid: Id, did: Id): void {
      const e = get(eid); guard(access.can(actor(), 'event.edit', e)); const d = opt(e, did);
      store.updateEvent(eid, { status: 'confirmed', confirmedDateId: did });
      notify(e, [record(eid, { kind: 'confirmed', date: d.date })]); flagSameDay(eid);
    },
    move(eid: Id, did: Id): void {
      const e = get(eid); guard(access.can(actor(), 'event.edit', e) && e.status === 'confirmed');
      const from = opt(e, e.confirmedDateId).date, to = opt(e, did).date;
      store.updateEvent(eid, { confirmedDateId: did });
      notify(e, [record(eid, { kind: 'moved', from, to })]); flagSameDay(eid);
    },
    toDraft(eid: Id): void {
      guard(access.can(actor(), 'event.edit', get(eid)));
      store.updateEvent(eid, { status: 'draft', confirmedDateId: null }); record(eid, { kind: 'toDraft' });
    },
    cancel(eid: Id): void {
      const e = get(eid); guard(access.can(actor(), 'event.edit', e) && e.status !== 'cancelled');
      store.updateEvent(eid, { prevStatus: e.status, status: 'cancelled' }); notify(e, [record(eid, { kind: 'cancelled' })]);
    },
    restore(eid: Id): void {
      const e = get(eid); guard(access.can(actor(), 'event.edit', e) && e.status === 'cancelled');
      store.updateEvent(eid, { status: e.prevStatus || 'draft' }); notify(e, [record(eid, { kind: 'restored' })]); flagSameDay(eid);
    },
    /** Create or update from a TerminDraft. Nothing is written when invalid. */
    save(f: TerminDraft): Failed | { id: Id; created: boolean; changes: number } {
      const who = actor(), existing = f.id ? get(f.id) : null;
      guard(existing ? access.can(who, 'event.edit', existing) : access.can(who, 'event.create', f.groupId));
      const errors = validate(f, existing); if (errors) return { errors };
      let venueId = f.venue && 'id' in f.venue ? f.venue.id : '';
      if (f.venue && 'new' in f.venue) {
        const r = org.saveVenue({ ...f.venue.new, notes: '', groupId: f.groupId });
        if ('errors' in r) return { errors: { venue: r.errors.name } };
        venueId = r.venue.id;
      }
      const options: DateOption[] = f.options.filter(o => o.date).map(o => ({ id: o.id || store.nextId('o'), date: o.date, start: o.start || '', end: o.end || '' }));
      const fields = { groupId: f.groupId, title: f.title.trim(), pointPerson: f.pointPerson || who, deadline: f.deadline || '', confirmBy: f.confirmBy || '', venueId, notes: f.notes || '', details: detailsOf(f, existing) };
      if (!existing) {
        const id = store.nextId('e');
        store.createEvent({ id, ...fields, dates: options, status: 'draft', createdBy: who, confirmedDateId: null, files: [] });
        notify(get(id), [record(id, { kind: 'created' })]);
        return { id, created: true, changes: 1 };
      }
      const e = existing, eid = e.id, name = (id: Id) => store.member(id)?.name, entries: HistoryEntry[] = [], loud: HistoryEntry[] = [];
      const ch = (field: ChangedField, from?: string, to?: string, isLoud = false) => { const en = record(eid, { kind: 'changed', field, from, to }); entries.push(en); if (isLoud) loud.push(en); };
      if (e.title !== fields.title) ch('title', e.title, fields.title);
      if ((e.deadline || '') !== fields.deadline) ch('deadline', e.deadline, fields.deadline);
      if ((e.confirmBy || '') !== fields.confirmBy) ch('confirmBy', e.confirmBy, fields.confirmBy);
      if ((e.notes || '') !== fields.notes) ch('notes');
      if (e.pointPerson !== fields.pointPerson) ch('pointPerson', name(e.pointPerson), name(fields.pointPerson));
      if (e.groupId !== fields.groupId) ch('group', store.group(e.groupId)?.name, store.group(fields.groupId)?.name);
      if (e.venueId !== fields.venueId) ch('venue', store.venue(e.venueId)?.name, store.venue(fields.venueId)?.name, true);
      const dname = (id: Id) => store.detail(id)?.name || '?';
      const dAdded = fields.details.filter(id => !e.details.includes(id)).map(dname), dRemoved = e.details.filter(id => !fields.details.includes(id)).map(dname);
      if (dAdded.length || dRemoved.length) { const en = record(eid, { kind: 'detailsChanged', added: dAdded, removed: dRemoved }); entries.push(en); loud.push(en); } // what was sold changed
      const optEntry = (ev: HistoryEvent) => { const en = record(eid, ev); entries.push(en); loud.push(en); };
      e.dates.filter(o => !options.some(d => d.id === o.id)).forEach(o => { optEntry({ kind: 'optionRemoved', date: o.date }); store.clearAnswers(eid, o.id); });
      options.forEach(d => {
        const o = e.dates.find(x => x.id === d.id); if (!o) return;
        const parts: OptionChange[] = (['date', 'start', 'end'] as const).filter(k => (o[k] || '') !== (d[k] || '')).map(k => ({ field: k, from: o[k], to: d[k] }));
        if (!parts.length) return;
        if (o.date !== d.date) store.clearAnswers(eid, d.id); // answers were for the old day
        optEntry({ kind: 'optionChanged', date: o.date, parts });
      });
      const added = options.filter(d => !e.dates.some(o => o.id === d.id));
      added.forEach(d => optEntry({ kind: 'optionAdded', date: d.date }));
      const backToDraft = e.status === 'confirmed' && added.length > 0;
      if (backToDraft) entries.push(record(eid, { kind: 'toDraft', newOption: true }));
      store.updateEvent(eid, { ...fields, dates: options, ...(backToDraft ? { status: 'draft' as const, confirmedDateId: null } : {}) });
      if (loud.length) notify(get(eid), loud);
      return { id: eid, created: false, changes: entries.length };
    },
    /** person: a member id, or { name, email } for someone new (becomes a guest). */
    invite(eid: Id, person: Id | { name: string; email: string }): Failed | { member: Member } {
      const e = get(eid); guard(access.can(actor(), 'event.guests', e));
      let m = typeof person === 'string' ? store.member(person) : null;
      if (!m) {
        if (typeof person === 'string') throw new Error('Person nicht gefunden');
        const errors: Errors = {};
        if (!(person.name || '').trim()) errors.name = 'Name fehlt.';
        if (!isEmail(person.email)) errors.email = 'E-Mail fehlt.';
        if (Object.keys(errors).length) return { errors };
        const email = person.email.trim().toLowerCase();
        m = store.members().find(x => x.email === email) || null;
        if (!m) { m = { id: store.nextId('m'), name: person.name.trim(), email, guest: true, hue: Math.floor(Math.random() * 360) }; store.createMember(m); }
      }
      store.addGuest(eid, m.id); store.setGroupList(e.groupId, 'guests', m.id, true);
      store.markUnread(eid, m.id, [record(eid, { kind: 'guestInvited', name: m.name })]);
      return { member: m };
    },
    uninvite(eid: Id, mid: Id): void {
      guard(access.can(actor(), 'event.guests', get(eid)));
      store.removeGuest(eid, mid); record(eid, { kind: 'guestRemoved', name: store.member(mid)?.name || '' });
    },
    /** Uploads PDFs/images (max 20 MB each). Checks all first; uploads one after another. */
    async addFiles(eid: Id, list: UploadFile[]): Promise<Failed | { added: number }> {
      guard(access.can(actor(), 'event.files', get(eid)));
      const problem = list.map(fileProblem).find(Boolean);
      if (problem) return { errors: { files: problem } };
      for (const f of list) {
        const path = await files.upload(eid, f);
        store.addFile(eid, { name: f.name, size: f.size, path }); record(eid, { kind: 'fileAdded', name: f.name });
      }
      return { added: list.length };
    },
    /** A short-lived link to open file number i of a Termin, or null (e.g. demo files). */
    async fileUrl(eid: Id, i: number): Promise<string | null> {
      const e = get(eid); guard(access.can(actor(), 'event.files', e));
      const f = e.files[i]; return f?.path ? files.url(f.path) : null;
    },
    history(eid: Id): HistoryEntry[] { guard(access.can(actor(), 'event.history', get(eid))); return store.history(eid); },
    /** What a new Blocker would touch: Options already answered "Ja" (need a decision) and open ones (become blocked). */
    previewBlocker(from: Iso, to?: Iso): Failed | { from: Iso; to: Iso; conflicts: { e: Termin; d: DateOption }[]; autos: { e: Termin; d: DateOption }[] } {
      if (!from) return { errors: { from: 'Startdatum fehlt.' } };
      const end = to || from;
      if (end < from) return { errors: { to: '„Bis“ liegt vor „Von“.' } };
      const days = availability.range(actor(), from, end);
      return { from, to: end, conflicts: days.flatMap(x => x.yes.map(({ e, d }) => ({ e, d }))), autos: days.flatMap(x => x.open) };
    },
    /** decisions: { 'eventId:optionId': 'no' | 'keep' } for every conflict from previewBlocker. */
    addBlocker({ from, to, reason }: { from: Iso; to?: Iso; reason?: string }, decisions: Record<string, 'no' | 'keep' | ''> = {}): Failed | { declined: number } {
      const p = api.previewBlocker(from, to); if ('errors' in p) return p;
      if (p.conflicts.some(({ e, d }) => !decisions[`${e.id}:${d.id}`])) return { errors: { decisions: 'Entscheide jeden Konflikt.' } };
      const who = actor();
      store.addBlocker({ id: store.nextId('b'), memberId: who, from: p.from, to: p.to, reason: (reason || '').trim() || 'Nicht verfügbar' });
      p.conflicts.forEach(({ e, d }) => {
        const keep = decisions[`${e.id}:${d.id}`] === 'keep';
        if (!keep) store.setAnswer(e.id, d.id, who, 'no');
        record(e.id, { kind: 'blockerDecision', date: d.date, keep });
      });
      p.autos.forEach(({ e }) => store.markUnread(e.id, who, [{ kind: 'autoBlocked', cause: 'blocker' }]));
      return { declined: p.conflicts.filter(({ e, d }) => decisions[`${e.id}:${d.id}`] !== 'keep').length + p.autos.length };
    },
    removeBlocker(id: Id): void {
      const b = store.blockers().find(x => x.id === id); guard(b && access.can(actor(), 'blockers.edit', b));
      store.removeBlocker(id); // nothing to undo: availability is worked out on read
    },
    markRead: (eid: Id) => store.clearUnread(eid, actor()),
  };
  return api;
}
export type Termine = ReturnType<typeof createTermine>;
