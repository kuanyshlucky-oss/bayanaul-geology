-- 017: договор — главный документ, а акт выполненных работ, акт сверки и коммерческое предложение
-- привязываются к нему (в Казахстане каждый такой документ сам ссылается на номер и дату договора).
-- parent_id у зависимого документа = id договора. У самого договора parent_id всегда пустой.
alter table public.documents add column if not exists parent_id uuid references public.documents(id) on delete set null;
create index if not exists documents_parent_idx on public.documents (parent_id) where parent_id is not null;
grant update (parent_id) on public.documents to authenticated;

create or replace function public.documents_parent_check() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.parent_id is not null then
    if new.doc_type = 'contract' then
      raise exception 'Договор не привязывается к другому документу' using errcode = '23514';
    end if;
    perform 1 from public.documents p where p.id = new.parent_id and p.doc_type = 'contract' and p.deleted_at is null;
    if not found then
      raise exception 'Привязать можно только к действующему договору' using errcode = '23514';
    end if;
  end if;
  -- договору с привязанными документами нельзя сменить раздел: связи потерялись бы
  if tg_op = 'UPDATE' and old.doc_type = 'contract' and new.doc_type <> 'contract'
     and exists (select 1 from public.documents c where c.parent_id = old.id and c.deleted_at is null) then
    raise exception 'У договора есть связанные документы: сначала отвяжите или перенесите их' using errcode = '23514';
  end if;
  return new;
end $$;
drop trigger if exists documents_parent_check on public.documents;
create trigger documents_parent_check before insert or update of parent_id, doc_type on public.documents
  for each row execute function public.documents_parent_check();
