import { admin, APP_URL } from '../_shared/util.ts';

/* Calendar subscription: /functions/v1/calendar?t=<personal token>.
   Confirmed Termine of the person's groups (or the ones they're invited to as a guest). No blockers. */
const esc = (t: string) => String(t).replace(/[\;,]/g, m => '\\' + m).replace(/\r?\n/g, '\\n');
const stamp = (iso: string, t: string) => iso.replace(/-/g, '') + 'T' + t.replace(':', '') + '00';
const nextDay = (iso: string) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };

Deno.serve(async req => {
  const token = new URL(req.url).searchParams.get('t') || '';
  const db = admin();
  const { data: tok } = await db.from('calendar_tokens').select('member_id').eq('token', token).maybeSingle();
  const { data: me } = tok ? await db.from('members').select('id, guest, removed').eq('id', tok.member_id).maybeSingle() : { data: null };
  if (!me || me.removed) return new Response('Unbekannter Kalender-Link', { status: 404 });

  const [{ data: groups }, { data: invited }] = await Promise.all([
    me.guest ? Promise.resolve({ data: [] as { group_id: string }[] }) : db.from('group_people').select('group_id').eq('member_id', me.id).eq('list', 'members'),
    db.from('event_guests').select('event_id').eq('member_id', me.id),
  ]);
  const gids = (groups || []).map(g => g.group_id), eids = (invited || []).map(g => g.event_id);
  const filters = [gids.length && `group_id.in.(${gids.join(',')})`, eids.length && `id.in.(${eids.join(',')})`].filter(Boolean).join(',');
  const { data: events } = filters ? await db.from('events').select('*').eq('status', 'confirmed').or(filters) : { data: [] };
  const vids = [...new Set((events || []).map(e => e.venue_id))];
  const { data: venues } = vids.length ? await db.from('venues').select('id, name, address').in('id', vids) : { data: [] };
  const venue = new Map((venues || []).map(v => [v.id, v]));
  const dids = [...new Set((events || []).flatMap(e => e.details || []))];
  const { data: details } = dids.length ? await db.from('show_details').select('id, group_id, name').in('id', dids) : { data: [] };
  const detail = new Map((details || []).map(d => [d.id, d]));

  const now = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Showtime//DE', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'X-WR-CALNAME:Showtime', 'REFRESH-INTERVAL;VALUE=DURATION:PT4H', 'X-PUBLISHED-TTL:PT4H'];
  for (const e of events || []) {
    const d = (e.dates || []).find((x: { id: string }) => x.id === e.confirmed_date_id) || (e.dates || [])[0];
    if (!d) continue;
    let start: string, end: string;
    if (d.start) {
      start = 'DTSTART:' + stamp(d.date, d.start);
      const endT = d.end || String((+d.start.slice(0, 2) + 2) % 24).padStart(2, '0') + d.start.slice(2);
      end = 'DTEND:' + stamp(endT <= d.start ? nextDay(d.date) : d.date, endT);
    } else { start = 'DTSTART;VALUE=DATE:' + d.date.replace(/-/g, ''); end = 'DTEND;VALUE=DATE:' + nextDay(d.date).replace(/-/g, ''); }
    const v = venue.get(e.venue_id);
    const show = (e.details || []).map((id: string) => detail.get(id)).filter(d => d && d.group_id === e.group_id).map(d => d.name).join(', '); // only the Gruppe's own tags
    const desc = [show && 'Show: ' + show, e.notes].filter(Boolean).join('\n\n');
    lines.push('BEGIN:VEVENT', `UID:${e.id}@showtime`, 'DTSTAMP:' + now, start, end, 'SUMMARY:' + esc(e.title),
      ...(v ? ['LOCATION:' + esc([v.name, v.address].filter(Boolean).join(', '))] : []),
      ...(desc ? ['DESCRIPTION:' + esc(desc)] : []), `URL:${APP_URL}#/event/${e.id}`, 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return new Response(lines.join('\r\n'), { headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'no-store' } });
});
