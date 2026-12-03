-- Двухфакторная защита: для сервера «сотрудник» и «руководство» значит «вошёл с кодом из приложения».
-- Сессия получает уровень aal2 только после ввода кода (TOTP). Без него is_staff()/is_admin() возвращают false,
-- и база не отдаёт документы, объекты, журнал и файлы, даже если пароль известен.
-- Применять после 001–004. Включайте вместе с обновлением сайта (экран настройки 2FA уже в нём).

create or replace function public.mfa_ok() returns boolean
language sql stable set search_path = public as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
$$;

create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select public.mfa_ok() and exists (select 1 from public.profiles p where p.id = auth.uid() and p.active and p.role in ('employee','admin'))
$$;
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select public.mfa_ok() and exists (select 1 from public.profiles p where p.id = auth.uid() and p.active and p.role = 'admin')
$$;

revoke all on function public.mfa_ok() from public;
grant execute on function public.mfa_ok() to authenticated, service_role;
