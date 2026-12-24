-- round 20: employee points — the model Yassin described on Dec 24.
--
-- Attendance on time +5, late 0, late past the grace period -5.
-- Task delivered on time +5, late 0, late past the grace period -5.
-- A suggestion the company accepts as useful +10.
-- An admin can add or take points from anyone, with a written reason.
-- An admin sets a floor and a review period: whoever is under the floor is flagged for him.
-- Nothing is ever taken off a salary here. The floor only names people; the admin decides.
--
-- Grace periods, the floor and the review period are rows in point_settings, edited inside the
-- app. The numbers above are the starting defaults, not constants.
--
-- Safe to run twice, and it cleans up the earlier points model if that one was ever run:
-- it drops point_bands / point_payouts and the two functions that turned points into money.
--
-- After this runs, the «النقاط» page works. Before it, the page says it is waiting for it.

-- ===== 1. when a task was actually finished ===================================
-- A finished task has to keep counting in the month it was finished, and updated_at moves every
-- time anyone edits the task, so the finish time gets its own column.
alter table public.tasks add column if not exists done_at timestamptz;

create or replace function public.tasks_done_at() returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    if new.status = 'done' then new.done_at := coalesce(new.done_at, now()); end if;
  elsif new.status = 'done' and old.status is distinct from 'done' then
    new.done_at := now();
  elsif new.status is distinct from 'done' then
    new.done_at := null;
  else
    new.done_at := coalesce(old.done_at, new.done_at);   -- still done: keep the first finish time
  end if;
  return new;
end $$;

drop trigger if exists tasks_done_at_t on public.tasks;
create trigger tasks_done_at_t before insert or update on public.tasks
  for each row execute function public.tasks_done_at();

-- tasks finished before this ran: the last edit is the closest thing we have to a finish time
update public.tasks set done_at = updated_at where status = 'done' and done_at is null;

-- what a task is worth, and how long it gets. The admin sets both on the task itself.
-- estimate_value / estimate_unit are the same columns the Dec 17 work (round17) adds, so the two
-- can live together; points_value is new.
alter table public.tasks add column if not exists points_value int;
alter table public.tasks add column if not exists estimate_value numeric;
alter table public.tasks add column if not exists estimate_unit text default 'days';
alter table public.tasks add column if not exists due_at timestamptz;
update public.tasks set points_value = 5 where points_value is null;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'tasks_points_value_chk') then
    alter table public.tasks add constraint tasks_points_value_chk check (points_value is null or points_value between 1 and 100);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'tasks_estimate_unit_chk') then
    alter table public.tasks add constraint tasks_estimate_unit_chk check (estimate_unit is null or estimate_unit in ('hours','days'));
  end if;
end $$;

-- the deadline: the duration the admin typed, counted from the moment the task was created.
-- A task with no duration keeps whatever date it already had.
create or replace function public.tasks_deadline() returns trigger language plpgsql as $$
begin
  if new.estimate_value is not null and new.estimate_value > 0 then
    new.due_at := coalesce(new.created_at, now())
      + make_interval(secs => (new.estimate_value * (case when new.estimate_unit = 'hours' then 3600 else 86400 end))::double precision);
    new.due_date := (new.due_at at time zone 'Africa/Cairo')::date;
  elsif new.due_date is not null then
    new.due_at := ((new.due_date + time '23:59:59')::timestamp at time zone 'Africa/Cairo');
  else
    new.due_at := null;
  end if;
  return new;
end $$;

drop trigger if exists tasks_deadline_t on public.tasks;
create trigger tasks_deadline_t before insert or update on public.tasks
  for each row execute function public.tasks_deadline();

-- the tasks that already exist get a deadline from the date they already have
update public.tasks set due_at = ((due_date + time '23:59:59')::timestamp at time zone 'Africa/Cairo')
 where due_date is not null and due_at is null;

