-- round 18: the sign-in lockout is 2 minutes instead of 15.
-- Nothing else about the lockout changes: still 5 wrong passwords on one account,
-- still one in-app alert to every admin (and the push that goes with it), same
-- table, same function names. Run this once in the Supabase SQL editor.
-- Safe to run twice.
--
-- The app carries the same number in js/store.js (LOCK_MIN), and it is the app that
-- actually holds the person's screen closed; this function is the shared counter
-- behind it. Change both together, or a wrong try after the app's two minutes can
-- still be answered with "locked" from here.

create table if not exists public.login_attempts (
  email text primary key, n int not null default 0, locked_until timestamptz, updated_at timestamptz default now()
);
alter table public.login_attempts enable row level security;   -- no policies: only the function below touches it

create or replace function public.report_failed_login(p_email text) returns json
language plpgsql security definer set search_path = public as $$
declare r public.login_attempts; uid uuid;
begin
  p_email := lower(p_email);
  insert into public.login_attempts(email, n) values (p_email, 1)
    on conflict (email) do update set
      n = case when public.login_attempts.locked_until is not null and public.login_attempts.locked_until <= now() then 1 else public.login_attempts.n + 1 end,
      locked_until = case when public.login_attempts.locked_until <= now() then null else public.login_attempts.locked_until end,
      updated_at = now()
    returning * into r;
  if r.n >= 5 and (r.locked_until is null) then
    update public.login_attempts set locked_until = now() + interval '2 minutes' where email = p_email returning * into r;
    select id into uid from public.profiles where lower(email) = p_email;
    if uid is not null then   -- in-app alert to every admin; an edge function on this insert sends the e-mail
      insert into public.notifications(user_id, kind, ref, subject, actor, read)
        select id, 'login_locked', 'home', '', uid, false from public.profiles where role = 'admin';
    end if;
  end if;
  return json_build_object('n', r.n, 'locked', r.locked_until is not null and r.locked_until > now());
end $$;
grant execute on function public.report_failed_login(text) to anon, authenticated;

-- The admin alert's push text says two minutes now (it said ١٥). Same function as
-- sql/round14.sql, one line of copy changed.
create or replace function public.push_on_notification() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_name  text;
  v_title text;
  v_body  text;
  v_sub   text := coalesce(new.subject, '');
  v_msg   text;
  v_task  text;
  v_type  text;
begin
  select coalesce(nullif(btrim(p.name), ''), split_part(p.email, '@', 1))
    into v_name from public.profiles p where p.id = new.actor;
  v_name := coalesce(v_name, 'زميل');

  v_msg  := case when length(v_sub) > 90 then left(v_sub, 90) || '…' else v_sub end;
  v_task := case when length(v_sub) > 60 then left(v_sub, 60) || '…' else v_sub end;

  case new.kind
    when 'broadcast' then
      v_title := 'بث للفريق';
      v_body  := v_name || ': ' || v_msg;
    when 'star' then
      v_title := 'نجم الأسبوع';
      v_body  := 'اختارك ' || v_name || ' نجم الأسبوع.';
    when 'chat' then
      v_title := 'رسالة جديدة';
      v_body  := v_name || ': ' || v_msg;
    when 'task_assigned' then
      v_title := 'Task جديد';
      v_body  := 'كلّفك ' || v_name || ' بـTask: ' || v_task;
    when 'task_team' then
      v_title := 'Task للفريق';
      v_body  := 'Task جديد للفريق من ' || v_name || ': ' || v_task;
    when 'task_moved' then
      v_title := 'Task محوّل إليك';
      v_body  := 'حوّل ' || v_name || ' إليك Task: ' || v_task;
    when 'task_comment' then
      v_title := 'تعليق على Task';
      v_body  := v_name || ' علّق على Task: ' || v_task;
    when 'task_done' then
      v_title := 'Task مكتمل';
      v_body  := 'أكمل ' || v_name || ' Task: ' || v_task;
    when 'task_ack' then
      v_title := 'Task تم استلامه';
      v_body  := 'أكّد ' || v_name || ' استلام Task: ' || v_task;
    when 'leave_req' then
      v_title := 'طلب إجازة';
      v_type  := case v_sub
                   when 'annual' then 'إجازة سنوية'
                   when 'sick' then 'إجازة مرضية'
                   when 'unpaid' then 'إجازة بدون مرتب'
                   when 'emergency' then 'إجازة عارضة'
                   else 'إجازة' end;
      v_body  := v_name || ' طلب ' || v_type || '.';
    when 'leave_decided' then
      v_title := 'قرار على إجازتك';
      v_body  := case v_sub when 'approved' then 'قبل ' || v_name || ' طلب إجازتك.'
                            else 'رفض ' || v_name || ' طلب إجازتك.' end;
    when 'resign_req' then
      v_title := 'استقالة';
      v_body  := v_name || ' قدّم استقالة.';
    when 'resign_decided' then
      v_title := 'قرار على استقالتك';
      v_body  := case v_sub when 'accepted' then 'قبل ' || v_name || ' استقالتك.'
                            else 'رفض ' || v_name || ' استقالتك.' end;
    when 'expense_req' then
      v_title := 'طلب مصروف';
      v_body  := v_name || ' طلب مصروف أو سلفة.';
    when 'expense_decided' then
      v_title := 'قرار على طلب المصروف';
      v_body  := case v_sub when 'approved' then 'قبل ' || v_name || ' طلب المصروف.'
                            when 'settled'  then 'تم صرف طلب المصروف.'
                            else 'رفض ' || v_name || ' طلب المصروف.' end;
    when 'login_locked' then
      v_title := 'تنبيه دخول';
      v_body  := v_name || ': خمس محاولات دخول فاشلة، والحساب مقفول دقيقتين.';
    when 'account_request' then
      v_title := 'طلب حساب جديد';
      v_body  := 'طلب حساب جديد للإيميل ' || v_sub || '.';
    when 'task_due' then
      v_title := 'Task قرب ميعاده';
      v_body  := 'Task ' || v_task || ' ميعاده بكرة.';
    else
      v_title := 'Shadows';
      v_body  := v_msg;
  end case;

  perform public.enqueue_push(new.user_id, v_title, v_body, new.ref);
  return new;
end $$;
