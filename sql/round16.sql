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
