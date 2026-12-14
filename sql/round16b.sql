-- round 16b: the "add an employee" fix. The first version failed with "not invited", because the app's
-- sign-up gate only lets in addresses that are on the invite list. This version invites the address first,
-- exactly the way an approved account request does, then creates the login.
-- Supabase -> SQL Editor -> New query -> Run. Expect: "Success. No rows returned."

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
