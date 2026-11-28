-- Showtime: tables and access rules.
-- The rules mirror src/domain/access.ts:
--   * Members (not guests) see everything of the groups they are in, and all people.
--   * Guests see only the Termine they are invited to (plus venue, group and the people taking part),
--     never Verlauf or Blocker.
--   * Super-Admins manage groups, roles and people. Group admins manage their group's member list.
--   * Everyone writes only their own answers and blockers.
-- Who is logged in is matched by e-mail: only addresses listed in `members` can sign up.
-- Dates are stored as text 'YYYY-MM-DD', exactly like the app uses them.

create table members (
  id text primary key,
  name text not null,
  email text not null unique check (email = lower(email)),
  hue int not null default 0,
  super_admin boolean not null default false,
  guest boolean not null default false,
  removed boolean not null default false,
  invited boolean not null default false,
  created_at timestamptz not null default now()
);

create table groups (
  id text primary key,
  name text not null,
  created_at timestamptz not null default now()
);

-- A group's three lists: members, admins (a subset of members) and saved guests.
create table group_people (
  group_id text not null references groups on delete cascade,
  member_id text not null references members on delete cascade,
  list text not null check (list in ('members', 'admins', 'guests')),
  created_at timestamptz not null default now(),
  primary key (group_id, member_id, list)
);

create table venues (
  id text primary key,
  name text not null,
  address text not null default '',
  contacts jsonb not null default '[]',
  notes text not null default '',
  place jsonb,
  created_at timestamptz not null default now()
);

create table venue_groups (
  venue_id text not null references venues on delete cascade,
  group_id text not null references groups on delete cascade,
  created_at timestamptz not null default now(),
  primary key (venue_id, group_id)
);

create table events (
  id text primary key,
  group_id text not null references groups,
  venue_id text not null references venues,
  title text not null,
  status text not null check (status in ('draft', 'confirmed', 'cancelled')),
  prev_status text,
  point_person text references members,
  created_by text references members,
  dates jsonb not null default '[]',
  confirmed_date_id text,
  deadline text not null default '',
  confirm_by text not null default '',
  notes text not null default '',
  files jsonb not null default '[]',
  created_at timestamptz not null default now()
);

create table event_guests (
  event_id text not null references events on delete cascade,
  member_id text not null references members on delete cascade,
  created_at timestamptz not null default now(),
  primary key (event_id, member_id)
);

-- Verlauf: one row per entry, in order.
create table history (
  id bigint generated always as identity primary key,
  event_id text not null references events on delete cascade,
  entry jsonb not null
);

-- Only explicit Ja/Nein; automatic declines are worked out in the app.
create table answers (
  event_id text not null references events on delete cascade,
  option_id text not null,
  member_id text not null references members on delete cascade,
  value text not null check (value in ('yes', 'no')),
  primary key (event_id, option_id, member_id)
);

-- Why a Termin is unread for someone: one row per notice.
create table unread (
  id bigint generated always as identity primary key,
  event_id text not null references events on delete cascade,
  member_id text not null references members on delete cascade,
  notice jsonb not null
);

create table blockers (
  id text primary key,
  member_id text not null references members on delete cascade,
  from_date text not null,
  to_date text not null,
  reason text not null default '',
  created_at timestamptz not null default now()
);

-- ───────── Helpers (run with full rights so the rules below don't call each other in circles) ─────────

create function me() returns text language sql stable security definer set search_path = public as $$
  select id from members where email = lower(auth.jwt() ->> 'email') and not removed
$$;

create function is_super() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select super_admin from members where id = me()), false)
$$;

-- A member is anyone logged in who is not a guest.
create function is_member() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from members where id = me() and not guest)
$$;

create function in_group(gid text) returns boolean language sql stable security definer set search_path = public as $$
  select is_member() and exists (select 1 from group_people where group_id = gid and member_id = me() and list = 'members')
$$;

create function is_group_admin(gid text) returns boolean language sql stable security definer set search_path = public as $$
  select is_super() or exists (select 1 from group_people where group_id = gid and member_id = me() and list = 'admins')
$$;

create function can_see_event(eid text) returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from events e where e.id = eid and (
      in_group(e.group_id)
      or exists (select 1 from event_guests g where g.event_id = eid and g.member_id = me())
    )
  )
$$;

create function can_see_venue(vid text) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from venue_groups vg where vg.venue_id = vid and in_group(vg.group_id))
      or exists (select 1 from events e where e.venue_id = vid and can_see_event(e.id))
$$;

-- Does this person take part in a Termin the current user can see? (Guests see who else is answering.)
create function sees_person(mid text) returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from events e where can_see_event(e.id) and (
      exists (select 1 from group_people gp where gp.group_id = e.group_id and gp.member_id = mid and gp.list = 'members')
      or exists (select 1 from event_guests eg where eg.event_id = e.id and eg.member_id = mid)
    )
  )
$$;

