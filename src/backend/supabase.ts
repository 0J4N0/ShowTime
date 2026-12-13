import type { SupabaseClient } from '@supabase/supabase-js';
import { createMemoryStore, type Store } from '../domain';
import type { Answer, Blocker, Failed, FilesAdapter, Group, HistoryEntry, Id, Member, Notice, ShowDetail, StoredHistory, StoreSeed, TerminRecord, Venue } from '../domain';

/* ───────── Supabase adapter for the Storage seam ─────────
   Everything the person may see is loaded into a memory store, so the app keeps reading synchronously.
   Every write changes the memory store first and is then sent to Supabase, one after another in order.
   The database rules (supabase/migrations) decide what is allowed; a refused write reloads the data. */

type Row = Record<string, any>;

const memberRow = (m: Member) => ({ id: m.id, name: m.name, email: m.email, hue: m.hue, super_admin: !!m.superAdmin, guest: !!m.guest, removed: !!m.removed, invited: !!m.invited });
const venueRow = (v: Venue) => ({ id: v.id, name: v.name, address: v.address, contacts: v.contacts, notes: v.notes, place: v.place ?? null });
const eventRow = (e: TerminRecord) => ({
  id: e.id, group_id: e.groupId, venue_id: e.venueId, title: e.title, status: e.status, prev_status: e.prevStatus ?? null,
  point_person: e.pointPerson || null, created_by: e.createdBy || null, dates: e.dates, confirmed_date_id: e.confirmedDateId,
  deadline: e.deadline || '', confirm_by: e.confirmBy || '', notes: e.notes || '', files: e.files, details: e.details || [],
});
const detailRow = (d: ShowDetail) => ({ id: d.id, group_id: d.groupId, name: d.name, archived: !!d.archived });
const blockerRow = (b: Blocker) => ({ id: b.id, member_id: b.memberId, from_date: b.from, to_date: b.to, reason: b.reason });

/** Loads everything the logged-in person may see. */
export async function loadSeed(db: SupabaseClient): Promise<StoreSeed> {
  const all = async (table: string, order = 'created_at') => {
    const { data, error } = await db.from(table).select('*').order(order);
    if (error) throw error;
    return (data || []) as Row[];
  };
  const [members, groups, people, venues, venueGroups, events, guests, history, answers, unread, blockers, details] = await Promise.all([
    all('members'), all('groups'), all('group_people'), all('venues'), all('venue_groups'), all('events'),
    all('event_guests'), all('history', 'id'), all('answers', 'event_id'), all('unread', 'id'), all('blockers'), all('show_details'),
  ]);
  const list = (gid: Id, l: string) => people.filter(p => p.group_id === gid && p.list === l).map(p => p.member_id as Id);
  const seed: StoreSeed = {
    members: members.map(r => ({
      id: r.id, name: r.name, email: r.email, hue: r.hue,
      ...(r.super_admin && { superAdmin: true }), ...(r.guest && { guest: true }), ...(r.removed && { removed: true }), ...(r.invited && { invited: true }),
    })),
    groups: groups.map((r): Group => ({ id: r.id, name: r.name, members: list(r.id, 'members'), admins: list(r.id, 'admins'), guests: list(r.id, 'guests') })),
    venues: venues.map((r): Venue => ({
      id: r.id, name: r.name, address: r.address, contacts: r.contacts || [], notes: r.notes || '',
      groupIds: venueGroups.filter(x => x.venue_id === r.id).map(x => x.group_id), ...(r.place && { place: r.place }),
    })),
    events: events.map((r): TerminRecord => ({
      id: r.id, groupId: r.group_id, venueId: r.venue_id, title: r.title, status: r.status, ...(r.prev_status && { prevStatus: r.prev_status }),
      pointPerson: r.point_person || '', createdBy: r.created_by || '', dates: r.dates || [], confirmedDateId: r.confirmed_date_id,
      deadline: r.deadline, confirmBy: r.confirm_by, notes: r.notes || '', files: r.files || [], details: r.details || [],
    })),
    details: details.map((r): ShowDetail => ({ id: r.id, groupId: r.group_id, name: r.name, ...(r.archived && { archived: true }) })),
    eventGuests: guests.map(r => ({ eventId: r.event_id, memberId: r.member_id })),
    history: history.map(r => ({ ...(r.entry as HistoryEntry), eventId: r.event_id }) as StoredHistory),
    answers: Object.fromEntries(answers.map(r => [`${r.event_id}:${r.option_id}:${r.member_id}`, r.value as Answer])),
    unread: {},
    blockers: blockers.map((r): Blocker => ({ id: r.id, memberId: r.member_id, from: r.from_date, to: r.to_date, reason: r.reason })),
  };
  for (const r of unread) (seed.unread[`${r.event_id}:${r.member_id}`] ||= []).push(r.notice as Notice);
  return seed;
}

