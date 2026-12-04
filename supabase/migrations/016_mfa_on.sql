-- 016: ВКЛЮЧИТЬ двухфакторную защиту обратно (отменяет 015).
-- Ещё нужно: requireMfa: true в js/config.js и секрет REQUIRE_MFA=true у функции admin-users.
create or replace function public.mfa_ok() returns boolean
language sql stable set search_path = public as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
$$;
