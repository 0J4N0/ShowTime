import type { Access } from './access';
import { guard, isEmail } from './rules';
import type { Store } from './store';
import type { Contact, Failed, Group, Id, Member, Place, ShowDetail, Venue } from './types';

export interface DetailDraft { id?: Id; groupId?: Id; name: string }
export interface VenueDraft { id?: Id; name: string; address?: string; contacts?: Contact[]; notes?: string; groupId?: Id; place?: Place | null }

/** A saved position only counts while the address text is the one it was picked for. */
const placeFor = (address: string, place?: Place | null): Place | undefined => place && place.address.trim() === address ? { ...place, address } : undefined;

/* ───────── Org ─────────
   Venues, Show-Details, groups and people. Same contract as Termine: { errors } for bad input, throw on no access. */
export function createOrg({ store, access, actor }: { store: Store; access: Access; actor: () => Id }) {
  return {
    saveVenue(f: VenueDraft): Failed | { venue: Venue } {
      if (!(f.name || '').trim()) return { errors: { name: 'Name fehlt.' } };
      const contacts = (f.contacts || []).filter(c => c.name || c.phone).map(c => ({ name: c.name || '', role: c.role || '', phone: c.phone || '' }));
      const address = (f.address || '').trim().replace(/\s*\n\s*/g, ', ');
      const fields = { name: f.name.trim(), address, contacts, notes: f.notes || '', place: placeFor(address, f.place) };
      if (!f.id) {
        guard(f.groupId && access.can(actor(), 'venue.create', f.groupId));
        const v: Venue = { id: store.nextId('v'), ...fields, groupIds: [f.groupId!] };
        store.createVenue(v); return { venue: store.venue(v.id)! };
      }
      guard(access.can(actor(), 'venue.edit', store.venue(f.id)));
      store.updateVenue(f.id, fields); return { venue: store.venue(f.id)! };
    },
    shareVenue(vid: Id, gid: Id): void {
      const venue = store.venue(vid), group = store.group(gid);
      guard(venue && group && access.can(actor(), 'venue.share', { venue, group }));
      store.shareVenue(vid, gid);
    },
    /** Creates or renames a Show-Detail. Creating a name the Gruppe already has returns that one (and brings it back if archived). */
    saveDetail(f: DetailDraft): Failed | { detail: ShowDetail } {
      const name = (f.name || '').trim().replace(/\s+/g, ' ');
      const same = (gid: Id, except?: Id) => store.details().find(d => d.groupId === gid && d.id !== except && d.name.toLocaleLowerCase('de') === name.toLocaleLowerCase('de'));
      if (!f.id) {
        guard(f.groupId && access.can(actor(), 'detail.manage', f.groupId));
        if (!name) return { errors: { name: 'Name fehlt.' } };
        const old = same(f.groupId!);
        if (old) { if (old.archived) store.updateDetail(old.id, { archived: undefined }); return { detail: store.detail(old.id)! }; }
        const d: ShowDetail = { id: store.nextId('sd'), groupId: f.groupId!, name };
        store.createDetail(d); return { detail: store.detail(d.id)! };
      }
      const existing = store.detail(f.id);
      guard(existing && access.can(actor(), 'detail.manage', existing.groupId));
      if (!name) return { errors: { name: 'Name fehlt.' } };
      const clash = same(existing!.groupId, existing!.id);
      if (clash) return { errors: { name: `„${clash.name}“ gibt es schon${clash.archived ? ' (archiviert)' : ''}.` } };
      store.updateDetail(f.id, { name }); return { detail: store.detail(f.id)! };
    },
    /** Archived Show-Details stay on the Termine that have them, but can't be picked anymore. */
    setDetailArchived(id: Id, archived: boolean): void {
      const d = store.detail(id); guard(d && access.can(actor(), 'detail.manage', d.groupId));
      store.updateDetail(id, { archived: archived || undefined });
    },
    createGroup(name: string): Failed | { group: Group } {
      guard(access.can(actor(), 'group.create'));
      if (!(name || '').trim()) return { errors: { name: 'Name fehlt.' } };
      // whoever creates a group is in it, so its Termine show up for them right away
      const g: Group = { id: store.nextId('g'), name: name.trim(), members: [], admins: [], guests: [] };
      store.createGroup(g); store.setGroupList(g.id, 'members', actor(), true);
      return { group: store.group(g.id)! };
    },
    /* Adds an existing person (by email) or a new one. */
    addToGroup(gid: Id, { name, email }: { name?: string; email?: string }): Failed | { member: Member } {
      const g = store.group(gid); guard(g && access.can(actor(), 'group.manage', g));
      if (!isEmail(email)) return { errors: { email: 'E-Mail fehlt.' } };
      const mail = email!.trim().toLowerCase();
      let m = store.members().find(x => x.email === mail);
      if (!m) {
        if (!(name || '').trim()) return { errors: { name: 'Name fehlt.' } };
        m = { id: store.nextId('m'), name: name!.trim(), email: mail, invited: true, hue: Math.floor(Math.random() * 360) };
        store.createMember(m);
      }
      if (g!.members.includes(m.id)) return { errors: { email: `${m.name.split(' ')[0]} ist schon in ${g!.name}.` } };
      store.updateMember(m.id, { guest: false, removed: false });
      store.setGroupList(gid, 'members', m.id, true); return { member: store.member(m.id)! };
    },
    removeFromGroup(gid: Id, mid: Id): void {
      guard(access.can(actor(), 'group.manage', store.group(gid)));
      store.setGroupList(gid, 'members', mid, false); store.setGroupList(gid, 'admins', mid, false);
    },
    /** Switches a person between User and Admin of a group. Returns true when they are now Admin. */
    toggleAdmin(gid: Id, mid: Id): boolean {
      guard(access.can(actor(), 'group.roles'));
      const on = !store.group(gid)!.admins.includes(mid); store.setGroupList(gid, 'admins', mid, on); return on;
    },
    forgetGuest(gid: Id, mid: Id): void { guard(access.can(actor(), 'group.manage', store.group(gid))); store.setGroupList(gid, 'guests', mid, false); },
    setRemoved(mid: Id, removed: boolean): void { guard(access.can(actor(), 'people.manage')); store.updateMember(mid, { removed }); },
  };
}
export type Org = ReturnType<typeof createOrg>;
