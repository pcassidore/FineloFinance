-- One posted expense or card installment can fund at most one milestone.
alter table public.project_milestones
 add column bank_expense uuid unique,
 add column card_expense uuid unique,
 add check(num_nonnulls(bank_expense,card_expense)<=1),
 add foreign key(group_id,owner_id,bank_expense) references public.transactions(group_id,owner_id,id) on delete set null (bank_expense),
 add foreign key(group_id,owner_id,card_expense) references public.installments(group_id,owner_id,id) on delete set null (card_expense);

create function finance_private.check_goal_expense() returns trigger language plpgsql set search_path='' as $$
declare cost numeric; happened date;
begin
 if new.bank_expense is not null then
  select t.amount,t.paid_on into cost,happened from public.transactions t
  where t.id=new.bank_expense and t.owner_id=new.owner_id and t.group_id=new.group_id
   and t.state='posted' and t.kind='expense' and t.reimburses_id is null
   and lower(t.description) !~ '(pagamento|pagto|pgto|debito|débito).*fatura'
   and not exists(select 1 from public.project_transactions pt where pt.transaction_id=t.id and pt.project_id<>new.project_id)
   and not exists(select 1 from public.transactions r where r.reimburses_id=t.id and r.state='posted')
   for share of t;
 elsif new.card_expense is not null then
  select i.amount,p.purchased_on into cost,happened from public.installments i
   join public.card_purchases p on p.id=i.purchase_id
   where i.id=new.card_expense and i.group_id=new.group_id and i.owner_id=new.owner_id
   and not p.is_credit and coalesce(p.line_kind,'purchase')='purchase' for share of i,p;
 else
  if tg_op='UPDATE' and coalesce(old.bank_expense,old.card_expense) is not null then
   new.actual=null; new.completed_on=null;
  end if;
  return new;
 end if;
 if cost is null or cost is distinct from new.actual then raise exception 'Despesa indisponível ou alterada'; end if;
 new.completed_on=happened;
 return new;
end $$;
create trigger check_goal_expense before insert or update on public.project_milestones
 for each row execute function finance_private.check_goal_expense();

create or replace function public.save_goal(g uuid, goal uuid, title text, amount numeric, due date, tasks jsonb)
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
 -- Reject stale forms, including a task removed while another session linked it.
 if exists(select 1 from public.project_milestones m where m.project_id=target_id and
   coalesce(m.bank_expense,m.card_expense) is distinct from
   (select (j->>'previousExpense')::uuid from jsonb_array_elements(tasks) j where j->>'id'=m.id::text)) then
  raise exception 'Os vínculos da meta mudaram';
 end if;
 delete from public.project_milestones m where m.project_id=target_id and not exists
 (select from jsonb_array_elements(tasks) j where j->>'id'=m.id::text);
 for task in select jsonb_array_elements(tasks) loop
  if nullif(trim(task->>'name'),'') is null then raise exception 'Tarefa sem nome'; end if;
  insert into public.project_milestones(id,group_id,project_id,name,deadline,completed_on,planned,actual,bank_expense,card_expense)
   values((task->>'id')::uuid,g,target_id,task->>'name',nullif(task->>'due','')::date,nullif(task->>'completed','')::date,
    (task->>'amount')::bigint/100.0,case when coalesce(task->>'bankExpense',task->>'cardExpense') is not null then (task->>'actual')::bigint/100.0 when nullif(task->>'completed','') is not null then (task->>'amount')::bigint/100.0 end,(task->>'bankExpense')::uuid,(task->>'cardExpense')::uuid)
   on conflict(id) do update set name=excluded.name,deadline=excluded.deadline,completed_on=excluded.completed_on,
    bank_expense=excluded.bank_expense,card_expense=excluded.card_expense,
    planned=case when task ? 'amount' then excluded.planned else public.project_milestones.planned end,
    actual=case when coalesce(excluded.bank_expense,excluded.card_expense) is not null then excluded.actual when excluded.completed_on is null then null when task ? 'amount' then excluded.actual else public.project_milestones.planned end
   where public.project_milestones.project_id=target_id;
  if not found then raise exception 'Tarefa inválida'; end if;
 end loop;
 return target_id;
end $$;
