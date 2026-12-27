-- The closing date can be the first day of the next purchase cycle.
alter table public.credit_cards add column next_on_closing boolean not null default false;
update public.credit_cards set next_on_closing=true where lower(btrim(name))='nubank';

-- Reject an outdated client assigning a purchase to the cycle it would close.
-- Payment and refund posting dates are independent of the purchase cutoff.
create function finance_private.check_card_boundary() returns trigger
language plpgsql set search_path='' as $$
begin
 if exists (
  select 1 from public.credit_cards c
  join public.card_invoices i on i.card_id=c.id
  join public.card_purchases p on p.card_id=c.id
  where c.id=new.card_id and c.next_on_closing and p.id=new.purchase_id
  and i.id=new.invoice_id and not p.is_credit and p.purchased_on>=i.closing_date
 ) then raise exception 'Compra pertence ao próximo ciclo'; end if;
 return new;
end $$;
revoke all on function finance_private.check_card_boundary() from public,anon,authenticated;
create trigger check_card_boundary before insert or update of invoice_id,purchase_id
 on public.installments for each row execute function finance_private.check_card_boundary();

-- Only the existing single-payment purchases with both cycles open qualify.
-- Keep the installment ID, statement key, amounts and review decisions intact.
update public.installments s set invoice_id=dest.id
from public.card_invoices src
join public.credit_cards c on c.id=src.card_id
join public.card_invoices dest on dest.card_id=src.card_id
 and date_trunc('month',dest.due_date)=date_trunc('month',src.due_date)+interval '1 month'
join public.card_purchases p on p.card_id=src.card_id and p.purchased_on=src.closing_date
where s.invoice_id=src.id and s.purchase_id=p.id and c.next_on_closing
 and src.status='open' and dest.status='open' and not p.is_credit
 and p.installment_count=1 and coalesce(p.reported_count,1)=1
 and coalesce(p.reported_position,1)=1;
notify pgrst,'reload schema';
