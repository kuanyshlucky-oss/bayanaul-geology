-- 023: при удалении договора в корзину привязанные к нему документы (акты, сверки, КП) отвязываются:
-- раньше они оставались ссылаться на удалённый договор. Теперь они попадают в «без договора»,
-- как и при окончательной очистке корзины. Можно применять повторно.
create or replace function public.delete_document(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare doc public.documents; unlinked int := 0;
begin
  if not public.is_staff() then raise exception 'Нет доступа' using errcode = '42501'; end if;
  select * into doc from public.documents where id = p_id and deleted_at is null;
  if not found then raise exception 'Документ не найден'; end if;
  if not public.is_admin() and (doc.created_by is distinct from auth.uid() or doc.created_at < now() - interval '30 days') then
    raise exception 'Удалять можно только свои документы в течение 30 дней после загрузки';
  end if;
  update public.documents set deleted_at = now(), deleted_by = auth.uid() where id = p_id;
  if doc.doc_type = 'contract' then
    update public.documents set parent_id = null where parent_id = p_id;
    get diagnostics unlinked = row_count;
  end if;
  perform public.write_audit('doc.delete', p_id::text, jsonb_build_object('title', doc.title) || case when unlinked > 0 then jsonb_build_object('unlinked', unlinked) else '{}'::jsonb end);
end $$;
