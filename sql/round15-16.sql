-- Shadows CRM — one paste for everything still waiting on the server.
-- Part 1: clear a page, teams, mark everyone present, admin notes, and the profile rules (the v132 block).
-- Part 2: Drive link on tasks, sending a task to a team, client platform links, adding an employee (the v134 block).
-- Order matters and every line is safe to run twice.
-- Supabase -> SQL Editor -> New query -> paste all of it -> Run. Expect: "Success. No rows returned."

-- ============================ PART 1 ============================
-- round 15 — one paste. Adds: the "clear this page" action, the teams table, and the
-- admin-only rules for names and job titles. Safe to run twice.
-- Run in Supabase -> SQL Editor -> New query -> Run. Expect: "Success. No rows returned."

-- 1) Clear a page (tasks, notifications, broadcasts, stars, attendance). Admin only, checked on the server.
--    Notifications clears only the caller's own. Returns the number of rows removed and logs one line.
create or replace function public.clear_page(p_page text)
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not public.is_admin() then raise exception 'not_admin'; end if;
  if p_page = 'tasks' then
    delete from public.tasks where true; get diagnostics n = row_count;
  elsif p_page = 'notifications' then
    delete from public.notifications where user_id = auth.uid(); get diagnostics n = row_count;
  elsif p_page = 'broadcasts' then
    delete from public.broadcasts where true; get diagnostics n = row_count;
  elsif p_page = 'attendance' then
    delete from public.attendance where true; get diagnostics n = row_count;
  elsif p_page = 'stars' then
    delete from public.stars where true; get diagnostics n = row_count;
  else
    raise exception 'bad_page';
  end if;
  insert into public.activity_log (actor, action, kind, label) values (auth.uid(), 'delete', 'clear', p_page || ': ' || n::text);
  return n;
end $$;
revoke all on function public.clear_page(text) from public;
grant execute on function public.clear_page(text) to authenticated;

-- 2) Teams: the admin creates them, nothing is pre-made. Everyone reads, only admins add / rename / remove.
create table if not exists public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);
alter table public.teams add column if not exists name text;
alter table public.teams add column if not exists created_at timestamptz not null default now();
alter table public.teams drop constraint if exists teams_name_len;
alter table public.teams add constraint teams_name_len check (char_length(btrim(name)) between 1 and 40);
create unique index if not exists teams_name_uniq on public.teams (lower(btrim(name)));
alter table public.teams enable row level security;
drop policy if exists "teams read" on public.teams;
create policy "teams read" on public.teams for select to authenticated using (public.is_member());
drop policy if exists "teams insert" on public.teams;
create policy "teams insert" on public.teams for insert to authenticated with check (public.is_admin());
drop policy if exists "teams update" on public.teams;
create policy "teams update" on public.teams for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "teams delete" on public.teams;
create policy "teams delete" on public.teams for delete to authenticated using (public.is_admin());
grant select, insert, update, delete on public.teams to authenticated;

-- A team that still has people in it cannot be deleted (the app blocks it first; this is the server's own check).
create or replace function public.guard_team_delete() returns trigger language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  select count(*) into n from public.profiles where team = old.id::text;
  if n > 0 then raise exception 'team has % people', n; end if;
  return old;
end $$;
drop trigger if exists guard_team_delete on public.teams;
create trigger guard_team_delete before delete on public.teams for each row execute function public.guard_team_delete();

-- 3) Profile edits: managers still set a person's team; a person still edits their own name and title;
--    changing someone else's name or job title is admin only. (Job title column already exists.)
alter table public.profiles add column if not exists job_title text;
alter table public.profiles add column if not exists name text;
create or replace function public.guard_profile_update() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;
  if new.role is distinct from old.role then
    if not public.is_admin() or old.role = 'admin' or new.role not in ('employee','manager') or old.id = auth.uid() then
      raise exception 'role change not allowed';
    end if;
  end if;
  if new.team is distinct from old.team then
    if not public.is_manager() or old.id = auth.uid() then raise exception 'team change not allowed'; end if;
  end if;
  if (new.name is distinct from old.name or new.job_title is distinct from old.job_title) and old.id <> auth.uid() then
    if not public.is_admin() then raise exception 'name change not allowed'; end if;
  end if;
  if new.email is distinct from old.email or new.id is distinct from old.id then raise exception 'not allowed'; end if;
  return new;
end $$;
drop trigger if exists guard_profile_update on public.profiles;
create trigger guard_profile_update before update on public.profiles for each row execute function public.guard_profile_update();

-- 4) "Mark everyone present" for a day: admin only, fills only people with no time recorded that Cairo day.
--    The app sends the ids it is about to fill, so the screen and the server agree on who is missing.
create or replace function public.attendance_stamp() returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    if new.check_in is null or not (public.is_admin() and new.user_id is distinct from auth.uid()) then new.check_in := now(); end if;
    if new.check_in > now() then new.check_in := now(); end if;
    new.check_out := null;
  else new.user_id := old.user_id; new.check_in := old.check_in;
       if old.check_out is not null then new.check_out := old.check_out; else new.check_out := now(); end if;
  end if;
  return new;
