-- Free Supabase projects pause after 7 days without use. A GitHub Action calls this every 3 days.
-- It reads no data and is the only thing anonymous callers may run.
create function keep_alive() returns text language sql stable as $$ select 'ok'::text $$;
revoke execute on function keep_alive() from public;
grant execute on function keep_alive() to anon, authenticated;
