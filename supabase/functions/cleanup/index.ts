import { admin, berlinDay, fromDatabase } from '../_shared/util.ts';

/* Called every night by the database (cron job showtime-file-cleanup).
   Deletes the files of confirmed shows 7 days after the show and removes them from the Termin. */
Deno.serve(async req => {
  if (!fromDatabase(req)) return new Response('Keine Berechtigung', { status: 401 });
  const db = admin(), cutoff = berlinDay(-7);
  const { data: events, error } = await db.from('events').select('id, dates, confirmed_date_id, files').eq('status', 'confirmed').neq('files', '[]');
  if (error) return Response.json({ error: error.message }, { status: 500 });
  const done: string[] = [], failures: string[] = [];
  for (const e of events || []) {
    const show = (e.dates || []).find((d: { id: string }) => d.id === e.confirmed_date_id);
    if (!show || show.date > cutoff) continue;
    const paths = (e.files || []).map((f: { path?: string }) => f.path).filter(Boolean) as string[];
    if (paths.length) {
      const { error: rmError } = await db.storage.from('files').remove(paths);
      if (rmError) { failures.push(`${e.id}: ${rmError.message}`); continue; }
    }
    const { error: upError } = await db.from('events').update({ files: [] }).eq('id', e.id);
    if (upError) failures.push(`${e.id}: ${upError.message}`); else done.push(e.id);
  }
  return Response.json({ cleaned: done.length, failures });
});
