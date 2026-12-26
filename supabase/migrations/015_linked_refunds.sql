create or replace function finance_private.check_refund() returns trigger language plpgsql security invoker set search_path='' as $$
declare original public.transactions; refunded numeric;
begin
 if new.kind='refund' then
  select * into original from public.transactions where id=new.reimburses_id and owner_id=new.owner_id and group_id=new.group_id for update;
  if not found or original.kind<>'expense' or original.state<>'posted' or new.state<>'posted' or new.paid_on<original.paid_on then
    raise exception 'Despesa inválida para estorno';
  end if;
  select coalesce(sum(amount),0) into refunded from public.transactions where reimburses_id=original.id and id<>new.id;
  if refunded+new.amount>original.amount then raise exception 'Estorno excede a despesa'; end if;
 end if;
 -- Reclassifying a purchase does not alter its amount, date or refund link.
 if tg_op='UPDATE' and (to_jsonb(new)-'account_id'-'category_id') is distinct from
 (to_jsonb(old)-'account_id'-'category_id') and exists(select from public.transactions where reimburses_id=new.id) then
  raise exception 'Despesa com estorno vinculado';
 end if;
 return new;
end $$;
revoke all on function finance_private.check_refund() from public,anon,authenticated;

-- Additional IDs require separate confirmation. Never infer permission
-- to delete another month's entries from the original selection alone.
create function public.delete_reviewed_month(g uuid, period text, ids uuid[], pairs uuid[], linked uuid[])
returns void language plpgsql security invoker set search_path='' as $$
declare r uuid; n integer:=0;
begin
 if ids is null or pairs is null or linked is null or period is null then
  raise exception 'Seleção inválida';
 end if;
 for r in select id from public.transactions
   where group_id=g and owner_id=auth.uid() and kind='refund'
   and id=any(linked) and reimburses_id=any(ids)
   order by id for update loop
  perform public.save_movement(g,r,null,null,null,null,null,true);
  n:=n+1;
 end loop;
 if n<>cardinality(linked) then raise exception 'Estornos alterados'; end if;
 if exists(select from public.transactions where group_id=g and owner_id=auth.uid()
  and reimburses_id=any(ids) and not (id=any(ids))) then
  raise exception 'Estorno fora da seleção';
 end if;
 perform public.review_month(g,period,ids,pairs,null,null);
end $$;
revoke all on function public.delete_reviewed_month(uuid,text,uuid[],uuid[],uuid[]) from public,anon;
grant execute on function public.delete_reviewed_month(uuid,text,uuid[],uuid[],uuid[]) to authenticated;
notify pgrst,'reload schema';
