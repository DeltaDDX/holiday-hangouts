-- Holiday RSVP: paste this whole file into the Supabase SQL Editor and run it once.
-- Running it again is safe and keeps all data.

-- Private schema: holds only hashes of device tokens. API roles get no access.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists private.guests (
  token_hash bytea primary key,
  guest_id   uuid not null default gen_random_uuid(),
  created_at timestamptz not null default now()
);
-- One guest can have several devices (see claim_guest).
alter table private.guests drop constraint if exists guests_guest_id_key;
alter table private.guests enable row level security;
revoke all on private.guests from public, anon, authenticated;

-- Public RSVP table. Anyone can read. Nobody writes except through save_rsvp().
create table if not exists public.rsvps (
  guest_id   uuid not null,
  event_id   text not null,
  name       text not null,
  status     text,
  note       text not null default '',
  date_votes text[] not null default '{}',
  updated_at timestamptz not null default now(),
  primary key (guest_id, event_id),
  constraint rsvps_event_id_ok check (event_id ~ '^[a-z0-9-]{1,60}$'),
  constraint rsvps_name_ok check (
    char_length(name) between 1 and 30
    and name !~ '^\s|\s$'
    and name !~ '[0-9@]'
  ),
  constraint rsvps_status_ok check (status is null or status in ('in', 'maybe', 'cant')),
  constraint rsvps_note_ok check (char_length(note) <= 200),
  constraint rsvps_votes_ok check (
    coalesce(array_ndims(date_votes), 1) = 1
    and cardinality(date_votes) <= 5
    and array_position(date_votes, null) is null
    and array_to_string(date_votes, ',') ~
      '^((\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01]))(,(\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01]))){0,4})?$'
  )
);
alter table public.rsvps add column if not exists choice text not null default ''
  constraint rsvps_choice_ok check (choice = '' or choice ~ '^[a-z0-9-]{1,60}$');
alter table public.rsvps enable row level security;
revoke all on public.rsvps from public, anon, authenticated;
grant select on public.rsvps to anon, authenticated;

drop policy if exists rsvps_read on public.rsvps;
create policy rsvps_read on public.rsvps for select to anon, authenticated using (true);

