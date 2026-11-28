import { admin, APP_URL, berlinDay, failures, fromDatabase, notify } from '../_shared/util.ts';

/* Called every morning by the database (cron job showtime-reminders).
   Reminds everyone who still has to answer a Termin whose answer deadline is tomorrow. */
Deno.serve(async req => {
  if (!fromDatabase(req)) return new Response('Keine Berechtigung', { status: 401 });
  const db = admin(), today = berlinDay(), tomorrow = berlinDay(1);
  const { data: events } = await db.from('events').select('id, title, group_id, dates').eq('status', 'draft').eq('deadline', tomorrow);
  let sent = 0;
  for (const e of events || []) {
    const [{ data: people }, { data: guests }, { data: answers }] = await Promise.all([
      db.from('group_people').select('member_id').eq('group_id', e.group_id).eq('list', 'members'),
      db.from('event_guests').select('member_id').eq('event_id', e.id),
      db.from('answers').select('option_id, member_id').eq('event_id', e.id),
    ]);
    const ids = [...new Set([...(people || []), ...(guests || [])].map(p => p.member_id))];
    const { data: members } = await db.from('members').select('id').in('id', ids).eq('removed', false);
    const { data: blockers } = await db.from('blockers').select('member_id, from_date, to_date').in('member_id', ids);
    const options = ((e.dates || []) as { id: string; date: string }[]).filter(d => d.date >= today);
    const open = (members || []).map(m => m.id).filter(mid => options.some(d =>
      !(answers || []).some(a => a.option_id === d.id && a.member_id === mid) &&
      !(blockers || []).some(b => b.member_id === mid && b.from_date <= d.date && d.date <= b.to_date)));
    sent += await notify(db, open, { title: 'Antwort bis morgen', body: e.title, url: `${APP_URL}#/event/${e.id}`, tag: `remind-${e.id}` });
  }
  return Response.json({ events: (events || []).length, sent, failures: failures.splice(0) });
});
