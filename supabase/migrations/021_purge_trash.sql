-- Корзина хранит удалённые документы 30 дней, затем они удаляются навсегда.
-- purge_trash() вызывается раз в сутки через pg_cron.

create extension if not exists pg_cron with schema pg_catalog;

create or replace function public.purge_trash() returns void
language plpgsql security definer set search_path = public as $$
declare d record; n int := 0;
begin
  for d in
    select id from public.documents
    where deleted_at is not null and deleted_at < now() - interval '30 days'
  loop
    -- освобождаем место в Storage: убираем записи файлов этого документа
    delete from storage.objects
      where bucket_id = 'documents'
      and name in (select storage_path from public.document_versions where document_id = d.id);
    delete from public.documents where id = d.id; -- версии и чанки удаляются каскадом
    n := n + 1;
  end loop;
  if n > 0 then
    perform public.write_audit('doc.purge', null, jsonb_build_object('count', n));
  end if;
end $$;

revoke all on function public.purge_trash() from public, anon, authenticated;

do $do$
begin
  if not exists (select 1 from cron.job where jobname = 'purge-trash-daily') then
    perform cron.schedule('purge-trash-daily', '0 3 * * *', 'select public.purge_trash()');
  end if;
end $do$;
