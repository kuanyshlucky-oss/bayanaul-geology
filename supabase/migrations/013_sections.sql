-- 013: вместо объектов — четыре раздела (тип документа): договоры, коммерческие предложения,
-- акты выполненных работ, акты сверок. Старые типы переносятся: смета -> коммерческое предложение,
-- остальные (отчёт, изыскания, другое) -> договор; при необходимости раздел меняется в карточке документа.
alter table public.documents alter column object_id drop not null;
alter table public.documents drop constraint if exists documents_doc_type_check;
update public.documents set doc_type = case doc_type when 'estimate' then 'offer' when 'act' then 'act' when 'contract' then 'contract' else 'contract' end
  where doc_type not in ('contract','offer','act','recon');
alter table public.documents alter column doc_type set default 'contract';
alter table public.documents add constraint documents_doc_type_check check (doc_type in ('contract','offer','act','recon'));
create index if not exists documents_type_idx on public.documents (doc_type) where deleted_at is null;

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
    if coalesce(p_type, 'contract') not in ('contract','offer','act','recon') then raise exception 'Неизвестный раздел'; end if;
    insert into public.documents (object_id, request_id, doc_type, title, created_by)
    values (null, p_request, coalesce(p_type, 'contract'), coalesce(nullif(btrim(p_title), ''), p_name), auth.uid())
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

-- 012: поиск считает подсветку фрагмента и место (вкладка/ячейка/страница) только для лучших результатов,
-- а не для каждой совпавшей строки. Результат и порядок те же, быстрее на частых словах.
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
    left join public.objects o on o.id = d.object_id
    where d.deleted_at is null
      and (p_object is null or d.object_id = p_object)
      and (p_request is null or d.request_id = p_request)
      and (p_type is null or d.doc_type = p_type)
      and (p_ext is null or lower(v.file_name) like '%.' || lower(p_ext))
      and (p_from is null or d.doc_date >= p_from)
      and (p_to is null or d.doc_date <= p_to)
  ),
  hits as (
    select b.did, b.vid, b.vno, b.dtitle, b.oname, b.fname, b.dtype, c.id as cid,
           (ts_rank(c.fts, tsq) + word_similarity(q, c.text) * 0.5)::real as rk
    from base b
    join public.document_chunks c on c.version_id = b.vid
    where c.fts @@ tsq or (q !~ '\d' and q <% c.text)   -- опечатки терпим только в словах, не в номерах и датах
    union all
    select b.did, b.vid, b.vno, b.dtitle, b.oname, b.fname, b.dtype, null::bigint, 2::real
    from base b
    where b.dtitle ilike '%' || q || '%' or b.doc_number ilike q or lower(q) = any (select lower(k) from unnest(b.keywords) k)
  ),
  ranked as (
    select h.*, row_number() over (partition by h.vid order by h.rk desc) as rn from hits h
  ),
  top as (
    select r.* from ranked r where r.rn <= 5 order by r.rk desc, r.dtitle
    limit greatest(1, least(p_limit, 200))
  )
  select t.did, t.vid, t.vno, t.dtitle, t.oname, t.fname, t.dtype,
    case when c.id is null then 'Название и реквизиты'
      else case c.kind
        when 'row' then 'Вкладка «' || coalesce(c.sheet, '?') || '», ячейка ' ||
          coalesce((select e->>'r' from jsonb_array_elements(coalesce(c.cells, '[]'::jsonb)) e
                    where to_tsvector('russian', e->>'v') @@ tsq limit 1), c.cell_ref)
        when 'page' then 'Страница ' || c.page_no
        when 'header' then 'Колонтитул'
        else 'Раздел «' || coalesce(c.section, 'документ') || '»'
      end end,
    case when c.id is null then t.dtitle
      else ts_headline('russian', c.text, tsq, 'StartSel=[[,StopSel=]],MaxWords=30,MinWords=10,MaxFragments=1') end,
    t.rk
  from top t left join public.document_chunks c on c.id = t.cid
  order by t.rk desc, t.dtitle;
end $$;
revoke all on function public.search_documents(text, uuid, bigint, text, text, date, date, boolean, int) from public, anon;
grant execute on function public.search_documents(text, uuid, bigint, text, text, date, date, boolean, int) to authenticated;

-- 010: подсказки при вводе в строке поиска (как в YouTube): документы, слова названий, номера, ключевые слова.
create or replace function public.suggest_documents(q text, lim int default 8)
returns table (kind text, label text, doc_id uuid, hint text)
language plpgsql stable security definer set search_path = public as $$
declare t text := lower(btrim(coalesce(q, '')));
declare pat text;
begin
  if not public.is_staff() then raise exception 'Только для сотрудников' using errcode = '42501'; end if;
  if length(t) < 1 or length(t) > 80 then return; end if;
  t := replace(replace(replace(t, '\', '\\'), '%', '\%'), '_', '\_');
  return query
  with base as (
    select d.id, d.title, d.doc_number, d.doc_type, d.keywords, o.name as obj,
           (select v.file_name from public.document_versions v where v.id = d.current_version_id) as fname
    from public.documents d left join public.objects o on o.id = d.object_id
    where d.deleted_at is null
  ), cand as (
    select 'doc'::text as k, b.title as l, b.id as did,
           concat_ws(' · ', case b.doc_type when 'contract' then 'Договор' when 'offer' then 'Коммерческое предложение' when 'act' then 'Акт выполненных работ' when 'recon' then 'Акт сверки' else null end,
                     case when b.doc_number is not null then '№ ' || b.doc_number end, b.obj) as h,
           case when lower(b.title) like t || '%' escape '\' then 0
                when lower(b.title) like '%' || ' ' || t || '%' escape '\' then 1
                when lower(coalesce(b.doc_number, '')) like t || '%' escape '\' then 1
                when lower(coalesce(b.fname, '')) like t || '%' escape '\' then 2
                else null end as r
    from base b
    union all
    select 'kw', kw, null, 'Ключевое слово',
           case when lower(kw) like t || '%' escape '\' then 1 else null end
    from base b, lateral unnest(coalesce(b.keywords, '{}')) as kw
  )
  select c.k, c.l, c.did, c.h from cand c where c.r is not null
  group by c.k, c.l, c.did, c.h, c.r
  order by c.r, (c.k = 'kw'), length(c.l), c.l
  limit least(greatest(coalesce(lim, 8), 1), 12);
end $$;
revoke all on function public.suggest_documents(text, int) from public, anon;
grant execute on function public.suggest_documents(text, int) to authenticated;
