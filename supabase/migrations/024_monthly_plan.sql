-- Monetary task values enter the API as integer cents.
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
 delete from public.project_milestones m where m.project_id=target_id and not exists
 (select from jsonb_array_elements(tasks) j where j->>'id'=m.id::text);
 for task in select jsonb_array_elements(tasks) loop
  if nullif(trim(task->>'name'),'') is null then raise exception 'Tarefa sem nome'; end if;
  insert into public.project_milestones(id,group_id,project_id,name,deadline,completed_on,planned,actual)
   values((task->>'id')::uuid,g,target_id,task->>'name',nullif(task->>'due','')::date,nullif(task->>'completed','')::date,
    (task->>'amount')::bigint/100.0,case when nullif(task->>'completed','') is not null then (task->>'amount')::bigint/100.0 end)
   on conflict(id) do update set name=excluded.name,deadline=excluded.deadline,completed_on=excluded.completed_on,
    planned=case when task ? 'amount' then excluded.planned else public.project_milestones.planned end,
    actual=case when excluded.completed_on is null then null when task ? 'amount' then excluded.actual else public.project_milestones.planned end
   where public.project_milestones.project_id=target_id;
  if not found then raise exception 'Tarefa inválida'; end if;
 end loop;
 return target_id;
end $$;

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
 where m.project_id=p.id and m.completed_on is not null),0) as paid
) funds;

alter table public.monthly_budgets add column history jsonb not null default '[]';
create unique index one_group_budget on public.monthly_budgets(group_id,month_start,category_id) nulls not distinct where shared;
create policy personal_budget_visibility on public.monthly_budgets as restrictive for select to authenticated
 using (shared or owner_id=(select auth.uid()));

create function finance_private.budget_history() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='INSERT' then
   new.history='[]';
 else
   if (new.owner_id,new.group_id,new.month_start,new.category_id,new.shared) is distinct from
      (old.owner_id,old.group_id,old.month_start,old.category_id,old.shared) then
      raise exception 'Identificação do orçamento inválida';
   end if;
   new.history=old.history;
   if new.limit_amount is distinct from old.limit_amount then
     new.history=old.history || jsonb_build_object('at',now(),'before',old.limit_amount,'after',new.limit_amount);
   end if;
 end if;
 return new;
end $$;
create trigger record_budget_history before insert or update on public.monthly_budgets
for each row execute function finance_private.budget_history();