end $$;
create or replace function public.mark_all_present(p_ids uuid[], p_at timestamptz default null)
returns integer language plpgsql security definer set search_path = public as $$
declare n integer := 0; u uuid; t timestamptz := least(coalesce(p_at, now()), now());
begin
  if not public.is_admin() then raise exception 'not_admin'; end if;
  foreach u in array coalesce(p_ids, '{}'::uuid[]) loop
    if exists (select 1 from public.profiles p where p.id = u and p.disabled_at is null)
       and not exists (select 1 from public.attendance a
                       where a.user_id = u
                         and (a.check_in at time zone 'Africa/Cairo')::date = (t at time zone 'Africa/Cairo')::date)
    then
      insert into public.attendance (user_id, check_in) values (u, t);
      n := n + 1;
    end if;
  end loop;
  insert into public.activity_log (actor, action, kind, label) values (auth.uid(), 'create', 'attendance', 'mark all: ' || n::text);
  return n;
end $$;
revoke all on function public.mark_all_present(uuid[], timestamptz) from public;
grant execute on function public.mark_all_present(uuid[], timestamptz) to authenticated;

-- 5) Private notes an admin keeps about a person. Admin only, on the server: employees never see these rows.
create table if not exists public.staff_notes (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  note text,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.staff_notes enable row level security;
drop policy if exists "staff_notes admin" on public.staff_notes;
create policy "staff_notes admin" on public.staff_notes for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select, insert, update, delete on public.staff_notes to authenticated;

-- ============================ PART 2 ============================
-- round 16 — one paste. Marwan's additions: a Drive link on a task, sending a task to a whole team,
-- client platform links, and adding an employee from inside the app. Safe to run twice.
-- Supabase -> SQL Editor -> New query -> Run. Expect: "Success. No rows returned."

-- 1) A task can carry a Drive link.
alter table public.tasks add column if not exists drive_link text;
alter table public.tasks drop constraint if exists tasks_drive_link_ck;
alter table public.tasks add constraint tasks_drive_link_ck
  check (drive_link is null or (drive_link ~* '^https?://[^[:space:]]+$' and char_length(drive_link) <= 600));

-- 2) A task can be sent to one team instead of one person or everyone.
create table if not exists public.teams (id uuid primary key default gen_random_uuid(), name text not null, created_at timestamptz not null default now());
alter table public.tasks add column if not exists team_id uuid references public.teams(id) on delete set null;

-- 3) Client platform links live on client_materials with kind 'social' (title = platform, url = link).
alter table public.client_materials drop constraint if exists client_materials_kind_check;
alter table public.client_materials add constraint client_materials_kind_check check (kind in ('photo','video','link','social'));

-- 4) Add an employee from inside the app: admin only. Creates the login with the password the admin
--    types, then fills the profile. Same shape as an approved account request.
create or replace function public.admin_create_account(
  p_email text, p_password text, p_name text, p_job_title text default null,
  p_role text default 'employee', p_team text default null)
returns uuid language plpgsql security definer set search_path = public, auth, extensions as $$
declare em text := lower(trim(coalesce(p_email, '')));
        nm text := trim(coalesce(p_name, ''));
        uid uuid := gen_random_uuid();
begin
  if not public.is_admin() then raise exception 'not_admin'; end if;
  if em !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'bad_email'; end if;
  if char_length(coalesce(p_password, '')) < 8 then raise exception 'short_password'; end if;
  if nm = '' then raise exception 'bad_name'; end if;
  if coalesce(p_role, 'employee') not in ('employee','manager') then raise exception 'bad_role'; end if;
  if exists (select 1 from auth.users where lower(email) = em) then raise exception 'account_exists'; end if;

  -- the sign-up gate only lets in addresses on the invite list, so invite first (same as an approved request)
  if not exists (select 1 from public.invited_emails where lower(email) = em) then
    insert into public.invited_emails (email) values (em);
  end if;

  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                          confirmation_token, recovery_token, email_change, email_change_token_new,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', em,
          crypt(p_password, gen_salt('bf')), now(), '', '', '', '',
          '{"provider":"email","providers":["email"]}',
          jsonb_build_object('name', nm, 'job_title', p_job_title), now(), now());

  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), uid, uid::text, jsonb_build_object('sub', uid::text, 'email', em), 'email', now(), now(), now());

  insert into public.profiles (id, email, name, job_title, role, team)
  values (uid, em, nm, nullif(trim(coalesce(p_job_title, '')), ''), coalesce(p_role, 'employee'), nullif(trim(coalesce(p_team, '')), ''))
  on conflict (id) do update set email = excluded.email, name = excluded.name,
    job_title = excluded.job_title, role = excluded.role, team = excluded.team;

  insert into public.activity_log (actor, action, kind, label)
  values (auth.uid(), 'create', 'profile', 'added employee: ' || nm || ' <' || em || '>');
  return uid;
end $$;
revoke all on function public.admin_create_account(text, text, text, text, text, text) from public;
grant execute on function public.admin_create_account(text, text, text, text, text, text) to authenticated;
