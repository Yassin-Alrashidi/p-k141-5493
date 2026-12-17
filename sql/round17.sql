-- round17 — التقدير بالساعات/أيام + وقت التسليم على المهام.
-- يتشغّل مرة واحدة من Supabase SQL Editor. التطبيق بيشتغل من غيرها، والحقول
-- بتظهر معطّلة برسالة لحد ما تتشغّل (زي نمط round15/16).

alter table public.tasks
  add column if not exists estimate_value numeric,
  add column if not exists estimate_unit  text default 'days',
  add column if not exists due_time       time;

alter table public.tasks drop constraint if exists tasks_estimate_unit_chk;
alter table public.tasks add constraint tasks_estimate_unit_chk
  check (estimate_unit is null or estimate_unit in ('hours', 'days'));

comment on column public.tasks.estimate_value is 'التقدير الرقمي للمهمة (بالساعات أو الأيام)';
comment on column public.tasks.estimate_unit  is 'وحدة التقدير: hours أو days';
comment on column public.tasks.due_time       is 'وقت التسليم في يوم due_date';

-- المهام القديمة بتفضل زي ما هي: القيم الجديدة null، ومفيش أي تغيير في سلوكها.
