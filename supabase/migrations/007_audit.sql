-- 007: журнал действий нельзя менять и стирать; запись входов; выдача журнала администратору.
-- Выполнять: Supabase → SQL Editor → Run.

create index if not exists audit_log_at_idx on public.audit_log (at desc);
create index if not exists audit_log_action_idx on public.audit_log (action, at desc);

-- Записи журнала нельзя изменить или удалить, даже сервисным ключом (если не включён особый режим очистки).
create or replace function public.audit_immutable() returns trigger
language plpgsql as $$
begin
  if coalesce(current_setting('app.audit_purge', true), '') = '1' then
    return coalesce(old, new);
  end if;
  raise exception 'Журнал действий нельзя изменять' using errcode = '42501';
end $$;
drop trigger if exists audit_no_change on public.audit_log;
create trigger audit_no_change before update or delete on public.audit_log
  for each row execute function public.audit_immutable();
drop trigger if exists audit_no_truncate on public.audit_log;
create trigger audit_no_truncate before truncate on public.audit_log
  for each statement execute function public.audit_immutable();

-- Вход сотрудника в журнал (разрешены только перечисленные события)
create or replace function public.log_event(p_action text, p_details jsonb default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_staff() then return; end if;
  if p_action not in ('auth.login','auth.logout','auth.mfa_enroll') then
    raise exception 'Неизвестное событие';
  end if;
  insert into public.audit_log (user_id, action, target, details) values (auth.uid(), p_action, null, p_details);
end $$;
revoke all on function public.log_event(text, jsonb) from public, anon;
grant execute on function public.log_event(text, jsonb) to authenticated;

-- Журнал для администратора: с именем и почтой, по страницам
create or replace function public.audit_list(p_limit int default 50, p_before bigint default null, p_action text default null)
returns table (id bigint, at timestamptz, action text, target text, details jsonb, who_name text, who_email text)
language plpgsql stable security definer set search_path = public, auth as $$
begin
  if not public.is_admin() then raise exception 'Только для руководства' using errcode = '42501'; end if;
  return query
    select a.id, a.at, a.action, a.target, a.details, p.full_name, u.email::text
    from public.audit_log a
    left join public.profiles p on p.id = a.user_id
    left join auth.users u on u.id = a.user_id
    where (p_before is null or a.id < p_before)
      and (p_action is null or a.action like p_action || '%')
    order by a.id desc
    limit least(greatest(coalesce(p_limit, 50), 1), 200);
end $$;
revoke all on function public.audit_list(int, bigint, text) from public, anon;
grant execute on function public.audit_list(int, bigint, text) to authenticated;