export interface RemoteStore extends Store {
  /** Swaps in freshly loaded data (after someone else changed something). */
  replace(seed: StoreSeed): void;
  /** Resolves when every write sent so far has been answered. */
  idle(): Promise<void>;
}

export function createSupabaseStore(db: SupabaseClient, seed: StoreSeed, onError: (e: unknown) => void): RemoteStore {
  let mem = createMemoryStore(seed);
  let queue: Promise<void> = Promise.resolve();
  /** Sends one write after all earlier ones; any refusal is reported and stops nothing else. */
  const send = (op: () => PromiseLike<{ error: unknown }>) => {
    queue = queue.then(async () => { const { error } = await op(); if (error) throw error; }).catch(onError);
  };
  const id = (prefix: string) => prefix + crypto.randomUUID().replace(/-/g, '').slice(0, 12);

  return {
    replace: s => { mem = createMemoryStore(s); },
    idle: () => queue,
    nextId: id,
    members: () => mem.members(), member: i => mem.member(i),
    groups: () => mem.groups(), group: i => mem.group(i),
    venues: () => mem.venues(), venue: i => mem.venue(i),
    details: () => mem.details(), detail: i => mem.detail(i),
    events: () => mem.events(), event: i => mem.event(i),
    blockers: () => mem.blockers(),
    history: e => mem.history(e),
    answer: (e, d, m) => mem.answer(e, d, m),
    unread: (e, m) => mem.unread(e, m),

    createEvent: e => { mem.createEvent(e); send(() => db.from('events').insert(eventRow(e))); },
    updateEvent: (i, p) => { mem.updateEvent(i, p); const row = eventRow(mem.event(i)!); send(() => db.from('events').update(row).eq('id', i)); },
    addGuest: (e, m) => { mem.addGuest(e, m); send(() => db.from('event_guests').upsert({ event_id: e, member_id: m }, { ignoreDuplicates: true })); },
    removeGuest: (e, m) => { mem.removeGuest(e, m); send(() => db.from('event_guests').delete().match({ event_id: e, member_id: m })); },
    addFile: (e, f) => { mem.addFile(e, f); const files = mem.event(e)!.files; send(() => db.from('events').update({ files }).eq('id', e)); },
    addHistory: (e, entry) => { mem.addHistory(e, entry); send(() => db.from('history').insert({ event_id: e, entry })); },
    setAnswer: (e, d, m, v) => {
      mem.setAnswer(e, d, m, v);
      send(() => v ? db.from('answers').upsert({ event_id: e, option_id: d, member_id: m, value: v }) : db.from('answers').delete().match({ event_id: e, option_id: d, member_id: m }));
    },
    clearAnswers: (e, d) => { mem.clearAnswers(e, d); send(() => db.from('answers').delete().match({ event_id: e, option_id: d })); },
    markUnread: (e, m, notices) => { mem.markUnread(e, m, notices); send(() => db.from('unread').insert(notices.map(notice => ({ event_id: e, member_id: m, notice })))); },
    clearUnread: (e, m) => { mem.clearUnread(e, m); send(() => db.from('unread').delete().match({ event_id: e, member_id: m })); },

    addBlocker: b => { mem.addBlocker(b); send(() => db.from('blockers').insert(blockerRow(b))); },
    removeBlocker: i => { mem.removeBlocker(i); send(() => db.from('blockers').delete().eq('id', i)); },

    createMember: m => { mem.createMember(m); send(() => db.from('members').insert(memberRow(m))); },
    updateMember: (i, p) => { mem.updateMember(i, p); const row = memberRow(mem.member(i)!); send(() => db.from('members').update(row).eq('id', i)); },
    createGroup: g => { mem.createGroup(g); send(() => db.from('groups').insert({ id: g.id, name: g.name })); },
    setGroupList: (g, list, m, on) => {
      mem.setGroupList(g, list, m, on);
      send(() => on ? db.from('group_people').upsert({ group_id: g, member_id: m, list }, { ignoreDuplicates: true }) : db.from('group_people').delete().match({ group_id: g, member_id: m, list }));
    },
    createVenue: v => {
      mem.createVenue(v);
      send(() => db.from('venues').insert(venueRow(v)));
      for (const gid of v.groupIds) send(() => db.from('venue_groups').insert({ venue_id: v.id, group_id: gid }));
    },
    updateVenue: (i, p) => { mem.updateVenue(i, p); const row = venueRow(mem.venue(i)!); send(() => db.from('venues').update(row).eq('id', i)); },
    shareVenue: (v, g) => { mem.shareVenue(v, g); send(() => db.from('venue_groups').upsert({ venue_id: v, group_id: g }, { ignoreDuplicates: true })); },
    createDetail: d => { mem.createDetail(d); send(() => db.from('show_details').insert(detailRow(d))); },
    updateDetail: (i, p) => { mem.updateDetail(i, p); const row = detailRow(mem.detail(i)!); send(() => db.from('show_details').update(row).eq('id', i)); },
  };
}

