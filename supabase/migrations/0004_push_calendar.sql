-- Push notifications, deadline reminders and the calendar subscription.

-- Devices that want push notifications (one row per browser/phone).
create table push_subscriptions (
  endpoint text primary key,
  member_id text not null references members on delete cascade,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
alter table push_subscriptions enable row level security;
create policy "own devices" on push_subscriptions for all to authenticated
  using (member_id = me()) with check (member_id = me());
grant select, insert, update, delete on push_subscriptions to authenticated;

-- Secret per person for the calendar subscription link. Nobody can read it except through my_calendar_token().
create table calendar_tokens (
  member_id text primary key references members on delete cascade,
  token text not null unique default encode(extensions.gen_random_bytes(24), 'hex')
);
alter table calendar_tokens enable row level security;

create function my_calendar_token() returns text language plpgsql security definer set search_path = public as $$
declare t text;
begin
  if me() is null then raise exception 'Keine Berechtigung'; end if;
  insert into calendar_tokens (member_id) values (me()) on conflict (member_id) do nothing;
  select token into t from calendar_tokens where member_id = me();
  return t;
end $$;
revoke execute on function my_calendar_token() from public, anon;
grant execute on function my_calendar_token() to authenticated;

-- New "unread" notices trigger a push. One call per statement; the function groups by person and Termin.
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

create function call_function(fn text, body jsonb) returns void language plpgsql security definer set search_path = public as $$
begin
  perform net.http_post(
    url := 'https://yuqpikcuryemfpnukawr.supabase.co/functions/v1/' || fn,
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-push-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'push_secret')),
    body := body);
end $$;
revoke execute on function call_function(text, jsonb) from public, anon, authenticated;

create function push_unread() returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform call_function('push', jsonb_build_object('rows',
    (select jsonb_agg(jsonb_build_object('event_id', event_id, 'member_id', member_id, 'notice', notice)) from new_rows)));
  return null;
end $$;
create trigger push_unread after insert on unread referencing new table as new_rows
  for each statement execute function push_unread();

-- Every morning at 8:00 UTC (9:00/10:00 in Germany): remind people whose answer is due tomorrow.
select cron.schedule('showtime-reminders', '0 8 * * *', $$ select public.call_function('remind', '{}'::jsonb) $$);
