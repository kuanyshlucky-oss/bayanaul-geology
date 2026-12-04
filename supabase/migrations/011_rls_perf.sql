-- 011: ускорение поиска. Политики вызывали is_staff() для КАЖДОЙ строки текста документов
-- (на 240 тыс. строк поиск шёл 12–15 секунд). Обёртка (select ...) считает функцию один раз на запрос.
-- Смысл доступа не меняется: те же условия, тот же результат.
drop policy if exists objects_select on public.objects;
create policy objects_select on public.objects for select to authenticated using ((select public.is_staff()));
drop policy if exists objects_write_admin on public.objects;
create policy objects_write_admin on public.objects for insert to authenticated with check ((select public.is_admin()));
drop policy if exists objects_update_admin on public.objects;
create policy objects_update_admin on public.objects for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

drop policy if exists documents_select on public.documents;
create policy documents_select on public.documents for select to authenticated
  using ((select public.is_staff()) and (deleted_at is null or (select public.is_admin())));
drop policy if exists documents_update on public.documents;
create policy documents_update on public.documents for update to authenticated
  using ((select public.is_staff()) and deleted_at is null) with check ((select public.is_staff()) and deleted_at is null);

drop policy if exists versions_select on public.document_versions;
create policy versions_select on public.document_versions for select to authenticated using ((select public.is_staff()));
drop policy if exists chunks_select on public.document_chunks;
create policy chunks_select on public.document_chunks for select to authenticated using ((select public.is_staff()));

drop policy if exists audit_select_admin on public.audit_log;
create policy audit_select_admin on public.audit_log for select to authenticated using ((select public.is_admin()));

drop policy if exists "docs_staff_insert" on storage.objects;
create policy "docs_staff_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'documents' and (select public.is_staff()));
drop policy if exists "docs_staff_select" on storage.objects;
create policy "docs_staff_select" on storage.objects for select to authenticated
  using (bucket_id = 'documents' and (select public.is_staff()));