-- The only write path. p_token is 64 lowercase hex characters made on the device.
drop function if exists public.save_rsvp(text, text, text, text, text, text[]);
create or replace function public.save_rsvp(
  p_token text, p_event_id text, p_name text, p_status text, p_note text, p_date_votes text[],
  p_choice text default null
) returns public.rsvps
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_max_guests constant int := 500;
  c_max_events constant int := 60;
  v_hash  bytea;
  v_guest uuid;
  v_name  text := regexp_replace(coalesce(p_name, ''), '^\s+|\s+$', '', 'g');
  v_note  text := coalesce(p_note, '');
  v_votes text[];
  v_row   public.rsvps;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid token' using errcode = '22023';
  end if;
  if p_event_id is null or p_event_id !~ '^[a-z0-9-]{1,60}$' then
    raise exception 'Invalid event id' using errcode = '22023';
  end if;
  if char_length(v_name) not between 1 and 30 then
    raise exception 'Name must be 1 to 30 characters' using errcode = '22023';
  end if;
  if v_name ~ '[0-9@]' then
    raise exception 'Name cannot contain digits or @' using errcode = '22023';
  end if;
  if p_status is not null and p_status not in ('in', 'maybe', 'cant') then
    raise exception 'Invalid status' using errcode = '22023';
  end if;
  if char_length(v_note) > 200 then
    raise exception 'Note must be 200 characters or fewer' using errcode = '22023';
  end if;
  if p_choice <> '' and p_choice !~ '^[a-z0-9-]{1,60}$' then
    raise exception 'Invalid choice' using errcode = '22023';
  end if;
  if coalesce(array_ndims(p_date_votes), 1) <> 1 then
    raise exception 'Invalid date votes' using errcode = '22023';
  end if;
  if exists (
    select 1 from pg_catalog.unnest(coalesce(p_date_votes, '{}')) v
    where v is null or v !~ '^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$'
  ) then
    raise exception 'Date votes must be YYYY-MM-DD' using errcode = '22023';
  end if;
  v_votes := array(select distinct v from pg_catalog.unnest(coalesce(p_date_votes, '{}')) v order by v);
  if pg_catalog.cardinality(v_votes) > 5 then
    raise exception 'At most 5 date votes' using errcode = '22023';
  end if;

  v_hash := pg_catalog.sha256(pg_catalog.convert_to(p_token, 'UTF8'));

  select g.guest_id into v_guest from private.guests g where g.token_hash = v_hash;
  if v_guest is null then
    -- One lock keeps the guest cap exact and makes simultaneous first saves safe.
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('holiday-rsvp-guests'));
    select g.guest_id into v_guest from private.guests g where g.token_hash = v_hash;
    if v_guest is null then
      if (select pg_catalog.count(*) from private.guests) >= c_max_guests then
        raise exception 'Too many guests' using errcode = '22023';
      end if;
      insert into private.guests (token_hash) values (v_hash) returning guest_id into v_guest;
    end if;
  end if;

  if not exists (select 1 from public.rsvps r where r.guest_id = v_guest and r.event_id = p_event_id)
     and (select pg_catalog.count(*) from public.rsvps r where r.guest_id = v_guest) >= c_max_events then
    raise exception 'Too many events for one guest' using errcode = '22023';
  end if;

  insert into public.rsvps as r (guest_id, event_id, name, status, note, date_votes, choice, updated_at)
  values (v_guest, p_event_id, v_name, p_status, v_note, v_votes, coalesce(p_choice, ''), pg_catalog.now())
  on conflict (guest_id, event_id) do update
    set name = excluded.name, status = excluded.status, note = excluded.note,
        date_votes = excluded.date_votes, choice = coalesce(p_choice, r.choice), updated_at = excluded.updated_at
  returning r.* into v_row;

  update public.rsvps r set name = v_name where r.guest_id = v_guest and r.name <> v_name;

  return v_row;
end;
$$;

revoke execute on function public.save_rsvp(text, text, text, text, text, text[], text) from public, anon, authenticated;
grant execute on function public.save_rsvp(text, text, text, text, text, text[], text) to anon, authenticated;

-- Lets a new device continue as an existing guest after the person confirms "that's me".
-- There is no login, so this trusts the answer: anyone who gives the same name can do it.
create or replace function public.claim_guest(p_token text, p_guest_id uuid, p_name text) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_max_devices constant int := 500;
  v_hash    bytea;
  v_current uuid;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid token' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.rsvps r
    where r.guest_id = p_guest_id and pg_catalog.lower(r.name) = pg_catalog.lower(pg_catalog.btrim(p_name))
  ) then
    raise exception 'No guest with that name' using errcode = '22023';
  end if;

  v_hash := pg_catalog.sha256(pg_catalog.convert_to(p_token, 'UTF8'));
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('holiday-rsvp-guests'));
  select g.guest_id into v_current from private.guests g where g.token_hash = v_hash;

  if v_current = p_guest_id then
    return p_guest_id;
  end if;
  if exists (select 1 from public.rsvps r where r.guest_id = v_current) then
    raise exception 'This device already has answers' using errcode = '22023';
  end if;
  if v_current is null and (select pg_catalog.count(*) from private.guests) >= c_max_devices then
    raise exception 'Too many guests' using errcode = '22023';
  end if;

  insert into private.guests (token_hash, guest_id) values (v_hash, p_guest_id)
  on conflict (token_hash) do update set guest_id = excluded.guest_id;
  return p_guest_id;
end;
$$;

revoke execute on function public.claim_guest(text, uuid, text) from public, anon, authenticated;
grant execute on function public.claim_guest(text, uuid, text) to anon, authenticated;
