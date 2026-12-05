-- 018: новые типы документов под договором, статус и срок договора, отметка «подписан».
alter table public.documents drop constraint if exists documents_doc_type_check;
alter table public.documents add constraint documents_doc_type_check check (doc_type in
  ('contract','addendum','offer','tz','estimate','invoice','act','field','recon','report'));

alter table public.documents add column if not exists status text;
alter table public.documents drop constraint if exists documents_status_check;
alter table public.documents add constraint documents_status_check check (status is null or status in ('draft','signing','active','done','closed'));
alter table public.documents add column if not exists valid_until date;
alter table public.documents add column if not exists signed boolean not null default false;
grant update (status, valid_until, signed) on public.documents to authenticated;
create index if not exists documents_valid_idx on public.documents (valid_until) where doc_type = 'contract' and deleted_at is null;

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
    if coalesce(p_type, 'contract') not in ('contract','addendum','offer','tz','estimate','invoice','act','field','recon','report') then raise exception 'Неизвестный раздел'; end if;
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
