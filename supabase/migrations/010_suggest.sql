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
    from public.documents d join public.objects o on o.id = d.object_id
    where d.deleted_at is null
  ), cand as (
    select 'doc'::text as k, b.title as l, b.id as did,
           concat_ws(' · ', case b.doc_type when 'contract' then 'Договор' when 'report' then 'Отчёт' when 'estimate' then 'Смета' when 'act' then 'Акт' when 'survey' then 'Изыскания' else null end,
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