-- ===== 2. the settings the admin edits inside the app ========================
create table if not exists public.point_settings (
  id int primary key default 1 check (id = 1),
  att_grace_minutes int not null default 15 check (att_grace_minutes between 0 and 240),
  task_grace_hours int not null default 24 check (task_grace_hours between 0 and 720),
  threshold int not null default 1000 check (threshold between 0 and 100000),
  review_months int not null default 2 check (review_months between 1 and 12),
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
insert into public.point_settings (id) values (1) on conflict (id) do nothing;

-- ===== 3. the rules: one row per thing that can happen =======================
create table if not exists public.point_rules (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 60),
  event text not null,
  points int not null default 0 check (points between -100 and 100),
  active boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

-- if the earlier defaults are sitting there, they go first: their numbers contradict this model
-- (it scored lateness -2 and had no grace rows at all), and nobody has used them in the app.
delete from public.point_rules r
 where exists (select 1 from public.point_rules x where x.event = 'leave_approved')
   and not exists (select 1 from public.point_rules y where y.event = 'att_late_grace');

-- a task is worth its own value now, not a fixed rule, so the three task rules go
delete from public.point_rules where event in ('task_on_time','task_late','task_late_grace');

-- the earlier model had a different set of events; replace the constraint with this one
alter table public.point_rules drop constraint if exists point_rules_event_check;
alter table public.point_rules add constraint point_rules_event_check check (event in
  ('att_on_time','att_late','att_late_grace','att_absent','suggestion'));

-- one default rule per event, only where the event has no rule yet
insert into public.point_rules (name, event, points, active)
select v.name, v.event, v.points, true
from (values
  ('حضور في الميعاد',            'att_on_time',      5),
  ('تأخير في حدود السماح',        'att_late',         0),
  ('تأخير بعد السماح',           'att_late_grace',  -5),
  ('غياب',                      'att_absent',       0),
  ('اقتراح مفيد اتقبل',          'suggestion',      10)
) v(name, event, points)
where not exists (select 1 from public.point_rules r where r.event = v.event);

-- ===== 4. one manual adjustment, or one accepted suggestion ==================
create table if not exists public.point_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  points int not null check (points <> 0 and points between -1000 and 1000),
  reason text not null check (char_length(btrim(reason)) between 2 and 300),
  month text not null default to_char((now() at time zone 'Africa/Cairo'), 'YYYY-MM')
    check (month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
alter table public.point_entries add column if not exists kind text not null default 'manual';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'point_entries_kind_check') then
    begin
      alter table public.point_entries add constraint point_entries_kind_check
        check (kind in ('manual','suggestion'));
    exception when others then
      raise notice 'point_entries_kind_check not added (%)', sqlerrm;
    end;
  end if;
end $$;

-- ===== 5. the earlier model turned points into payroll money. It goes. =======
drop function if exists public.points_apply(uuid, text);
drop function if exists public.points_apply_ready(text);
drop table if exists public.point_payouts;
drop table if exists public.point_bands;

-- ===== 6. who may touch what ================================================
alter table public.point_settings enable row level security;
alter table public.point_rules enable row level security;
alter table public.point_entries enable row level security;

revoke all on public.point_settings from anon;
revoke all on public.point_rules from anon;
revoke all on public.point_entries from anon;
grant select, insert, update on public.point_settings to authenticated;
grant select, insert, update, delete on public.point_rules to authenticated;
grant select, insert, update, delete on public.point_entries to authenticated;

drop policy if exists "psettings read" on public.point_settings;
create policy "psettings read" on public.point_settings for select to authenticated
  using (public.is_member());

drop policy if exists "psettings admin" on public.point_settings;
create policy "psettings admin" on public.point_settings for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "prules admin" on public.point_rules;
create policy "prules admin" on public.point_rules for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "pentries admin" on public.point_entries;
create policy "pentries admin" on public.point_entries for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- ===== 7. the calculation ===================================================
-- One row per thing that happened in a month. Attendance and tasks are only judged when there is
-- something to judge against: a required time for that day, a due date for that task.
--
-- Attendance: the first check-in of the Cairo day. At or before the required time = on time.
-- After it, but inside the grace minutes = late. Past that = late past the grace period.
-- Task: the due date is the whole day, so anything finished before midnight at the end of it is on
-- time; then the grace hours; then late past the grace period.
-- Absence: a day the admin asked for attendance, the person is on the required list (employees),
-- never checked in, was not on approved leave, the day is not in the future, and the account
-- already existed. Worth 0 by default: it is there so the admin sees the day, not to punish it.
create or replace function public.points_calc(p_month text)
returns table (user_id uuid, ev text, pts int, ts timestamptz, ref uuid, note text, actor uuid)
language plpgsql security definer set search_path = public as $$
declare
  m_start date; m_end date; today date;
  g_att int; g_task int;
  v_on int; v_late int; v_lg int; v_abs int;
begin
  if p_month is null or p_month !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then raise exception 'bad month'; end if;
  m_start := (p_month || '-01')::date;
  m_end   := (m_start + interval '1 month')::date;
  today   := (now() at time zone 'Africa/Cairo')::date;

  select coalesce(att_grace_minutes, 15), coalesce(task_grace_hours, 24)
    into g_att, g_task from public.point_settings where id = 1;
  g_att := coalesce(g_att, 15); g_task := coalesce(g_task, 24);

  select coalesce(sum(r.points), 0) into v_on    from public.point_rules r where r.event = 'att_on_time'     and r.active;
  select coalesce(sum(r.points), 0) into v_late  from public.point_rules r where r.event = 'att_late'        and r.active;
  select coalesce(sum(r.points), 0) into v_lg    from public.point_rules r where r.event = 'att_late_grace'  and r.active;
  select coalesce(sum(r.points), 0) into v_abs   from public.point_rules r where r.event = 'att_absent'      and r.active;

  -- attendance: the first check-in of each Cairo day, against that day's required time
  return query
  with att as (
    select a.user_id as uid,
           (a.check_in at time zone 'Africa/Cairo')::date as day,
           min(a.check_in) as first_in
    from public.attendance a
    where (a.check_in at time zone 'Africa/Cairo') >= m_start::timestamp
      and (a.check_in at time zone 'Africa/Cairo') <  m_end::timestamp
    group by 1, 2
  ), judged as (
    select att.uid, att.first_in,
           ((req.day + req.required_time)::timestamp at time zone 'Africa/Cairo') as deadline
    from att
    join public.attendance_required req on req.day = att.day
  )
  select j.uid, x.ev,
         case x.ev when 'att_on_time' then v_on when 'att_late' then v_late else v_lg end,
         j.first_in, null::uuid, null::text, null::uuid
  from judged j
  cross join lateral (select case
      when j.first_in <= j.deadline then 'att_on_time'
      when j.first_in <= j.deadline + make_interval(mins => g_att) then 'att_late'
      else 'att_late_grace' end as ev) x;

  -- absence: a required day, on the list, no check-in, no approved leave
  return query
  select p.id, 'att_absent'::text, v_abs,
         ((req.day)::timestamp at time zone 'Africa/Cairo'),
         null::uuid, null::text, null::uuid
  from public.attendance_required req
  join public.profiles p
    on p.role = 'employee'
   and p.disabled_at is null
   and (p.created_at at time zone 'Africa/Cairo')::date < req.day
  where req.day >= m_start and req.day < m_end and req.day <= today
    and not exists (select 1 from public.attendance a
                    where a.user_id = p.id
                      and (a.check_in at time zone 'Africa/Cairo')::date = req.day)
    and not exists (select 1 from public.leaves l
                    where l.user_id = p.id and l.status = 'approved'
                      and l.start_date <= req.day and l.end_date >= req.day);

  -- tasks finished in this month. Each one is worth the value the admin put on it: the full value
  -- on time, nothing inside the grace, and the value taken back past the grace. The deadline is the
  -- task's own: the duration counted from when it was created, or the date it already had.
  return query
  select t.assigned_to, x.ev,
         case x.ev when 'task_on_time' then v.val when 'task_late' then 0 else -v.val end,
         coalesce(t.done_at, t.updated_at), t.id, t.title, null::uuid
  from public.tasks t
  cross join lateral (
    select coalesce(t.due_at, ((t.due_date + 1)::timestamp at time zone 'Africa/Cairo')) as deadline
  ) d
  cross join lateral (select coalesce(t.points_value, 5) as val) v
  cross join lateral (select case
      when coalesce(t.done_at, t.updated_at) < d.deadline then 'task_on_time'
      when coalesce(t.done_at, t.updated_at) < d.deadline + make_interval(hours => g_task) then 'task_late'
      else 'task_late_grace' end as ev) x
  where t.status = 'done'
    and t.assigned_to is not null
    and d.deadline is not null
    and (coalesce(t.done_at, t.updated_at) at time zone 'Africa/Cairo') >= m_start::timestamp
    and (coalesce(t.done_at, t.updated_at) at time zone 'Africa/Cairo') <  m_end::timestamp;

  -- manual adjustments and accepted suggestions, in the month the admin put them in
  return query
  select e.user_id,
         case when e.kind = 'suggestion' then 'suggestion' else 'manual' end,
         e.points, e.created_at, e.id, e.reason, e.created_by
  from public.point_entries e
  where e.month = p_month;
end $$;

-- ===== 8. a range of months, in one call ====================================
-- Used by the per-person tab and by a person's own card. Never called by the browser directly.
create or replace function public.points_period(p_month text, p_n int)
returns table (mon text, user_id uuid, ev text, pts int, ts timestamptz, ref uuid, note text, actor uuid)
language sql stable security definer set search_path = public as $$
  select mo.m, c.user_id, c.ev, c.pts, c.ts, c.ref, c.note, c.actor
  from (select to_char(d, 'YYYY-MM') as m
        from generate_series(((p_month || '-01')::date - make_interval(months => greatest(1, p_n) - 1)),
                             (p_month || '-01')::date, interval '1 month') d) mo
  cross join lateral public.points_calc(mo.m) c
$$;

-- ===== 9. what the app reads ================================================
-- one person's month, point by point. Self, or an admin. Nobody else, ever.
create or replace function public.points_ledger(p_user uuid, p_month text)
returns table (ev text, pts int, ts timestamptz, ref uuid, note text, actor uuid)
language plpgsql security definer set search_path = public as $$
begin
  if p_user is null then raise exception 'bad user'; end if;
  if not (p_user = auth.uid() or public.is_admin()) then raise exception 'not allowed'; end if;
  return query
  select c.ev, c.pts, c.ts, c.ref, c.note, c.actor
  from public.points_calc(p_month) c
  where c.user_id = p_user
  order by c.ts desc nulls last;
end $$;

-- the team ranking for one month: name and points only, never anyone else's breakdown.
-- admins are not on it (they are not on the attendance list either), disabled accounts are not on it.
create or replace function public.points_board(p_month text)
returns table (user_id uuid, pts int, rk int)
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_member() then raise exception 'not allowed'; end if;
  return query
  with tot as (
    select p.id as uid, coalesce(sum(c.pts), 0)::int as tpts
    from public.profiles p
    left join public.points_calc(p_month) c on c.user_id = p.id
    where p.role <> 'admin' and p.disabled_at is null
    group by p.id
  )
  select tot.uid, tot.tpts, (rank() over (order by tot.tpts desc))::int
  from tot
  order by tot.tpts desc, tot.uid;
end $$;

-- admin: every person, earned and deducted, this month and over the review period, and whether
-- the period leaves them under the floor. This is the per-person tab.
create or replace function public.points_summary(p_month text)
returns table (user_id uuid, m_earned int, m_deducted int, m_net int,
               p_earned int, p_deducted int, p_net int,
               under_line boolean, threshold int, months int, first_month text, last_month text)
language plpgsql security definer set search_path = public as $$
declare v_n int; v_th int; v_first text;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  if p_month is null or p_month !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then raise exception 'bad month'; end if;
  select coalesce(s.review_months, 2), coalesce(s.threshold, 1000) into v_n, v_th
    from public.point_settings s where s.id = 1;
  v_n := coalesce(v_n, 2); v_th := coalesce(v_th, 1000);
  v_first := to_char(((p_month || '-01')::date - make_interval(months => v_n - 1)), 'YYYY-MM');

  return query
  with rws as (select * from public.points_period(p_month, v_n)),
  agg as (
    select p.id as uid,
      coalesce(sum(case when r.pts > 0 and r.mon = p_month then r.pts end), 0)::int as m_e,
      coalesce(sum(case when r.pts < 0 and r.mon = p_month then -r.pts end), 0)::int as m_d,
      coalesce(sum(case when r.mon = p_month then r.pts end), 0)::int as m_n,
      coalesce(sum(case when r.pts > 0 then r.pts end), 0)::int as p_e,
      coalesce(sum(case when r.pts < 0 then -r.pts end), 0)::int as p_d,
      coalesce(sum(r.pts), 0)::int as p_n
    from public.profiles p
    left join rws r on r.user_id = p.id
    where p.role <> 'admin' and p.disabled_at is null
    group by p.id
  )
  select a.uid, a.m_e, a.m_d, a.m_n, a.p_e, a.p_d, a.p_n,
         (a.p_n < v_th), v_th, v_n, v_first, p_month
  from agg a
  order by a.p_n desc, a.uid;
end $$;

-- the caller's own numbers: this month, the review period, the floor, and their place.
create or replace function public.points_me(p_month text)
returns table (pts int, earned int, deducted int, rk int, total int,
               p_earned int, p_deducted int, p_net int, under_line boolean,
               threshold int, months int, first_month text, last_month text)
language plpgsql security definer set search_path = public as $$
declare v_uid uuid; v_n int; v_th int; v_first text;
begin
  if not public.is_member() then raise exception 'not allowed'; end if;
  if p_month is null or p_month !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then raise exception 'bad month'; end if;
  v_uid := auth.uid();
  select coalesce(s.review_months, 2), coalesce(s.threshold, 1000) into v_n, v_th
    from public.point_settings s where s.id = 1;
  v_n := coalesce(v_n, 2); v_th := coalesce(v_th, 1000);
  v_first := to_char(((p_month || '-01')::date - make_interval(months => v_n - 1)), 'YYYY-MM');

  return query
  with rws as (select * from public.points_period(p_month, v_n) where user_id = v_uid),
  mine as (
    select coalesce(sum(case when r.pts > 0 and r.mon = p_month then r.pts end), 0)::int as m_e,
           coalesce(sum(case when r.pts < 0 and r.mon = p_month then -r.pts end), 0)::int as m_d,
           coalesce(sum(case when r.mon = p_month then r.pts end), 0)::int as m_n,
           coalesce(sum(case when r.pts > 0 then r.pts end), 0)::int as p_e,
           coalesce(sum(case when r.pts < 0 then -r.pts end), 0)::int as p_d,
           coalesce(sum(r.pts), 0)::int as p_n
    from rws r
  )
  select mine.m_n, mine.m_e, mine.m_d,
         (select b.rk from public.points_board(p_month) b where b.user_id = v_uid),
         (select count(*)::int from public.points_board(p_month)),
         mine.p_e, mine.p_d, mine.p_n,
         (mine.p_n < v_th), v_th, v_n, v_first, p_month
  from mine;
end $$;

-- ===== 10. calls ============================================================
revoke all on function public.points_calc(text) from public;
revoke all on function public.points_calc(text) from anon;
revoke all on function public.points_calc(text) from authenticated;
revoke all on function public.points_period(text, int) from public;
revoke all on function public.points_period(text, int) from anon;
revoke all on function public.points_period(text, int) from authenticated;
grant execute on function public.points_ledger(uuid, text) to authenticated;
grant execute on function public.points_board(text) to authenticated;
grant execute on function public.points_summary(text) to authenticated;
grant execute on function public.points_me(text) to authenticated;
