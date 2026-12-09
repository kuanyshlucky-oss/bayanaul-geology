alter table public.document_versions add column if not exists index_started timestamptz; -- когда началась индексация (для сброса «зависшего» indexing)

-- 022: поиск по названию/номеру не трактует «%», «_» и «\» из запроса как шаблон LIKE (раньше «_» находил всё, «\» давал ошибку).
create or replace function public.search_documents(
  q text, p_object uuid default null, p_request bigint default null, p_type text default null,
  p_ext text default null, p_from date default null, p_to date default null,
  p_old boolean default false, p_limit int default 50)
returns table (document_id uuid, version_id uuid, version_no int, title text, object_name text, file_name text,
               doc_type text, location text, snippet text, rank real)
language plpgsql stable security invoker set search_path = public, extensions as $$
#variable_conflict use_column
declare nq text := public.normalize_search_query(q); tsq tsquery;
        lq text := replace(replace(replace(coalesce(q, ''), '\', '\\'), '%', '\%'), '_', '\_');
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
    where b.dtitle ilike '%' || lq || '%' or b.doc_number ilike lq or lower(q) = any (select lower(k) from unnest(b.keywords) k)
  ),
  ranked as (
    select h.*, row_number() over (partition by h.vid order by h.rk desc) as rn,
           bool_or(h.cid is null) over (partition by h.vid) as by_title
    from hits h
  ),
  top as (
    -- один документ = одна строка, если совпало название или номер; иначе до 5 мест внутри файла
    select r.* from ranked r where (r.by_title and r.cid is null) or (not r.by_title and r.rn <= 5)
    order by r.rk desc, r.dtitle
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
