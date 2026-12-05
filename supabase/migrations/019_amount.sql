-- 019: сумма документа (для договора: сумма договора; для актов и счетов: сумма документа), тенге.
alter table public.documents add column if not exists amount numeric(14,2);
alter table public.documents drop constraint if exists documents_amount_check;
alter table public.documents add constraint documents_amount_check check (amount is null or (amount >= 0 and amount < 100000000000));
grant update (amount) on public.documents to authenticated;
