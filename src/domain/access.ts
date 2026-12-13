import type { Store } from './store';
import type { Blocker, Group, Id, Member, ShowDetail, Termin, Venue } from './types';

/* ───────── Access ─────────
   Who may see and do what. The database rules in supabase/migrations mirror this. */
export interface ActionThings {
  'event.see': Termin; 'event.create': Id | undefined; 'event.edit': Termin; 'event.answer': Termin;
  'event.files': Termin; 'event.history': Termin; 'event.guests': Termin; 'event.share': Termin;
  'venue.see': Venue; 'venue.create': Id | undefined; 'venue.edit': Venue; 'venue.share': { venue: Venue; group: Group };
  'detail.manage': Id | undefined;
  'calendar.view': undefined; 'blockers.see': Id; 'blockers.edit': Blocker;
  'admin.view': undefined; 'group.manage': Group; 'group.roles': undefined; 'group.create': undefined; 'people.manage': undefined;
}
export type Action = keyof ActionThings;
export type Role = 'super' | 'guest' | 'member';

export function createAccess(store: Store) {
  const M = (id: Id): Member | null => store.member(id);
  const isGuest = (mid: Id) => !!M(mid)?.guest;
  const isSuper = (mid: Id) => !!M(mid)?.superAdmin;
  const groupsOf = (mid: Id): Group[] => isGuest(mid) ? [] : store.groups().filter(g => g.members.includes(mid));
  const adminGroups = (mid: Id): Group[] => isSuper(mid) ? store.groups() : store.groups().filter(g => g.admins.includes(mid));
  const participants = (e: Termin): Member[] => [...new Set([...(store.group(e.groupId)?.members || []), ...e.guests])].map(M).filter((m): m is Member => !!m && !m.removed);
  const isParticipant = (e: Termin, mid: Id) => participants(e).some(m => m.id === mid);
  const canSeeEvent = (mid: Id, e: Termin) => isGuest(mid) ? e.guests.includes(mid) : groupsOf(mid).some(g => g.id === e.groupId);
  const canSeeVenue = (mid: Id, v: Venue) => isGuest(mid) ? store.events().some(e => e.venueId === v.id && canSeeEvent(mid, e)) : v.groupIds.some(gid => groupsOf(mid).some(g => g.id === gid));
  const sharesGroup = (a: Id, b: Id) => groupsOf(a).some(g => g.members.includes(b));
  const member = (mid: Id) => { const m = M(mid); return !!m && !m.guest && !m.removed; };
  const inGroup = (mid: Id, groupId: Id | undefined) => groupId ? groupsOf(mid).some(g => g.id === groupId) : groupsOf(mid).length > 0;

  const RULES: { [A in Action]: (mid: Id, thing: ActionThings[A]) => boolean } = {
    'event.see': (mid, e) => canSeeEvent(mid, e),
    'event.create': (mid, groupId) => member(mid) && inGroup(mid, groupId),
    'event.edit': (mid, e) => member(mid) && canSeeEvent(mid, e),
    'event.answer': (mid, e) => canSeeEvent(mid, e) && isParticipant(e, mid),
    'event.files': (mid, e) => member(mid) && canSeeEvent(mid, e),
    'event.history': (mid, e) => member(mid) && canSeeEvent(mid, e),
    'event.guests': (mid, e) => member(mid) && canSeeEvent(mid, e),
    'event.share': (mid, e) => member(mid) && canSeeEvent(mid, e),
    'venue.see': (mid, v) => canSeeVenue(mid, v),
    'venue.create': (mid, groupId) => member(mid) && inGroup(mid, groupId),
    'venue.edit': (mid, v) => member(mid) && canSeeVenue(mid, v),
    'venue.share': (mid, { venue, group }) => member(mid) && canSeeVenue(mid, venue) && group.members.includes(mid),
    'detail.manage': (mid, groupId) => member(mid) && inGroup(mid, groupId),
    'calendar.view': mid => member(mid),
    'blockers.see': (mid, person) => member(mid) && (mid === person || sharesGroup(mid, person)),
    'blockers.edit': (mid, b) => b.memberId === mid,
    'admin.view': mid => isSuper(mid) || adminGroups(mid).length > 0,
    'group.manage': (mid, g) => isSuper(mid) || g.admins.includes(mid),
    'group.roles': mid => isSuper(mid),
    'group.create': mid => isSuper(mid),
    'people.manage': mid => isSuper(mid),
  };

  return {
    /** May this person do this action (to this thing)? A missing thing (null) is always "no". */
    can<A extends Action>(mid: Id, action: A, thing?: ActionThings[A] | null): boolean {
      if (thing === null) return false;
      return RULES[action](mid, thing as ActionThings[A]);
    },
    /* What a person sees. Every list in the UI comes from here. */
    groupsOf, adminGroups, participants, isParticipant,
    role: (mid: Id): Role => isSuper(mid) ? 'super' : isGuest(mid) ? 'guest' : 'member',
    visibleEvents: (mid: Id) => store.events().filter(e => canSeeEvent(mid, e)),
    visibleVenues: (mid: Id) => store.venues().filter(v => canSeeVenue(mid, v)),
    venuesFor: (groupId: Id) => store.venues().filter(v => v.groupIds.includes(groupId)),
    /** The Show-Details of a Gruppe, by name; archived ones only when asked for. */
    detailsFor: (groupId: Id, { includeArchived = false } = {}): ShowDetail[] =>
      store.details().filter(d => d.groupId === groupId && (includeArchived || !d.archived)).sort((a, b) => a.name.localeCompare(b.name, 'de')),
    calendarPeople: (mid: Id): Id[] => [mid, ...store.members().filter(m => !m.removed && !m.guest && m.id !== mid && sharesGroup(mid, m.id)).map(m => m.id)],
  };
}
export type Access = ReturnType<typeof createAccess>;
