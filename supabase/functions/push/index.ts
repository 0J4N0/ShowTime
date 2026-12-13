import { admin, APP_URL, failures, fromDatabase, notify } from '../_shared/util.ts';

/* Called by the database when Termine become unread for people (trigger push_unread).
   Sends one notification per person and Termin, describing the most important change. */
const HEAD: [string, string][] = [
  ['cancelled', 'Termin abgesagt'], ['confirmed', 'Termin bestätigt'], ['moved', 'Termin verschoben'],
  ['created', 'Neuer Termin – kannst du?'], ['guestInvited', 'Du bist eingeladen'], ['restored', 'Termin wieder aktiv'],
  ['toDraft', 'Neue Daten zur Auswahl'], ['optionAdded', 'Neues Datum zur Auswahl'], ['optionRemoved', 'Datum gestrichen'],
  ['optionChanged', 'Datum geändert'], ['changed', 'Termin geändert'], ['detailsChanged', 'Show geändert'], ['fileAdded', 'Neue Datei'],
];

Deno.serve(async req => {
  if (!fromDatabase(req)) return new Response('Keine Berechtigung', { status: 401 });
  const { rows } = await req.json() as { rows: { event_id: string; member_id: string; notice: { kind: string } }[] | null };
  if (!rows?.length) return Response.json({ sent: 0 });
  const db = admin();
  const groups = new Map<string, Set<string>>();
  for (const r of rows) {
    const k = `${r.event_id}|${r.member_id}`;
    if (!groups.has(k)) groups.set(k, new Set());
    groups.get(k)!.add(r.notice?.kind);
  }
  const { data: events } = await db.from('events').select('id, title').in('id', [...new Set(rows.map(r => r.event_id))]);
  const title = new Map((events || []).map(e => [e.id, e.title]));
  let sent = 0;
  for (const [k, kinds] of groups) {
    const head = HEAD.find(([kind]) => kinds.has(kind))?.[1];
    if (!head) continue; // answers and automatic blocks don't need a notification
    const [eid, mid] = k.split('|');
    sent += await notify(db, [mid], { title: head, body: title.get(eid) || 'Showtime', url: `${APP_URL}#/event/${eid}`, tag: eid });
  }
  return Response.json({ sent, failures: failures.splice(0) });
});
