-- 020: отметка «оплачен» (вручную) у счёта на оплату. Вместе с «подписан» показывает, что осталось по договору.
alter table public.documents add column if not exists paid boolean not null default false;
grant update (paid) on public.documents to authenticated;
