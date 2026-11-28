import { createClient } from 'npm:@supabase/supabase-js@2.119.0';
import webpush from 'npm:web-push@3.6.7';

/* Shared by the Edge Functions. They run with full database rights, so each one checks who is calling. */
export const APP_URL = Deno.env.get('APP_URL') || 'https://0j4n0.github.io/ShowTime/';
export const admin = () => createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
/** push and remind are only called by the database itself, with this shared secret. */
export const fromDatabase = (req: Request) => !!Deno.env.get('PUSH_SECRET') && req.headers.get('x-push-secret') === Deno.env.get('PUSH_SECRET');

webpush.setVapidDetails(Deno.env.get('VAPID_SUBJECT')!, Deno.env.get('VAPID_PUBLIC_KEY')!, Deno.env.get('VAPID_PRIVATE_KEY')!);

export interface Message { title: string; body: string; url: string; tag?: string }

/** Errors of the current run, returned to the caller (only the database can call these functions). */
export const failures: string[] = [];

/** Sends a notification to every device of these people. Devices that no longer exist are forgotten. */
export async function notify(db: ReturnType<typeof admin>, memberIds: string[], msg: Message): Promise<number> {
  if (!memberIds.length) return 0;
  const { data: subs } = await db.from('push_subscriptions').select('*').in('member_id', memberIds);
  let sent = 0;
  for (const s of subs || []) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(msg), { TTL: 86400 });
      sent++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) await db.from('push_subscriptions').delete().eq('endpoint', s.endpoint);
      else failures.push(`${code ?? ''} ${(e as Error).message}`.trim().slice(0, 200));
    }
  }
  return sent;
}

/** Today and tomorrow in Germany, as 'YYYY-MM-DD'. */
export const berlinDay = (offsetDays = 0) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(Date.now() + offsetDays * 86400000);
