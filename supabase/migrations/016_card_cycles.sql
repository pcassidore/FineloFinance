alter table public.credit_cards add column automatic_closing boolean not null default false;
alter table public.card_purchases
 add column statement_key text,
 add column reported_position int,
 add column reported_count int,
 add column is_credit boolean not null default false,
 add constraint valid_statement_position check (
 (reported_position is null and reported_count is null) or
 (reported_position is not null and reported_count is not null and reported_position between 1 and reported_count and reported_count<=120)),
 add constraint card_source unique(card_id,statement_key);
create index installment_invoice on public.installments(invoice_id);
-- An imported line represents only the installment already billed.
-- A manual purchase includes its full schedule in a single transaction.
create function public.record_card_items(g uuid, card uuid, items jsonb)
returns integer language plpgsql security invoker set search_path='' as $$
declare c public.credit_cards; item jsonb; part jsonb; purchase uuid; bill uuid;
 total int:=0; n int; d date; m date; closing date; expected date; prior date;
begin
 select * into strict c from public.credit_cards where id=card and group_id=g and owner_id=auth.uid() for update;
 if jsonb_array_length(items) not between 1 and 500 then raise exception 'Lote inválido'; end if;
 for item in select jsonb_array_elements(items) loop
  n:=jsonb_array_length(item->'parts');
  if n not between 1 and 120 or (item->>'source' is not null and n<>1) then raise exception 'Parcelas inválidas'; end if;
  insert into public.card_purchases(group_id,card_id,category_id,description,purchased_on,amount,installment_count,statement_key,reported_position,reported_count,is_credit)
  values(g,card,nullif(item->>'category','')::uuid,item->>'name',(item->>'date')::date,(item->>'amount')::numeric/100,n,item->>'source',(item->>'position')::int,(item->>'count')::int,coalesce((item->>'credit')::boolean,false)) returning id into purchase;
  prior:=null;
  for part in select jsonb_array_elements(item->'parts') loop
   d:=(part->>'due')::date;
   m:=date_trunc('month',d)::date;
   expected:=least(m+c.due_day-1,(m+interval '1 month')::date-1);
   if d<>expected or (prior is not null and m<>(prior+interval '1 month')::date) then raise exception 'Vencimento inválido'; end if;
   prior:=m;
   if c.automatic_closing then closing:=d-7;
   else
    if c.closing_day>c.due_day then m:=(m-interval '1 month')::date; end if;
    closing:=least(m+c.closing_day-1,(m+interval '1 month')::date-1);
   end if;
   if closing<(item->>'date')::date then raise exception 'Compra posterior ao fechamento'; end if;
   select id into bill from public.card_invoices where card_id=card and closing_date=closing and due_date=d and status<>'paid';
   if bill is null then
    insert into public.card_invoices(group_id,card_id,closing_date,due_date) values(g,card,closing,d) returning id into bill;
   end if;
   insert into public.installments(group_id,card_id,purchase_id,invoice_id,position,amount)
   values(g,card,purchase,bill,(part->>'position')::int,(part->>'amount')::numeric/100);
  end loop;
  total:=total+1;
 end loop;
 return total;
end $$;
revoke all on function public.record_card_items(uuid,uuid,jsonb) from public,anon;
grant execute on function public.record_card_items(uuid,uuid,jsonb) to authenticated;
create or replace view public.monthly_activity with (security_invoker=true) as
select group_id,owner_id,shared,date_trunc('month',competence)::date as month_start,
 sum(income) as income,sum(expense) as net_expenses
from (
 select group_id,owner_id,shared,competence,case when kind='income' then amount else 0 end income,
 case kind when 'expense' then amount when 'refund' then -amount else 0 end expense
 from public.transactions where state='posted'
 union all
 select group_id,owner_id,shared,purchased_on,0,case when is_credit then -amount else amount end from public.card_purchases
 union all
 select r.group_id,r.owner_id,c.shared,r.refunded_on,0,-r.amount from public.card_refunds r join public.card_purchases c on c.id=r.purchase_id
) events group by 1,2,3,4;

notify pgrst,'reload schema';
