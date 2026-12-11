-- 024: ограничения роли «Сотрудник» (employee). Руководство (admin) может всё, как раньше.
--  1) Суммы документов (колонка amount) сотрудник не видит: прямое чтение колонки закрыто для всех,
--     руководству суммы отдаёт функция doc_amounts. Внимание: цена, написанная в самом файле договора,
--     по-прежнему видна тому, кто откроет файл.
--  2) Удалять документы в корзину может только руководство (раньше сотрудник мог удалить свой документ за 30 дней).
--  3) Статус и срок договора, отметки «Подписан» и «Оплачен», сумму меняет только руководство.
-- Можно применять повторно. ВАЖНО: если позже в documents добавится колонка, выдайте на неё
-- select отдельно (grant select (новая_колонка) on public.documents to authenticated).

-- 1. Сумма: select на все колонки, кроме amount
do $$
declare cols text;
begin
  select string_agg(quote_ident(column_name), ', ' order by ordinal_position) into cols
  from information_schema.columns
  where table_schema = 'public' and table_name = 'documents' and column_name <> 'amount';
  execute 'revoke select on public.documents from authenticated';
  execute format('grant select (%s) on public.documents to authenticated', cols);
end $$;

create or replace function public.doc_amounts(p_ids uuid[])
returns table (id uuid, amount numeric)
language sql stable security definer set search_path = public as $$
  select d.id, d.amount from public.documents d
  where public.is_admin() and d.id = any(p_ids) and d.amount is not null
$$;
revoke all on function public.doc_amounts(uuid[]) from public, anon;
grant execute on function public.doc_amounts(uuid[]) to authenticated;

-- 2. Удаление — только руководство (тело как в 023, плюс проверка роли)
create or replace function public.delete_document(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare doc public.documents; unlinked int := 0;
begin
  if not public.is_staff() then raise exception 'Нет доступа' using errcode = '42501'; end if;
  if not public.is_admin() then raise exception 'Удалять документы может только руководство' using errcode = '42501'; end if;
  select * into doc from public.documents where id = p_id and deleted_at is null;
  if not found then raise exception 'Документ не найден'; end if;
  update public.documents set deleted_at = now(), deleted_by = auth.uid() where id = p_id;
  if doc.doc_type = 'contract' then
    update public.documents set parent_id = null where parent_id = p_id;
    get diagnostics unlinked = row_count;
  end if;
  perform public.write_audit('doc.delete', p_id::text, jsonb_build_object('title', doc.title) || case when unlinked > 0 then jsonb_build_object('unlinked', unlinked) else '{}'::jsonb end);
end $$;
revoke all on function public.delete_document(uuid) from public, anon;
grant execute on function public.delete_document(uuid) to authenticated;

-- 3. Статус, срок, подпись, оплата и сумма — только руководство.
-- Служебные вызовы без пользователя (auth.uid() is null: сервисный ключ) не ограничиваются.
create or replace function public.documents_employee_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.is_admin() then return new; end if;
  if new.amount is distinct from old.amount then
    raise exception 'Сумму меняет только руководство' using errcode = '42501'; end if;
  if new.status is distinct from old.status or new.valid_until is distinct from old.valid_until then
    raise exception 'Статус и срок договора меняет только руководство' using errcode = '42501'; end if;
  if new.signed is distinct from old.signed or new.paid is distinct from old.paid then
    raise exception 'Отметки «Подписан» и «Оплачен» ставит только руководство' using errcode = '42501'; end if;
  return new;
end $$;
revoke all on function public.documents_employee_guard() from public, anon, authenticated;
drop trigger if exists documents_employee_guard on public.documents;
create trigger documents_employee_guard before update on public.documents
  for each row execute function public.documents_employee_guard();
