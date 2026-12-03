-- 009: история каждого документа, видимая всем сотрудникам: кто загрузил, кто и когда менял, удалял, восстанавливал.

-- Правки названия, типа, номера, даты, ключевых слов и объекта пишем в журнал (с тем, что было и что стало).
create or replace function public.documents_audit_edit() returns trigger
language plpgsql security definer set search_path = public as $$
declare ch jsonb := '{}'::jsonb;
begin
  if auth.uid() is null then return new; end if;   -- серверные дописывания реквизитов не считаем правкой сотрудника
  if new.title is distinct from old.title then ch := ch || jsonb_build_object('title', jsonb_build_object('from', old.title, 'to', new.title)); end if;
  if new.doc_type is distinct from old.doc_type then ch := ch || jsonb_build_object('doc_type', jsonb_build_object('from', old.doc_type, 'to', new.doc_type)); end if;
  if new.doc_number is distinct from old.doc_number then ch := ch || jsonb_build_object('doc_number', jsonb_build_object('from', old.doc_number, 'to', new.doc_number)); end if;
  if new.doc_date is distinct from old.doc_date then ch := ch || jsonb_build_object('doc_date', jsonb_build_object('from', old.doc_date, 'to', new.doc_date)); end if;
  if new.keywords is distinct from old.keywords then ch := ch || jsonb_build_object('keywords', jsonb_build_object('from', to_jsonb(old.keywords), 'to', to_jsonb(new.keywords))); end if;
  if new.object_id is distinct from old.object_id then ch := ch || jsonb_build_object('object', true); end if;
  if ch <> '{}'::jsonb then
    insert into public.audit_log (user_id, action, target, details) values (auth.uid(), 'doc.edit', new.id::text, jsonb_build_object('changes', ch));
  end if;
  return new;
end $$;
drop trigger if exists documents_audit_edit on public.documents;
create trigger documents_audit_edit after update on public.documents
  for each row execute function public.documents_audit_edit();

-- История документа для любого активного сотрудника (с именем и почтой). Открытия и скачивания — по желанию.
create or replace function public.doc_history(p_doc uuid, p_all boolean default false)
returns table (id bigint, at timestamptz, action text, details jsonb, who_name text, who_email text)
language plpgsql stable security definer set search_path = public, auth as $$
begin
  if not public.is_staff() then raise exception 'Только для сотрудников' using errcode = '42501'; end if;
  return query
    select a.id, a.at, a.action, a.details, p.full_name, u.email::text
    from public.audit_log a
    left join public.profiles p on p.id = a.user_id
    left join auth.users u on u.id = a.user_id
    where a.target = p_doc::text
      and a.action like 'doc.%'
      and a.action not in ('doc.index')
      and (p_all or a.action not in ('doc.view','doc.download'))
    order by a.id desc
    limit 200;
end $$;
revoke all on function public.doc_history(uuid, boolean) from public, anon;
grant execute on function public.doc_history(uuid, boolean) to authenticated;
