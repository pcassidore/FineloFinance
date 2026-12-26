alter table public.import_batches drop constraint import_batches_file_format_check,
 add constraint import_batches_file_format_check check(file_format in ('csv','ofx','pdf'));
create or replace function public.import_statement(g uuid, account uuid, fmt text, digest text, items jsonb)
returns integer language plpgsql security invoker set search_path='' as $$
declare batch uuid; imported uuid; item jsonb; n integer:=0;
begin
 insert into public.import_batches(group_id,account_id,file_format,fingerprint) values(g,account,fmt,digest) on conflict(account_id,fingerprint) do update set fingerprint=excluded.fingerprint returning id into batch;
 for item in select jsonb_array_elements(items) loop
  insert into public.imported_transactions(group_id,batch_id,source_key,raw_data,review_state)
   values(g,batch,item->>'source',item,'approved') on conflict(batch_id,source_key) do update set review_state='approved' returning id into imported;
  insert into public.transactions(group_id,account_id,description,amount,kind,competence,paid_on,state,origin,source_key,imported_id,category_id)
   values(g,account,item->>'name',abs((item->>'amount')::numeric)/100,case when (item->>'amount')::numeric>0 then 'income' else 'expense' end,
   (item->>'date')::date,(item->>'date')::date,'posted','import',item->>'source',imported,nullif(item->>'categoryId','')::uuid);
  n:=n+1;
 end loop;
 if n=0 then raise exception 'Extrato vazio'; end if;
 return n;
end $$;

alter table public.projects add column target_history jsonb not null default '[]';
create function finance_private.record_target() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='INSERT' then new.target_history:='[]';
 else
  new.target_history:=old.target_history;
  if old.target is distinct from new.target then
   new.target_history:=old.target_history||jsonb_build_object('before',old.target,'after',new.target,'at',clock_timestamp());
  end if;
 end if;
 return new;
end $$;
revoke all on function finance_private.record_target() from public,anon,authenticated;
create trigger record_target before insert or update on public.projects for each row execute function finance_private.record_target();

create function public.save_goal(g uuid, goal uuid, title text, amount numeric, due date, tasks jsonb)
returns uuid language plpgsql security invoker set search_path='' as $$
declare target_id uuid:=coalesce(goal,gen_random_uuid()); task jsonb;
begin
 if nullif(trim(title),'') is null or jsonb_typeof(tasks) is distinct from 'array' then raise exception 'Dados inválidos'; end if;
 if goal is null then
  insert into public.projects(id,group_id,name,kind,target,deadline) values(target_id,g,title,'custom',amount,due);
 else
  update public.projects set name=title,target=amount,deadline=due where id=goal and group_id=g and owner_id=auth.uid();
  if not found then raise exception 'Meta indisponível'; end if;
 end if;
 delete from public.project_milestones m where m.project_id=target_id and not exists
 (select from jsonb_array_elements(tasks) j where j->>'id'=m.id::text);
 for task in select jsonb_array_elements(tasks) loop
  if nullif(trim(task->>'name'),'') is null then raise exception 'Tarefa sem nome'; end if;
  insert into public.project_milestones(id,group_id,project_id,name,deadline,completed_on)
   values((task->>'id')::uuid,g,target_id,task->>'name',nullif(task->>'due','')::date,nullif(task->>'completed','')::date)
   on conflict(id) do update set name=excluded.name,deadline=excluded.deadline,completed_on=excluded.completed_on
   where public.project_milestones.project_id=target_id;
  if not found then raise exception 'Tarefa inválida'; end if;
 end loop;
 return target_id;
end $$;

-- Only process the IDs reviewed by the user, within their group and month.
create function public.review_month(g uuid, period text, ids uuid[], pairs uuid[], destination uuid, suggestions jsonb)
returns void language plpgsql security invoker set search_path='' as $$
declare t record; n int:=0; first_day date:=(period||'-01')::date; opened date;
begin
 if destination is not null then
  select opening_date into strict opened from public.financial_accounts where id=destination and group_id=g and owner_id=auth.uid() and not archived;
 end if;
 if (destination is not null or suggestions is not null) and cardinality(pairs)>0 then raise exception 'Transferência inválida'; end if;
 for t in select id,coalesce(paid_on,due_on,competence) as day,category_id from public.transactions
  where group_id=g and owner_id=auth.uid() and id=any(ids)
  order by reimburses_id nulls last,id for update loop
  if t.day<first_day or t.day>=first_day+interval '1 month' then raise exception 'Período inválido'; end if;
  if destination is not null then
   if t.day<opened then raise exception 'Conta ainda não aberta'; end if;
   update public.transactions set account_id=destination where id=t.id;
  elsif suggestions is not null then
   if t.category_id is not null or suggestions->>t.id::text is null then raise exception 'Categoria alterada'; end if;
   update public.transactions set category_id=(suggestions->>t.id::text)::uuid where id=t.id;
  else
   perform public.save_movement(g,t.id,null,null,null,null,null,true);
  end if;
  n:=n+1;
 end loop;
 if n<>cardinality(ids) then raise exception 'Movimentação indisponível'; end if;
 delete from public.transfers where id=any(pairs) and group_id=g and owner_id=auth.uid() and paid_on>=first_day and paid_on<first_day+interval '1 month';
 get diagnostics n=row_count;
 if n<>cardinality(pairs) then raise exception 'Transferência indisponível'; end if;
end $$;
revoke all on function public.save_goal(uuid,uuid,text,numeric,date,jsonb),public.review_month(uuid,text,uuid[],uuid[],uuid,jsonb) from public,anon;
grant execute on function public.save_goal(uuid,uuid,text,numeric,date,jsonb),public.review_month(uuid,text,uuid[],uuid[],uuid,jsonb) to authenticated;
notify pgrst,'reload schema';
