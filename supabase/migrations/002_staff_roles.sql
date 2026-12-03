-- 002: сотрудники, роли и журнал действий (этап 1 из ТЗ).
-- Выполнять после 001_client_cabinet.sql: Supabase → SQL Editor → Run.

-- Роль: client — самостоятельно зарегистрированный клиент; employee и admin назначает только руководство.
alter table public.profiles add column if not exists role text not null default 'client';
alter table public.profiles add column if not exists active boolean not null default true;
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('client','employee','admin'));

-- Пользователь может менять в профиле только имя и телефон (но не роль и не статус).
revoke update on public.profiles from authenticated;
grant update (full_name, phone) on public.profiles to authenticated;

-- Проверки прав для правил доступа
create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.active and p.role in ('employee','admin'))
$$;
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.active and p.role = 'admin')
$$;
revoke all on function public.is_staff() from public;
revoke all on function public.is_admin() from public;
grant execute on function public.is_staff() to authenticated;
grant execute on function public.is_admin() to authenticated;

-- Журнал действий: читает только admin, пишут только серверные функции
create table if not exists public.audit_log (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users(id) on delete set null,
  action text not null,
  target text,
  details jsonb,
  at timestamptz not null default now()
);
alter table public.audit_log enable row level security;
drop policy if exists "audit_select_admin" on public.audit_log;
create policy "audit_select_admin" on public.audit_log for select to authenticated using (public.is_admin());
revoke insert, update, delete on public.audit_log from anon, authenticated;

-- Страховка на уровне базы: нельзя убрать или заблокировать последнего администратора
create or replace function public.keep_last_admin() returns trigger
language plpgsql as $$
begin
  if old.role = 'admin' and old.active
     and (tg_op = 'DELETE' or new.role <> 'admin' or not new.active)
     and not exists (select 1 from public.profiles p where p.id <> old.id and p.role = 'admin' and p.active) then
    raise exception 'Нельзя убрать или заблокировать последнего администратора';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
drop trigger if exists profiles_keep_last_admin on public.profiles;
create trigger profiles_keep_last_admin before update or delete on public.profiles
  for each row execute function public.keep_last_admin();

-- ПЕРВЫЙ АДМИНИСТРАТОР. Зарегистрируйтесь на сайте (раздел «Кабинет»), затем выполните,
-- подставив свой email (один раз):
--   update public.profiles set role = 'admin'
--   where id = (select id from auth.users where email = 'you@example.com');
