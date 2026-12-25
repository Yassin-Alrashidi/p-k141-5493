-- round 21 (v141): the client identity kit.
--
-- Yassin, Dec 25: when he picks a client on a task, the task has to carry that client's whole
-- identity — logo, colours, fonts, the words we write for them and links to their pages — and the
-- team has to see it without leaving the task. Plus one open box so the team can write anything
-- else by hand.
--
-- And the 1 GB of Supabase file storage is spent on client identity only: logos and font files.
-- Photos, videos and everything else stay links (Drive, YouTube, the client's own pages), so the
-- bucket's allowed types are narrowed here to images and fonts. Files already uploaded keep
-- working and keep counting; nothing is deleted by this script.
--
-- Safe to run twice. Nothing here touches an existing table's data.
-- Until this runs the app still opens: the identity panel just says it is waiting for this step.

-- ===== 1. who may edit an identity ============================================
-- The app has three roles: admin, manager, employee. The older public.is_manager() only knew
-- admin, so this round adds the one check the identity rules need.
create or replace function public.is_lead() returns boolean language sql stable security definer set search_path = public as $$
  select public.is_member() and exists (select 1 from public.profiles where id = auth.uid() and role in ('admin','manager'));
$$;
revoke all on function public.is_lead() from public, anon;
grant execute on function public.is_lead() to authenticated;

-- ===== 2. the kit ============================================================
-- One row per piece. A colour, a line of copy and a note are text rows (no storage spent);
-- a logo or a font file is an upload and is the only thing that touches the 1 GB.
create table if not exists public.client_identity (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  kind text not null check (kind in ('logo','palette','font','copy','link','note')),
  title text,
  body text,
  url text,
  path text,
  mime text,
  bytes bigint,
  sort int not null default 0,
  created_by uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);

-- a label, a hex code, a line of copy, a note: all short text
alter table public.client_identity drop constraint if exists client_identity_title_check;
alter table public.client_identity add constraint client_identity_title_check check (title is null or char_length(title) <= 60);
alter table public.client_identity drop constraint if exists client_identity_body_check;
alter table public.client_identity add constraint client_identity_body_check check (body is null or char_length(body) <= 2000);
alter table public.client_identity drop constraint if exists client_identity_url_check;
alter table public.client_identity add constraint client_identity_url_check check (url is null or (url ~* '^https?://[^[:space:]]+$' and char_length(url) <= 600));
alter table public.client_identity drop constraint if exists client_identity_path_check;
alter table public.client_identity add constraint client_identity_path_check check (path is null or path ~ '^[0-9a-f-]{36}/[A-Za-z0-9_.-]{1,120}$');
-- every row needs somewhere to point: a link, a file, or text for the text kinds
alter table public.client_identity drop constraint if exists client_identity_src_check;
alter table public.client_identity add constraint client_identity_src_check
  check (url is not null or path is not null or kind in ('palette','copy','note'));
-- a palette row is a real hex code, so the app can paint it
alter table public.client_identity drop constraint if exists client_identity_hex_check;
alter table public.client_identity add constraint client_identity_hex_check
  check (kind <> 'palette' or body ~ '^#[0-9a-fA-F]{6}$');
-- one logo per client: adding a new one replaces the old
create unique index if not exists client_identity_one_logo on public.client_identity(client_id) where kind = 'logo';
create index if not exists client_identity_client_idx on public.client_identity(client_id, sort, created_at);

alter table public.client_identity enable row level security;

drop policy if exists "ci read" on public.client_identity;
drop policy if exists "ci insert" on public.client_identity;
drop policy if exists "ci update" on public.client_identity;
drop policy if exists "ci delete" on public.client_identity;

-- the whole team reads the kit: that is the point of it
create policy "ci read" on public.client_identity for select to authenticated using (public.is_member());
-- admins and managers add everything; anybody on the team can add a note by hand
create policy "ci insert" on public.client_identity for insert to authenticated
  with check (public.is_member() and created_by = auth.uid() and (kind = 'note' or public.is_lead()));
create policy "ci update" on public.client_identity for update to authenticated
  using (public.is_lead() or (kind = 'note' and created_by = auth.uid()))
  with check (public.is_lead() or (kind = 'note' and created_by = auth.uid()));
create policy "ci delete" on public.client_identity for delete to authenticated
  using (public.is_lead() or (kind = 'note' and created_by = auth.uid()));

revoke all on public.client_identity from anon;
revoke truncate, trigger, references on public.client_identity from authenticated;
grant select, insert, update, delete on public.client_identity to authenticated;

-- live: a colour added on one phone shows up on another without a refresh
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='client_identity') then
    alter publication supabase_realtime add table public.client_identity;
  end if;
end $$;

-- ===== 3. the 1 GB is for identity only ======================================
-- Only images (a logo) and font files can be uploaded now. Everything else is a link.
-- Files that are already there keep working; this narrows what can be added from now on.
update storage.buckets
   set public = false,
       file_size_limit = 8388608,
       allowed_mime_types = array[
         'image/png','image/jpeg','image/webp','image/svg+xml','image/gif',
         'font/woff2','font/woff','font/ttf','font/otf',
         'application/font-woff','application/font-woff2','application/x-font-woff',
         'application/x-font-ttf','application/x-font-otf','application/vnd.ms-fontobject'
       ]
 where id = 'client-materials';

-- uploads are admin + manager work (they were admin only)
drop policy if exists "cm files insert" on storage.objects;
create policy "cm files insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'client-materials' and public.is_lead());

-- ===== 4. what the meter says ================================================
-- Same numbers as before, but the file side is now honestly the identity side: it is the size of
-- this one bucket, and nothing else in the app can write to it.
create or replace function public.usage_stats() returns jsonb language plpgsql stable security definer set search_path = public, storage as $$
begin
  if not public.is_member() then raise exception 'members only'; end if;
  return jsonb_build_object(
    'files_bytes', coalesce((select sum((metadata->>'size')::bigint) from storage.objects where bucket_id = 'client-materials'), 0),
    'files_count', (select count(*) from storage.objects where bucket_id = 'client-materials'),
    'db_bytes', pg_database_size(current_database()));
end $$;
revoke all on function public.usage_stats() from public, anon;
grant execute on function public.usage_stats() to authenticated;

-- ===== 5. check ==============================================================
-- Should print one row: the table, its row count (0 on a fresh run) and the four rules.
select 'client_identity' as table_name,
       (select count(*) from public.client_identity) as rows,
       (select count(*) from pg_policies where schemaname='public' and tablename='client_identity') as policies;
