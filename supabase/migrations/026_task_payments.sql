-- One row per confirmed transaction or installment, always scoped to the task owner.
create table public.task_payments (
 id uuid primary key default gen_random_uuid(),
 group_id uuid not null, owner_id uuid not null default auth.uid(),
 created_at timestamptz not null default now(),
 task_id uuid not null,
 bank_expense uuid unique, card_expense uuid unique,
 actual positive_amount not null, paid_on date not null,
 check(num_nonnulls(bank_expense,card_expense)=1),
 foreign key(group_id,owner_id,task_id) references public.project_milestones(group_id,owner_id,id) on delete cascade,
 foreign key(group_id,owner_id,bank_expense) references public.transactions(group_id,owner_id,id) on delete cascade,
 foreign key(group_id,owner_id,card_expense) references public.installments(group_id,owner_id,id) on delete cascade
);
create index task_payments_task on public.task_payments(task_id);
call finance_private.protect('public.task_payments');

insert into public.task_payments(group_id,owner_id,task_id,bank_expense,card_expense,actual,paid_on)
 select group_id,owner_id,id,bank_expense,card_expense,actual,completed_on from public.project_milestones
 where coalesce(bank_expense,card_expense) is not null;
drop trigger check_goal_expense on public.project_milestones;
update public.project_milestones set bank_expense=null,card_expense=null,
 completed_on=case when actual>=coalesce(planned,0) then completed_on end
 where coalesce(bank_expense,card_expense) is not null;
alter table public.project_milestones add check(bank_expense is null and card_expense is null);

create or replace function finance_private.check_goal_expense() returns trigger language plpgsql set search_path='' as $$
declare cost numeric; happened date;
begin
 if new.bank_expense is not null then
  select t.amount,t.paid_on into cost,happened from public.transactions t
  where t.id=new.bank_expense and t.owner_id=new.owner_id and t.group_id=new.group_id
   and t.state='posted' and t.kind='expense' and t.reimburses_id is null
   and lower(t.description) !~ '(pagamento|pagto|pgto|debito|débito).*fatura'
   and not exists(select 1 from public.project_transactions pt where pt.transaction_id=t.id and pt.project_id<>(select project_id from public.project_milestones where id=new.task_id))
   and not exists(select 1 from public.transactions r where r.reimburses_id=t.id and r.state='posted')
   for share of t;
 elsif new.card_expense is not null then
  select i.amount,p.purchased_on into cost,happened from public.installments i
   join public.card_purchases p on p.id=i.purchase_id
   where i.id=new.card_expense and i.group_id=new.group_id and i.owner_id=new.owner_id
   and not p.is_credit and coalesce(p.line_kind,'purchase')='purchase' for share of i,p;

 end if;
 if cost is null or cost is distinct from new.actual then raise exception 'Despesa indisponível ou alterada'; end if;
 new.paid_on=happened;
 return new;
end $$;
create trigger check_goal_expense before insert on public.task_payments
 for each row execute function finance_private.check_goal_expense();
revoke update on public.task_payments from authenticated;

create function finance_private.task_balance() returns trigger language plpgsql set search_path='' as $$
declare k uuid:=coalesce(new.task_id,old.task_id);
begin
 update public.project_milestones m set actual=s.total,
 completed_on=case when s.total>=coalesce(m.planned,0) then s.last_payment end
 from (select sum(actual) total,max(paid_on) last_payment from public.task_payments where task_id=k) s
 where m.id=k;
 return null;
end $$;
create trigger refresh_task_balance after insert or delete on public.task_payments
 for each row execute function finance_private.task_balance();

create or replace view public.project_progress with (security_invoker=true) as
select p.group_id,p.id,
 round(100*(funds.reserved+funds.paid)/p.target,2) financial_pct,
 (select round(100.0*count(completed_on)/nullif(count(*),0),2) from public.project_milestones where project_id=p.id) stages_pct,
 round(100*coalesce((select sum(case when t.kind='expense' then t.amount else -t.amount end)
 from public.project_transactions pt join public.transactions t on t.id=pt.transaction_id
 where pt.project_id=p.id and t.state='posted' and t.kind in ('expense','refund')),0)
 /(select sum(amount) from public.project_budgets where project_id=p.id),2) budget_pct
