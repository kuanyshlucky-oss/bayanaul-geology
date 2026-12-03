-- Один вход на аккаунт: новый вход с другого устройства выкидывает прежний.
-- Сервер помнит id активной сессии; остальные сессии этого пользователя перестают работать.
alter table public.profiles add column if not exists current_session uuid;
revoke update on public.profiles from authenticated;
grant update (full_name, phone) on public.profiles to authenticated;

create or replace function public.session_ok() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select p.current_session is null or p.current_session::text = auth.jwt() ->> 'session_id'
                   from public.profiles p where p.id = auth.uid()), false)
$$;

create or replace function public.claim_session() returns void
language sql security definer set search_path = public as $$
  update public.profiles set current_session = nullif(auth.jwt() ->> 'session_id','')::uuid where id = auth.uid()
$$;

create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select public.mfa_ok() and public.session_ok() and exists (select 1 from public.profiles p where p.id = auth.uid() and p.active and p.role in ('employee','admin'))
$$;
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select public.mfa_ok() and public.session_ok() and exists (select 1 from public.profiles p where p.id = auth.uid() and p.active and p.role = 'admin')
$$;

revoke all on function public.session_ok(), public.claim_session() from public;
grant execute on function public.session_ok(), public.claim_session() to authenticated, service_role;
