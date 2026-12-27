-- Decisions are private to the holder and do not change the imported statement.
create function public.review_card_line(g uuid, item uuid, action_name text, choice text)
returns void language plpgsql security invoker set search_path='' as $$
declare me uuid:=auth.uid(); bucket text:='cardReview:'||g::text;
 k text:=action_name||':'||item::text; src record; prefs jsonb;
begin
 if me is null or g is null or not finance_private.member_of(g)
    or action_name is null or action_name not in ('refund','invoice','duplicate','bank') then
   raise exception 'Revisão inválida';
 end if;
 select s.card_id,s.amount,p.purchased_on,p.line_kind,i.due_date into src
 from public.installments s join public.card_purchases p on p.id=s.purchase_id
 join public.card_invoices i on i.id=s.invoice_id
 where s.id=item and s.owner_id=me and s.group_id=g;
 if not found then raise exception 'Lançamento indisponível'; end if;
 insert into public.user_preferences(user_id) values(me) on conflict(user_id) do nothing;
 select preferences->bucket into prefs from public.user_preferences where user_id=me for update;
 prefs:=coalesce(prefs,'{}'::jsonb)-k;
 if choice is not null then
   if action_name='duplicate' then
     if choice not in ('valid','dispute') then raise exception 'Opção inválida'; end if;
   elsif action_name='refund' then
     if src.line_kind is distinct from 'refund' or (choice<>'none' and not exists(
       select 1 from public.installments s join public.card_purchases p on p.id=s.purchase_id
       join public.card_invoices i on i.id=s.invoice_id
       where s.id::text=choice and s.card_id=src.card_id and s.owner_id=me and not p.is_credit
       and p.purchased_on<=src.purchased_on and i.due_date<=src.due_date and s.amount=src.amount
     )) then raise exception 'Compra incompatível'; end if;
   elsif action_name='invoice' then
     if src.line_kind is distinct from 'payment' or (choice<>'none' and not exists(
       select 1 from public.card_invoices i join public.installments s on s.invoice_id=i.id
       join public.card_purchases p on p.id=s.purchase_id
       where i.card_id=src.card_id and i.owner_id=me and i.due_date::text=choice
       and not p.is_credit and p.purchased_on<=src.purchased_on
     )) then raise exception 'Fatura incompatível'; end if;
   elsif action_name='bank' then
     if src.line_kind is distinct from 'payment' or (choice<>'none' and not exists(
       select 1 from public.transactions t where t.id::text=choice and t.owner_id=me and t.group_id=g
       and t.kind='expense' and t.state='posted' and t.amount=src.amount
       and abs(t.paid_on-src.purchased_on)<=35 and t.reimburses_id is null
     )) then raise exception 'Débito incompatível'; end if;
   end if;
   if action_name in ('bank','refund') and choice<>'none' and exists(
     select 1 from jsonb_each_text(prefs) r where r.key like action_name||':%' and r.value=choice
   ) then raise exception 'Vínculo já utilizado'; end if;
   prefs:=prefs||jsonb_build_object(k,choice);
 end if;
 update public.user_preferences set preferences=jsonb_set(preferences,array[bucket],prefs) where user_id=me;
 if not found then raise exception 'Perfil ausente'; end if;
end $$;
revoke all on function public.review_card_line(uuid,uuid,text,text) from public,anon;
grant execute on function public.review_card_line(uuid,uuid,text,text) to authenticated;
notify pgrst,'reload schema';