create function shares_group(mid text) returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from group_people a join group_people b on a.group_id = b.group_id
    where a.member_id = me() and a.list = 'members' and b.member_id = mid and b.list = 'members'
  )
$$;

-- ───────── Rules ─────────

alter table members enable row level security;
alter table groups enable row level security;
alter table group_people enable row level security;
alter table venues enable row level security;
alter table venue_groups enable row level security;
alter table events enable row level security;
alter table event_guests enable row level security;
alter table history enable row level security;
alter table answers enable row level security;
alter table unread enable row level security;
alter table blockers enable row level security;

create policy "see people" on members for select to authenticated
  using (is_member() or id = me() or sees_person(id));
create policy "add people" on members for insert to authenticated
  with check (is_member() and (not super_admin or is_super()));
create policy "change people" on members for update to authenticated
  using (is_member() or id = me());

-- Column rules a policy can't express: only Super-Admins change roles or e-mails; guests only mark themselves as no longer invited.
create function guard_member_update() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not is_super() and (new.super_admin is distinct from old.super_admin or new.email is distinct from old.email) then
    raise exception 'Keine Berechtigung';
  end if;
  if not is_member() and (new.name, new.hue, new.guest, new.removed) is distinct from (old.name, old.hue, old.guest, old.removed) then
    raise exception 'Keine Berechtigung';
  end if;
  return new;
end $$;
create trigger guard_member_update before update on members for each row execute function guard_member_update();

create policy "see groups" on groups for select to authenticated
  using (is_super() or in_group(id) or exists (select 1 from events e where e.group_id = groups.id and can_see_event(e.id)));
create policy "create groups" on groups for insert to authenticated with check (is_super());
create policy "rename groups" on groups for update to authenticated using (is_super());

create policy "see group lists" on group_people for select to authenticated
  using (is_super() or in_group(group_id) or is_group_admin(group_id)
         or exists (select 1 from events e where e.group_id = group_people.group_id and can_see_event(e.id)));
create policy "add to group lists" on group_people for insert to authenticated
  with check (case list when 'admins' then is_super() when 'members' then is_group_admin(group_id) else in_group(group_id) or is_group_admin(group_id) end);
create policy "remove from group lists" on group_people for delete to authenticated
  using (case list when 'admins' then is_super() when 'members' then is_group_admin(group_id) else in_group(group_id) or is_group_admin(group_id) end);

create policy "see venues" on venues for select to authenticated using (can_see_venue(id));
create policy "create venues" on venues for insert to authenticated with check (is_member());
create policy "edit venues" on venues for update to authenticated using (is_member() and can_see_venue(id));

create policy "see venue sharing" on venue_groups for select to authenticated using (can_see_venue(venue_id));
create policy "share venues" on venue_groups for insert to authenticated with check (in_group(group_id));

create policy "see termine" on events for select to authenticated using (can_see_event(id));
create policy "create termine" on events for insert to authenticated with check (in_group(group_id));
create policy "edit termine" on events for update to authenticated using (in_group(group_id)) with check (in_group(group_id));

create policy "see guests" on event_guests for select to authenticated using (can_see_event(event_id));
create policy "invite guests" on event_guests for insert to authenticated with check (is_member() and can_see_event(event_id));
create policy "uninvite guests" on event_guests for delete to authenticated using (is_member() and can_see_event(event_id));

create policy "see verlauf" on history for select to authenticated using (is_member() and can_see_event(event_id));
create policy "write verlauf" on history for insert to authenticated with check (can_see_event(event_id));

create policy "see answers" on answers for select to authenticated using (can_see_event(event_id));
create policy "give own answer" on answers for insert to authenticated with check (member_id = me() and can_see_event(event_id));
create policy "change own answer" on answers for update to authenticated using (member_id = me()) with check (member_id = me() and can_see_event(event_id));
create policy "remove answers" on answers for delete to authenticated using (member_id = me() or (is_member() and can_see_event(event_id)));

create policy "see own unread" on unread for select to authenticated using (member_id = me());
create policy "notify" on unread for insert to authenticated with check (can_see_event(event_id));
create policy "mark read" on unread for delete to authenticated using (member_id = me());

create policy "see blockers" on blockers for select to authenticated using (member_id = me() or (is_member() and shares_group(member_id)));
create policy "add own blockers" on blockers for insert to authenticated with check (member_id = me() and is_member());
create policy "remove own blockers" on blockers for delete to authenticated using (member_id = me());

grant select, insert, update, delete on all tables in schema public to authenticated;
revoke all on all tables in schema public from anon;

-- ───────── Sign-up allowlist: only e-mails listed in members (and not removed) can create a login. ─────────

create function public.check_allowed() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.members where email = lower(new.email) and not removed) then
    raise exception 'not_allowed';
  end if;
  return new;
end $$;
create trigger check_allowed before insert on auth.users for each row execute function public.check_allowed();

-- ───────── Live updates: the app reloads when any of these change. ─────────

alter publication supabase_realtime add table members, groups, group_people, venues, venue_groups, events, event_guests, history, answers, unread, blockers;
