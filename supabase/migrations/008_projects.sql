create table public.projects (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  name text not null,
  description text,
  kind text not null,
  priority smallint,
  status text not null default 'planning',
  target positive_amount not null,
  deadline date,
  alternative_deadline date,
  monthly_goal nonnegative_amount,
  foreign key (group_id,owner_id) references public.group_members(group_id,user_id),
  unique(group_id,id),
  unique(group_id,owner_id,id)
);
call finance_private.protect('public.projects');

create table public.project_members (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  project_id uuid not null,
  participant uuid not null,
  foreign key(group_id,participant) references public.group_members,
  unique(project_id,participant),
  foreign key (group_id,owner_id) references public.group_members(group_id,user_id),
  unique(group_id,id),
  unique(group_id,owner_id,id),
  foreign key (group_id,owner_id,project_id) references public.projects(group_id,owner_id,id)
);
call finance_private.protect('public.project_members');

create table public.project_milestones (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  project_id uuid not null,
  name text not null,
  responsible uuid,
  foreign key(group_id,responsible) references public.group_members,
  deadline date,
  planned nonnegative_amount,
  actual nonnegative_amount,
  completed_on date,
  foreign key (group_id,owner_id) references public.group_members(group_id,user_id),
  unique(group_id,id),
  unique(group_id,owner_id,id),
  foreign key (group_id,owner_id,project_id) references public.projects(group_id,owner_id,id)
);
call finance_private.protect('public.project_milestones');

create table public.project_accounts (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  project_id uuid not null,
  account_id uuid not null,
  reserved nonnegative_amount not null,
  unique(project_id,account_id),
  foreign key (group_id,owner_id) references public.group_members(group_id,user_id),
  unique(group_id,id),
  unique(group_id,owner_id,id),
  foreign key (group_id,owner_id,project_id) references public.projects(group_id,owner_id,id),
  foreign key (group_id,account_id) references public.financial_accounts(group_id,id)
);
call finance_private.protect('public.project_accounts');

create table public.project_investments (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  project_id uuid not null,
  investment_id uuid not null,
  reserved nonnegative_amount not null,
  unique(project_id,investment_id),
  foreign key (group_id,owner_id) references public.group_members(group_id,user_id),
  unique(group_id,id),
  unique(group_id,owner_id,id),
  foreign key (group_id,owner_id,project_id) references public.projects(group_id,owner_id,id),
  foreign key (group_id,investment_id) references public.investment_accounts(group_id,id)
);
call finance_private.protect('public.project_investments');

create table public.project_fgts (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  project_id uuid not null,
  balance_id uuid not null,
  eligible nonnegative_amount not null,
  confirmed_on date not null,
  unique(project_id,balance_id),
  foreign key (group_id,owner_id) references public.group_members(group_id,user_id),
  unique(group_id,id),
  unique(group_id,owner_id,id),
  foreign key (group_id,owner_id,project_id) references public.projects(group_id,owner_id,id),
  foreign key (group_id,balance_id) references public.fgts_balance_history(group_id,id)
);
call finance_private.protect('public.project_fgts');

create table public.project_transactions (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  project_id uuid not null,
  transaction_id uuid not null,
  unique(project_id,transaction_id),
  foreign key (group_id,owner_id) references public.group_members(group_id,user_id),
  unique(group_id,id),
  unique(group_id,owner_id,id),
  foreign key (group_id,owner_id,project_id) references public.projects(group_id,owner_id,id),
  foreign key (group_id,transaction_id) references public.transactions(group_id,id)
);
call finance_private.protect('public.project_transactions');

create table public.project_progress_history (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  project_id uuid not null,
  as_of date not null,
  reserved nonnegative_amount not null,
  spent money_amount not null,
  completed integer not null check(completed>=0),
  unique(project_id,as_of),
  foreign key (group_id,owner_id) references public.group_members(group_id,user_id),
  unique(group_id,id),
  unique(group_id,owner_id,id),
  foreign key (group_id,owner_id,project_id) references public.projects(group_id,owner_id,id)
);
call finance_private.protect('public.project_progress_history');

create table public.project_budgets (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  project_id uuid not null,
  name text not null,
  amount positive_amount not null,
  unique(project_id,name),
  foreign key (group_id,owner_id) references public.group_members(group_id,user_id),
  unique(group_id,id),
  unique(group_id,owner_id,id),
  foreign key (group_id,owner_id,project_id) references public.projects(group_id,owner_id,id)
);
call finance_private.protect('public.project_budgets');

create view public.project_progress with (security_invoker=true) as
select p.group_id,p.id,
 round(100*(coalesce((select sum(reserved) from public.project_accounts where project_id=p.id),0)
 +coalesce((select sum(reserved) from public.project_investments where project_id=p.id),0)
 +coalesce((select sum(least(f.eligible,a.unblocked)) from public.project_fgts f join public.fgts_availability a using(balance_id)
 where f.project_id=p.id and not a.inconsistent and not exists(select 1 from public.fgts_balance_history h where h.fgts_id=a.fgts_id and h.as_of>a.as_of)),0))/p.target,2) financial_pct,
 (select round(100.0*count(completed_on)/nullif(count(*),0),2) from public.project_milestones where project_id=p.id) stages_pct,
 round(100*coalesce((select sum(case when t.kind='expense' then t.amount else -t.amount end)
 from public.project_transactions pt join public.transactions t on t.id=pt.transaction_id
 where pt.project_id=p.id and t.state='posted' and t.kind in ('expense','refund')),0)
 /(select sum(amount) from public.project_budgets where project_id=p.id),2) budget_pct
from public.projects p;
