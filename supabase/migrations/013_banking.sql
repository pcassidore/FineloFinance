alter table public.financial_accounts
 add column branch text check(length(branch)<=12),
 add column last_digits text check(last_digits ~ '^[0-9]{1,4}$'),
 add column archived boolean not null default false;
alter table public.transaction_attachments add column receipt text
 check(length(receipt)<=450000 and receipt like 'data:image/jpeg;base64,%');
create index refund_links on public.transactions(reimburses_id);
create index receipt_links on public.transaction_attachments(transaction_id);

-- Lock the original expense while validating partial and full refunds.
create function finance_private.check_refund() returns trigger language plpgsql security invoker set search_path='' as $$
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
 if tg_op='UPDATE' and exists(select from public.transactions where reimburses_id=new.id) then
  raise exception 'Despesa com estorno vinculado';
 end if;
 return new;
end $$;
revoke all on function finance_private.check_refund() from public,anon,authenticated;
create trigger check_refund before insert or update on public.transactions for each row execute function finance_private.check_refund();

-- One transaction for the entry and its optional relationships.
create function public.save_movement(g uuid, movement uuid, fields jsonb, project uuid, partner uuid, portion numeric, photo text, removing boolean)
returns uuid language plpgsql security invoker set search_path='' as $$
declare t public.transactions; target uuid:=coalesce(movement,gen_random_uuid());
begin
 if movement is not null then
  perform 1 from public.transactions where id=movement and group_id=g and owner_id=auth.uid() for update;
  if not found then raise exception 'Lançamento indisponível'; end if;
  delete from public.project_transactions where transaction_id=movement and owner_id=auth.uid();
  delete from public.transaction_splits where transaction_id=movement;
  if removing or photo is not null then
   delete from public.transaction_attachments where transaction_id=movement and receipt is not null;
  end if;
  if removing then delete from public.transactions where id=movement; return target; end if;
 end if;
 t:=jsonb_populate_record(null::public.transactions,fields);
 if movement is null then
  insert into public.transactions(id,group_id,account_id,description,category_id,kind,amount,competence,due_on,paid_on,state,shared,reimburses_id)
  values(target,g,t.account_id,t.description,t.category_id,t.kind,t.amount,t.competence,t.due_on,t.paid_on,t.state,t.shared,t.reimburses_id);
 else
  update public.transactions set account_id=t.account_id,description=t.description,category_id=t.category_id,kind=t.kind,amount=t.amount,
   competence=t.competence,due_on=t.due_on,paid_on=t.paid_on,state=t.state,shared=t.shared where id=target;
 end if;
 if project is not null then
  insert into public.project_transactions(group_id,project_id,transaction_id) values(g,project,target);
 end if;
 if partner is not null then
  if not exists(select from public.group_members where group_id=g and user_id=partner and revoked_at is null) then raise exception 'Participante inválido'; end if;
  insert into public.transaction_splits(group_id,transaction_id,participant,share) values(g,target,partner,portion),(g,target,auth.uid(),t.amount-portion);
 end if;
 if coalesce(photo,'')<>'' then
  insert into public.transaction_attachments(group_id,transaction_id,storage_path,receipt) values(g,target,'inline/'||target,photo);
 end if;
 return target;
end $$;

create function public.import_statement(g uuid, account uuid, fmt text, digest text, items jsonb)
returns integer language plpgsql security invoker set search_path='' as $$
declare batch uuid; imported uuid; item jsonb; n integer:=0;
begin
 insert into public.import_batches(group_id,account_id,file_format,fingerprint) values(g,account,fmt,digest) returning id into batch;
 for item in select jsonb_array_elements(items) loop
  insert into public.imported_transactions(group_id,batch_id,source_key,raw_data,review_state)
   values(g,batch,item->>'source',item,'approved') returning id into imported;
  insert into public.transactions(group_id,account_id,description,amount,kind,competence,paid_on,state,origin,source_key,imported_id)
   values(g,account,item->>'name',abs((item->>'amount')::numeric)/100,case when (item->>'amount')::numeric>0 then 'income' else 'expense' end,
   (item->>'date')::date,(item->>'date')::date,'posted','import',item->>'source',imported);
  n:=n+1;
 end loop;
 if n=0 then raise exception 'Extrato vazio'; end if;
 return n;
end $$;
revoke all on function public.save_movement(uuid,uuid,jsonb,uuid,uuid,numeric,text,boolean),public.import_statement(uuid,uuid,text,text,jsonb) from public,anon;
grant execute on function public.save_movement(uuid,uuid,jsonb,uuid,uuid,numeric,text,boolean),public.import_statement(uuid,uuid,text,text,jsonb) to authenticated;
notify pgrst,'reload schema';