, funds.reserved, funds.paid
from public.projects p cross join lateral (
 select coalesce((select sum(reserved) from public.project_accounts where project_id=p.id),0)
 +coalesce((select sum(reserved) from public.project_investments where project_id=p.id),0)
 +coalesce((select sum(least(f.eligible,a.unblocked)) from public.project_fgts f join public.fgts_availability a using(balance_id)
 where f.project_id=p.id and not a.inconsistent and not exists(select 1 from public.fgts_balance_history h where h.fgts_id=a.fgts_id and h.as_of>a.as_of)),0) as reserved,
 coalesce((select sum(m.actual) from public.project_milestones m
 where m.project_id=p.id),0) as paid
) funds;

create or replace function public.save_goal(g uuid, goal uuid, title text, amount numeric, due date, tasks jsonb)
returns uuid language plpgsql security invoker set search_path='' as $$
declare target_id uuid:=coalesce(goal,gen_random_uuid()); task jsonb; links jsonb; expected numeric; manual numeric; finished date;
begin
 if nullif(trim(title),'') is null or jsonb_typeof(tasks) is distinct from 'array' then raise exception 'Dados inválidos'; end if;
 if goal is null then
  insert into public.projects(id,group_id,name,kind,target,deadline) values(target_id,g,title,'custom',amount,due);
 else
  update public.projects set name=title,target=amount,deadline=due where id=goal and group_id=g and owner_id=auth.uid();
  if not found then raise exception 'Meta indisponível'; end if;
 end if;

 -- Compare the previous set, independent of ordering. Older clients may send one id.
 if exists(select from public.project_milestones m where m.project_id=target_id and
   array(select coalesce(p.bank_expense,p.card_expense) from public.task_payments p where p.task_id=m.id order by 1)
   is distinct from array(select x::uuid from jsonb_array_elements(tasks) j cross join lateral
    jsonb_array_elements_text(coalesce(j->'previousIds',case when j->>'previousExpense' is null then '[]'::jsonb else jsonb_build_array(j->>'previousExpense') end)) x
    where j->>'id'=m.id::text order by 1)) then raise exception 'Os vínculos da meta mudaram'; end if;
 -- Release previous assignments together so moving a payment does not depend on task order.
 if exists(select 1 from jsonb_array_elements(tasks) j group by (j->>'id')::uuid having count(*)>1) then
  raise exception 'Tarefa repetida';
 end if;
 delete from public.task_payments p using public.project_milestones m
  where m.id=p.task_id and m.project_id=target_id;
 delete from public.project_milestones m where m.project_id=target_id and not exists
 (select from jsonb_array_elements(tasks) j where j->>'id'=m.id::text);
 for task in select jsonb_array_elements(tasks) loop
  if nullif(trim(task->>'name'),'') is null then raise exception 'Tarefa sem nome'; end if;
  expected=(task->>'amount')::bigint/100.0;
  links=coalesce(task->'payments',case when coalesce(task->>'bankExpense',task->>'cardExpense') is null then '[]'::jsonb
    else jsonb_build_array(jsonb_build_object('kind',case when task->>'bankExpense' is null then 'card' else 'bank' end,
    'id',coalesce(task->>'bankExpense',task->>'cardExpense'),'amount',task->>'actual')) end);
  finished=nullif(task->>'completed','')::date;
  manual=coalesce((task->>'manual')::bigint/100.0,case when finished is not null then expected end);
  if manual>0 then finished=case when manual>=coalesce(expected,0) then coalesce(finished,current_date) end; end if;
  insert into public.project_milestones(id,group_id,project_id,name,deadline,planned)
   values((task->>'id')::uuid,g,target_id,task->>'name',nullif(task->>'due','')::date,expected)
   on conflict(id) do update set name=excluded.name,deadline=excluded.deadline,planned=excluded.planned
   where public.project_milestones.project_id=target_id;
  if not found then raise exception 'Tarefa inválida'; end if;
  if jsonb_array_length(links)=0 then
   update public.project_milestones set completed_on=finished,actual=manual where id=(task->>'id')::uuid;
  else
   insert into public.task_payments(group_id,task_id,bank_expense,card_expense,actual)
    select g,(task->>'id')::uuid,case when j->>'kind'='bank' then (j->>'id')::uuid end,
      case when j->>'kind'='card' then (j->>'id')::uuid end,(j->>'amount')::bigint/100.0
    from jsonb_array_elements(links) j;
  end if;
 end loop;
 return target_id;
end $$;
