-- 003: документы сотрудников: объекты, файлы, версии, индекс текста и поиск (этап 2–3 из ТЗ).
-- Выполнять после 002. Доступ ко всему здесь только у сотрудников (employee, admin).

create extension if not exists pg_trgm with schema extensions;

------------------------------------------------------------------ таблицы
create table if not exists public.objects (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 200),
  code text,
  city text,
  archived boolean not null default false,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index if not exists objects_name_uq on public.objects (lower(name));

alter table public.requests add column if not exists object_id uuid references public.objects(id) on delete set null;

create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  object_id uuid not null references public.objects(id) on delete restrict,
  request_id bigint references public.requests(id) on delete set null,
  doc_type text not null default 'other' check (doc_type in ('contract','report','estimate','act','survey','other')),
  title text not null check (char_length(title) between 1 and 250),
  doc_number text,
  doc_date date,
  keywords text[] not null default '{}',
  current_version_id uuid,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  deleted_by uuid references auth.users(id) on delete set null
);
create index if not exists documents_object_idx on public.documents (object_id) where deleted_at is null;

create table if not exists public.document_versions (
  id uuid primary key,
  document_id uuid not null references public.documents(id) on delete cascade,
  version_no int not null,
  storage_path text not null unique,
  file_name text not null,
  mime text,
  size_bytes bigint,
  sha256 text,
  uploaded_by uuid references auth.users(id) on delete set null,
  comment text,
  created_at timestamptz not null default now(),
  index_status text not null default 'pending' check (index_status in ('pending','indexing','done','error','unsupported')),
  index_error text,
  indexed_at timestamptz,
  unique (document_id, version_no)
);
alter table public.documents drop constraint if exists documents_current_version_fk;
alter table public.documents add constraint documents_current_version_fk
  foreign key (current_version_id) references public.document_versions(id) on delete set null;

-- Текст файлов по частям: строка Excel с вкладкой, страница PDF, абзац или строка таблицы Word.
create table if not exists public.document_chunks (
  id bigint generated always as identity primary key,
  version_id uuid not null references public.document_versions(id) on delete cascade,
  kind text not null check (kind in ('row','page','paragraph','table_row','header')),
  sheet text,
  cell_ref text,
  page_no int,
  section text,
  text text not null,
  idx text not null,          -- text + нормализованные даты: по нему строится полнотекстовый индекс
  cells jsonb,                -- для Excel: [{"r":"B14","v":"значение"}, ...]
  fts tsvector generated always as (to_tsvector('russian', idx)) stored
);
create index if not exists chunks_version_idx on public.document_chunks (version_id);
create index if not exists chunks_fts_idx on public.document_chunks using gin (fts);
create index if not exists chunks_trgm_idx on public.document_chunks using gin (text extensions.gin_trgm_ops);

------------------------------------------------------------------ права и RLS
alter table public.objects enable row level security;
alter table public.documents enable row level security;
alter table public.document_versions enable row level security;
alter table public.document_chunks enable row level security;

revoke all on public.objects, public.documents, public.document_versions, public.document_chunks from anon;
revoke insert, update, delete on public.documents, public.document_versions, public.document_chunks, public.objects from authenticated;
grant update (title, doc_type, doc_number, doc_date, keywords, request_id) on public.documents to authenticated;
grant insert, update on public.objects to authenticated;   -- ограничено политиками: только admin

drop policy if exists objects_select on public.objects;
drop policy if exists objects_write_admin on public.objects;
drop policy if exists objects_update_admin on public.objects;
create policy objects_select on public.objects for select to authenticated using (public.is_staff());
create policy objects_write_admin on public.objects for insert to authenticated with check (public.is_admin());
create policy objects_update_admin on public.objects for update to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists documents_select on public.documents;
drop policy if exists documents_update on public.documents;
create policy documents_select on public.documents for select to authenticated
  using (public.is_staff() and (deleted_at is null or public.is_admin()));
create policy documents_update on public.documents for update to authenticated
  using (public.is_staff() and deleted_at is null) with check (public.is_staff() and deleted_at is null);

drop policy if exists versions_select on public.document_versions;
create policy versions_select on public.document_versions for select to authenticated using (public.is_staff());

drop policy if exists chunks_select on public.document_chunks;
create policy chunks_select on public.document_chunks for select to authenticated using (public.is_staff());

------------------------------------------------------------------ журнал (внутренний помощник)
create or replace function public.write_audit(p_action text, p_target text, p_details jsonb default null)
returns void language sql security definer set search_path = public as $$
  insert into public.audit_log (user_id, action, target, details) values (auth.uid(), p_action, p_target, p_details)
$$;
revoke all on function public.write_audit(text, text, jsonb) from public, anon, authenticated;

