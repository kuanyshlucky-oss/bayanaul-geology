-- Bayanaul Geology: личный кабинет. Выполнить один раз в Supabase → SQL Editor → Run.

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  phone text,
  created_at timestamptz default now()
);

create table if not exists public.requests (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users(id) on delete set null,
  name text not null check (char_length(name) between 1 and 120),
  phone text not null check (char_length(phone) between 5 and 40),
  service text check (char_length(service) <= 120),
  message text check (char_length(message) <= 2000),
  status text not null default 'new' check (status in ('new','work','done','cancel')),
  created_at timestamptz default now()
);

alter table public.profiles enable row level security;
alter table public.requests enable row level security;

-- Профиль: каждый видит и правит только свой
drop policy if exists "profile_select_own" on public.profiles;
drop policy if exists "profile_update_own" on public.profiles;
create policy "profile_select_own" on public.profiles for select to authenticated using (id = auth.uid());
create policy "profile_update_own" on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- Заявки: оставить может любой посетитель (в т.ч. без входа), смотреть — только свои. Статус клиент менять не может.
drop policy if exists "req_insert" on public.requests;
drop policy if exists "req_select_own" on public.requests;
create policy "req_insert" on public.requests for insert to anon, authenticated
  with check (status = 'new' and (user_id is null or user_id = auth.uid()));
create policy "req_select_own" on public.requests for select to authenticated using (user_id = auth.uid());

-- Профиль создаётся автоматически при регистрации
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, phone)
  values (new.id, new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'phone')
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();
