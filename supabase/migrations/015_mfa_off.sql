-- 015: двухфакторная защита временно выключена: доступ по паролю.
-- Остальные проверки остаются: роль, активный аккаунт, один вход на аккаунт, журнал.
-- Вернуть 2FA: выполнить 016_mfa_on.sql.
create or replace function public.mfa_ok() returns boolean
language sql stable set search_path = public as $$ select true $$;
