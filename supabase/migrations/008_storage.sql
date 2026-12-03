-- 008: учёт занятого места и поиск повторяющихся файлов по контрольной сумме.
create index if not exists document_versions_sha_idx on public.document_versions (sha256) where sha256 is not null;

create or replace function public.storage_usage() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r jsonb;
begin
  if not public.is_admin() then raise exception 'Только для руководства' using errcode = '42501'; end if;
  select jsonb_build_object(
    'bytes', coalesce(sum(v.size_bytes), 0),
    'files', count(*),
    'trash_bytes', coalesce(sum(v.size_bytes) filter (where d.deleted_at is not null), 0),
    'trash_docs', count(distinct d.id) filter (where d.deleted_at is not null),
    'old_trash_docs', count(distinct d.id) filter (where d.deleted_at < now() - interval '30 days')
  ) into r
  from public.document_versions v join public.documents d on d.id = v.document_id;
  return r;
end $$;
revoke all on function public.storage_usage() from public, anon;
grant execute on function public.storage_usage() to authenticated;