------------------------------------------------------------------ загрузка, версии, удаление
-- Файл сначала кладут в хранилище по пути «<id версии>/<имя файла>», затем вызывают эту функцию.
-- p_document = null → создаётся новый документ, иначе добавляется новая версия существующего.
create or replace function public.upload_document(
  p_document uuid, p_object uuid, p_request bigint, p_type text, p_title text,
  p_version uuid, p_path text, p_name text, p_mime text, p_size bigint, p_sha text, p_comment text)
returns uuid language plpgsql security definer set search_path = public as $$
declare d uuid; n int;
begin
  if not public.is_staff() then raise exception 'Нет доступа' using errcode = '42501'; end if;
  if lower(p_name) !~ '\.(docx|doc|xlsx|xls|pdf)$' then raise exception 'Допустимы файлы Word, Excel и PDF'; end if;
  if p_path is null or left(p_path, 37) <> p_version::text || '/' then raise exception 'Неверный путь файла'; end if;
  if p_document is null then
    if p_object is null then raise exception 'Выберите объект'; end if;
    insert into public.documents (object_id, request_id, doc_type, title, created_by)
    values (p_object, p_request, coalesce(p_type, 'other'), coalesce(nullif(btrim(p_title), ''), p_name), auth.uid())
    returning id into d;
    n := 1;
  else
    perform 1 from public.documents where id = p_document and deleted_at is null for update;
    if not found then raise exception 'Документ не найден'; end if;
    d := p_document;
    select coalesce(max(version_no), 0) + 1 into n from public.document_versions where document_id = d;
  end if;
  insert into public.document_versions (id, document_id, version_no, storage_path, file_name, mime, size_bytes, sha256, uploaded_by, comment)
  values (p_version, d, n, p_path, p_name, p_mime, p_size, p_sha, auth.uid(), nullif(btrim(p_comment), ''));
  update public.documents set current_version_id = p_version, updated_at = now() where id = d;
  perform public.write_audit(case when n = 1 then 'doc.upload' else 'doc.new_version' end, d::text,
    jsonb_build_object('version', n, 'file', p_name));
  return d;
end $$;

create or replace function public.make_current_version(p_version uuid) returns void
language plpgsql security definer set search_path = public as $$
declare d uuid;
begin
  if not public.is_staff() then raise exception 'Нет доступа' using errcode = '42501'; end if;
  select document_id into d from public.document_versions where id = p_version;
  if d is null then raise exception 'Версия не найдена'; end if;
  update public.documents set current_version_id = p_version, updated_at = now() where id = d and deleted_at is null;
  perform public.write_audit('doc.restore_version', d::text, jsonb_build_object('version', p_version));
end $$;