/* ───────── Files: private Storage bucket, one folder per Termin; opened through links valid for one hour ───────── */
export function createSupabaseFiles(db: SupabaseClient): FilesAdapter {
  const bucket = () => db.storage.from('files');
  return {
    async upload(eid, f) {
      const ext = (/\.[a-z0-9]{1,5}$/i.exec(f.name)?.[0] || '').toLowerCase();
      const path = `${eid}/${crypto.randomUUID()}${ext}`;
      const { error } = await bucket().upload(path, f as unknown as Blob, { contentType: f.type || undefined });
      if (error) throw error;
      return path;
    },
    async url(path) {
      const { data, error } = await bucket().createSignedUrl(path, 3600);
      return error ? null : data.signedUrl;
    },
  };
}

/* ───────── Login: Supabase Auth with a 6-digit e-mail code (or the link in the same e-mail) ───────── */
export function createAuth(db: SupabaseClient) {
  const isEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
  return {
    async requestCode(email: string): Promise<Failed | { email: string }> {
      const mail = (email || '').trim().toLowerCase();
      if (!isEmail(mail)) return { errors: { email: 'Gib eine gültige E-Mail-Adresse ein.' } };
      const { error } = await db.auth.signInWithOtp({ email: mail, options: { shouldCreateUser: true, emailRedirectTo: location.origin + location.pathname } });
      if (!error) return { email: mail };
      const msg = String(error.message || '');
      if (/database error|not_allowed/i.test(msg)) return { errors: { email: 'Diese E-Mail ist nicht freigeschaltet.' } };
      if (error.status === 429 || /rate limit|security purposes/i.test(msg)) return { errors: { email: 'Zu viele Versuche. Bitte warte kurz und versuche es dann nochmal.' } };
      return { errors: { email: 'Das hat nicht geklappt. Prüfe deine Verbindung und versuche es nochmal.' } };
    },
    async verify(email: string, code: string): Promise<Failed | { ok: true }> {
      const token = (code || '').trim();
      if (!/^\d{6}$/.test(token)) return { errors: { code: 'Der Code hat 6 Ziffern.' } };
      const { error } = await db.auth.verifyOtp({ email, token, type: 'email' });
      return error ? { errors: { code: 'Der Code stimmt nicht oder ist abgelaufen.' } } : { ok: true };
    },
    signOut: () => db.auth.signOut(),
  };
}
export type Auth = ReturnType<typeof createAuth>;

/* ───────── Push notifications and calendar subscription ───────── */
export type PushState = 'on' | 'off' | 'denied' | 'install' | 'unsupported';

export function createDevice(db: SupabaseClient, memberId: Id, vapidKey: string, supabaseUrl: string) {
  const key = (b64: string) => { const s = atob((b64 + '='.repeat((4 - b64.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(s, c => c.charCodeAt(0)); };
  const standalone = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
  const ios = () => /iPhone|iPad|iPod/.test(navigator.userAgent);
  const registration = async () => ('serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : undefined) || null;
  const save = (sub: PushSubscription) => {
    const j = sub.toJSON();
    return db.from('push_subscriptions').upsert({ endpoint: sub.endpoint, member_id: memberId, p256dh: j.keys!.p256dh, auth: j.keys!.auth });
  };
  return {
    async pushState(): Promise<PushState> {
      if (!('PushManager' in window) || !('Notification' in window)) return ios() && !standalone() ? 'install' : 'unsupported';
      if (Notification.permission === 'denied') return 'denied';
      const reg = await registration(); if (!reg) return 'unsupported';
      const sub = await reg.pushManager.getSubscription();
      if (sub) await save(sub); // keeps the server's copy current
      return sub ? 'on' : 'off';
    },
    /** Must be called from a tap (the browser asks for permission). */
    async enablePush(): Promise<PushState> {
      if (await Notification.requestPermission() !== 'granted') return 'denied';
      const reg = await registration(); if (!reg) return 'unsupported';
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key(vapidKey) });
      const { error } = await save(sub); if (error) throw error;
      return 'on';
    },
    async disablePush(): Promise<PushState> {
      const sub = await (await registration())?.pushManager.getSubscription();
      if (sub) { await db.from('push_subscriptions').delete().eq('endpoint', sub.endpoint); await sub.unsubscribe(); }
      return 'off';
    },
    /** Personal calendar link (webcal:// opens the iPhone Calendar's subscribe dialog). */
    async calendarUrl(): Promise<{ webcal: string; https: string }> {
      const { data, error } = await db.rpc('my_calendar_token'); if (error) throw error;
      const https = `${supabaseUrl}/functions/v1/calendar?t=${data}`;
      return { https, webcal: https.replace(/^https:/, 'webcal:') };
    },
  };
}
export type Device = ReturnType<typeof createDevice>;
