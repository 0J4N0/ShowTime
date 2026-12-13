import { clone } from './rules';
import type { Answer, Blocker, FileRef, Group, HistoryEntry, Id, Member, Notice, ShowDetail, StoredHistory, StoreSeed, Termin, TerminRecord, Venue } from './types';

/* ───────── Storage seam ─────────
   Reads return copies; every write is a named change. Adapters:
   - createMemoryStore: demo + tests
   - createSupabaseStore (src/backend): each change maps to one row write
     (events, options, event_guests, answers, history, blockers, members, groups,
      group_members/admins/guests, venues, venue_groups, show_details, unread).
   Answers hold only explicit choices. Verlauf and Gäste are their own records. */
export interface Store {
  nextId(prefix: string): Id;
  // reads
  members(): Member[]; member(id: Id): Member | null;
  groups(): Group[]; group(id: Id): Group | null;
  venues(): Venue[]; venue(id: Id): Venue | null;
  details(): ShowDetail[]; detail(id: Id): ShowDetail | null;
  events(): Termin[]; event(id: Id): Termin | null;
  blockers(): Blocker[];
  history(eventId: Id): HistoryEntry[];
  answer(eventId: Id, optionId: Id, memberId: Id): Answer | null;
  unread(eventId: Id, memberId: Id): Notice[] | null;
  // writes: Termine
  createEvent(e: TerminRecord): void;
  updateEvent(id: Id, patch: Partial<TerminRecord>): void;
  addGuest(eventId: Id, memberId: Id): void;
  removeGuest(eventId: Id, memberId: Id): void;
  addFile(eventId: Id, file: FileRef): void;
  addHistory(eventId: Id, entry: HistoryEntry): void;
  setAnswer(eventId: Id, optionId: Id, memberId: Id, value: Answer | null): void;
  clearAnswers(eventId: Id, optionId: Id): void;
  markUnread(eventId: Id, memberId: Id, notices: Notice[]): void;
  clearUnread(eventId: Id, memberId: Id): void;
  // writes: Blocker
  addBlocker(b: Blocker): void;
  removeBlocker(id: Id): void;
  // writes: people, groups, venues
  createMember(m: Member): void;
  updateMember(id: Id, patch: Partial<Member>): void;
  createGroup(g: Group): void;
  setGroupList(groupId: Id, list: 'members' | 'admins' | 'guests', memberId: Id, on: boolean): void;
  createVenue(v: Venue): void;
  updateVenue(id: Id, patch: Partial<Venue>): void;
  shareVenue(venueId: Id, groupId: Id): void;
  createDetail(d: ShowDetail): void;
  updateDetail(id: Id, patch: Partial<ShowDetail>): void;
}

export function createMemoryStore(seed: StoreSeed): Store {
  const s = clone(seed) as StoreSeed & { details: ShowDetail[] };
  s.details ||= []; // older seeds have no Show-Details yet
  s.events.forEach(e => { e.details ||= []; });
  const ak = (e: Id, d: Id, m: Id) => `${e}:${d}:${m}`;
  const withGuests = (e: TerminRecord): Termin => ({ ...clone(e), guests: s.eventGuests.filter(g => g.eventId === e.id).map(g => g.memberId) });
  const find = <T extends { id: Id }>(list: T[], id: Id): T => { const x = list.find(y => y.id === id); if (!x) throw new Error(`Nicht gefunden: ${id}`); return x; };
  /* Applies a patch; a key set to undefined removes that field. */
  const patch = <T extends object>(target: T, p: Partial<T>) => {
    for (const [k, v] of Object.entries(p)) { if (v === undefined) delete (target as Record<string, unknown>)[k]; else (target as Record<string, unknown>)[k] = clone(v); }
  };
  let seq = 100;
  return {
    nextId: prefix => prefix + (seq++),
    members: () => clone(s.members), member: id => clone(s.members.find(x => x.id === id) ?? null),
    groups: () => clone(s.groups), group: id => clone(s.groups.find(x => x.id === id) ?? null),
    venues: () => clone(s.venues), venue: id => clone(s.venues.find(x => x.id === id) ?? null),
    details: () => clone(s.details), detail: id => clone(s.details.find(x => x.id === id) ?? null),
    events: () => s.events.map(withGuests),
    event: id => { const e = s.events.find(x => x.id === id); return e ? withGuests(e) : null; },
    blockers: () => clone(s.blockers),
    history: eid => s.history.filter(h => h.eventId === eid).map(({ eventId: _e, ...h }) => clone(h) as HistoryEntry),
    answer: (e, d, m) => s.answers[ak(e, d, m)] || null,
    unread: (e, m) => clone(s.unread[`${e}:${m}`] ?? null),

    createEvent: e => { s.events.push({ ...clone(e), details: clone(e.details || []) }); },
    updateEvent: (id, p) => { patch(find(s.events, id), p); },
    addGuest: (eid, mid) => { if (!s.eventGuests.some(g => g.eventId === eid && g.memberId === mid)) s.eventGuests.push({ eventId: eid, memberId: mid }); },
    removeGuest: (eid, mid) => { s.eventGuests = s.eventGuests.filter(g => !(g.eventId === eid && g.memberId === mid)); },
    addFile: (eid, f) => { find(s.events, eid).files.push(clone(f)); },
    addHistory: (eid, entry) => { s.history.push({ eventId: eid, ...clone(entry) } as StoredHistory); },
    setAnswer: (e, d, m, v) => { if (v) s.answers[ak(e, d, m)] = v; else delete s.answers[ak(e, d, m)]; },
    clearAnswers: (e, d) => Object.keys(s.answers).filter(k => k.startsWith(`${e}:${d}:`)).forEach(k => delete s.answers[k]),
    markUnread: (e, m, notices) => { const k = `${e}:${m}`; s.unread[k] = [...(s.unread[k] || []), ...clone(notices)]; },
    clearUnread: (e, m) => { delete s.unread[`${e}:${m}`]; },

    addBlocker: b => { s.blockers.push(clone(b)); },
    removeBlocker: id => { s.blockers = s.blockers.filter(b => b.id !== id); },

    createMember: m => { s.members.push(clone(m)); },
    updateMember: (id, p) => { patch(find(s.members, id), p); },
    createGroup: g => { s.groups.push(clone(g)); },
    setGroupList: (gid, list, mid, on) => { const g = find(s.groups, gid); g[list] = on ? [...new Set([...g[list], mid])] : g[list].filter(x => x !== mid); },
    createVenue: v => { s.venues.push(clone(v)); },
    updateVenue: (id, p) => { patch(find(s.venues, id), p); },
    shareVenue: (vid, gid) => { const v = find(s.venues, vid); if (!v.groupIds.includes(gid)) v.groupIds.push(gid); },
    createDetail: d => { s.details.push(clone(d)); },
    updateDetail: (id, p) => { patch(find(s.details, id), p); },
  };
}
