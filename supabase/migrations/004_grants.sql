-- 004: явные права доступа к таблицам. Нужна, если при создании проекта выключено
-- «Grant API access to new tables automatically». Видимость строк по-прежнему решают политики RLS.
-- Выполнять последней, можно повторно.

grant usage on schema public to anon, authenticated, service_role;

-- Серверные функции (ключ service_role) работают с таблицами напрямую.
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- Вошедшие пользователи: только то, что нужно сайту (остальное режут RLS и функции).
grant select on public.profiles, public.requests, public.audit_log to authenticated;
grant insert on public.requests to anon, authenticated;
grant select on public.objects, public.documents, public.document_versions, public.document_chunks to authenticated;
grant usage, select on all sequences in schema public to authenticated;