-- Корзина: сотрудник удаляет только свои загрузки в течение 30 дней, руководство — любые.
create or replace function public.delete_document(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare doc public.documents;
begin
  if not public.is_staff() then raise exception 'Нет доступа' using errcode = '42501'; end if;
  select * into doc from public.documents where id = p_id and deleted_at is null;
  if not found then raise exception 'Документ не найден'; end if;
  if not public.is_admin() and (doc.created_by is distinct from auth.uid() or doc.created_at < now() - interval '30 days') then
    raise exception 'Удалять можно только свои документы в течение 30 дней после загрузки';
  end if;
  update public.documents set deleted_at = now(), deleted_by = auth.uid() where id = p_id;
  perform public.write_audit('doc.delete', p_id::text, jsonb_build_object('title', doc.title));
end $$;

create or replace function public.restore_document(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Восстанавливать может только руководство' using errcode = '42501'; end if;
  update public.documents set deleted_at = null, deleted_by = null where id = p_id and deleted_at is not null;
  if not found then raise exception 'Документ не найден в корзине'; end if;
  perform public.write_audit('doc.undelete', p_id::text);
end $$;

revoke all on function public.upload_document(uuid, uuid, bigint, text, text, uuid, text, text, text, bigint, text, text) from public, anon;
revoke all on function public.make_current_version(uuid) from public, anon;
revoke all on function public.delete_document(uuid) from public, anon;
revoke all on function public.restore_document(uuid) from public, anon;
grant execute on function public.upload_document(uuid, uuid, bigint, text, text, uuid, text, text, text, bigint, text, text) to authenticated;
grant execute on function public.make_current_version(uuid) to authenticated;
grant execute on function public.delete_document(uuid) to authenticated;
grant execute on function public.restore_document(uuid) to authenticated;

------------------------------------------------------------------ поиск
-- Даты в запросе приводятся к тому же виду, что и в индексе: d20260312 (дд.мм.гггг, гггг-мм-дд, «12 марта 2026»).
create or replace function public.normalize_search_query(q text) returns text
language plpgsql immutable as $$
declare r text := coalesce(q, ''); g text[];
  stems text[] := array['январ','феврал','март','апрел','ма','июн','июл','август','сентябр','октябр','ноябр','декабр'];
  i int;
begin
  for g in select regexp_matches(r, '((\d{1,2})[./](\d{1,2})[./](\d{4}))', 'g') loop
    r := replace(r, g[1], ' d' || g[4] || lpad(g[3], 2, '0') || lpad(g[2], 2, '0') || ' ');
  end loop;
  for g in select regexp_matches(r, '((\d{4})-(\d{2})-(\d{2}))', 'g') loop
    r := replace(r, g[1], ' d' || g[2] || g[3] || g[4] || ' ');
  end loop;
  for g in select regexp_matches(lower(r), '((\d{1,2})\s+([а-яё]+)\s+(\d{4}))', 'g') loop
    for i in 1..12 loop
      if g[3] like stems[i] || '%' then
        r := regexp_replace(r, g[1], ' d' || g[4] || lpad(i::text, 2, '0') || lpad(g[2], 2, '0') || ' ', 'i');
        exit;
      end if;
    end loop;
  end loop;
  return btrim(r);
end $$;

create or replace function public.search_documents(
  q text, p_object uuid default null, p_request bigint default null, p_type text default null,
  p_ext text default null, p_from date default null, p_to date default null,
  p_old boolean default false, p_limit int default 50)
returns table (document_id uuid, version_id uuid, version_no int, title text, object_name text, file_name text,
               doc_type text, location text, snippet text, rank real)
language plpgsql stable security invoker set search_path = public, extensions as $$
#variable_conflict use_column
declare nq text := public.normalize_search_query(q); tsq tsquery;
begin
  if btrim(coalesce(q, '')) = '' then return; end if;
  perform set_config('pg_trgm.word_similarity_threshold', '0.5', true);
  tsq := websearch_to_tsquery('russian', nq);
  return query
  with base as (
    select d.id as did, v.id as vid, v.version_no as vno, d.title as dtitle, o.name as oname, v.file_name as fname, d.doc_type as dtype,
           d.doc_number, d.keywords
    from public.documents d
    join public.document_versions v on v.id = d.current_version_id or (p_old and v.document_id = d.id)
    join public.objects o on o.id = d.object_id
    where d.deleted_at is null
      and (p_object is null or d.object_id = p_object)
      and (p_request is null or d.request_id = p_request)
      and (p_type is null or d.doc_type = p_type)
      and (p_ext is null or lower(v.file_name) like '%.' || lower(p_ext))
      and (p_from is null or d.doc_date >= p_from)
      and (p_to is null or d.doc_date <= p_to)
  ),
  hits as (
    select b.did, b.vid, b.vno, b.dtitle, b.oname, b.fname, b.dtype,
      case c.kind
        when 'row' then 'Вкладка «' || coalesce(c.sheet, '?') || '», ячейка ' ||
          coalesce((select e->>'r' from jsonb_array_elements(coalesce(c.cells, '[]'::jsonb)) e
                    where to_tsvector('russian', e->>'v') @@ tsq limit 1), c.cell_ref)
        when 'page' then 'Страница ' || c.page_no
        when 'header' then 'Колонтитул'
        else 'Раздел «' || coalesce(c.section, 'документ') || '»'
      end as loc,
      ts_headline('russian', c.text, tsq, 'StartSel=[[,StopSel=]],MaxWords=30,MinWords=10,MaxFragments=1') as snip,
      (ts_rank(c.fts, tsq) + word_similarity(q, c.text) * 0.5)::real as rk
    from base b
    join public.document_chunks c on c.version_id = b.vid
    where c.fts @@ tsq or (q !~ '\d' and q <% c.text)   -- опечатки терпим только в словах, не в номерах и датах
    union all
    select b.did, b.vid, b.vno, b.dtitle, b.oname, b.fname, b.dtype,
      'Название и реквизиты', b.dtitle, 2::real
    from base b
    where b.dtitle ilike '%' || q || '%' or b.doc_number ilike q or lower(q) = any (select lower(k) from unnest(b.keywords) k)
  ),
  ranked as (
    select h.*, row_number() over (partition by h.vid order by h.rk desc) as rn from hits h
  )
  select r.did, r.vid, r.vno, r.dtitle, r.oname, r.fname, r.dtype, r.loc, r.snip, r.rk
  from ranked r where r.rn <= 5
  order by r.rk desc, r.dtitle
  limit greatest(1, least(p_limit, 200));
end $$;
grant execute on function public.search_documents(text, uuid, bigint, text, text, date, date, boolean, int) to authenticated;
revoke all on function public.search_documents(text, uuid, bigint, text, text, date, date, boolean, int) from public, anon;

------------------------------------------------------------------ хранилище файлов
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('documents', 'documents', false, 52428800, array[
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/msword', 'application/vnd.ms-excel', 'application/pdf', 'application/octet-stream'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Сотрудники могут класть файлы и читать их (скачивание идёт через функцию doc-access с журналом).
-- Изменять и удалять файлы клиентам нельзя: версии неизменяемы.
drop policy if exists "docs_staff_insert" on storage.objects;
drop policy if exists "docs_staff_select" on storage.objects;
create policy "docs_staff_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'documents' and public.is_staff());
create policy "docs_staff_select" on storage.objects for select to authenticated
  using (bucket_id = 'documents' and public.is_staff());
