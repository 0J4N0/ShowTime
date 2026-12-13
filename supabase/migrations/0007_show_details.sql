-- Show-Details: tags for what was sold for a Termin ("Feuershow", "Keine Luftakrobatik", "45 Minuten").
-- Each belongs to one Gruppe. They are archived instead of deleted, so old Termine keep showing them.

create table show_details (
  id text primary key,
  group_id text not null references groups on delete cascade,
  name text not null,
  archived boolean not null default false,
  created_at timestamptz not null default now()
);

-- The tags of a Termin, in the order they were picked.
alter table events add column details text[] not null default '{}';

-- Members of the Gruppe see its tags; guests see the tags of the Termine they are invited to.
-- Only Termine of the tag's own Gruppe count, so putting a foreign tag id on a Termin reveals nothing.
create function can_see_detail(did text) returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from show_details d where d.id = did and (
      in_group(d.group_id)
      or exists (select 1 from events e where e.group_id = d.group_id and did = any(e.details) and can_see_event(e.id))
    )
  )
$$;

alter table show_details enable row level security;
create policy "see show details" on show_details for select to authenticated using (can_see_detail(id));
create policy "create show details" on show_details for insert to authenticated with check (in_group(group_id));
create policy "edit show details" on show_details for update to authenticated using (in_group(group_id)) with check (in_group(group_id));

-- 0001 granted rights only on the tables that existed then.
grant select, insert, update on show_details to authenticated;
revoke all on show_details from anon;
grant execute on function can_see_detail(text) to authenticated;

alter publication supabase_realtime add table show_details;
