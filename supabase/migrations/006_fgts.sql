create table public.fgts_accounts (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  employment_id uuid not null,
  name text not null,
  deposit_rate numeric(10,7) check(deposit_rate between 0 and 1),
  foreign key (group_id,owner_id) references public.group_members(group_id,user_id),
  unique(group_id,id),
  unique(group_id,owner_id,id),
  foreign key (group_id,owner_id,employment_id) references public.employment_profiles(group_id,owner_id,id)
);
call finance_private.protect('public.fgts_accounts');

create table public.fgts_balance_history (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  fgts_id uuid not null,
  as_of date not null,
  last_competence date not null,
  confirmed nonnegative_amount not null,
  unique(fgts_id,as_of),
  foreign key (group_id,owner_id) references public.group_members(group_id,user_id),
  unique(group_id,id),
  unique(group_id,owner_id,id),
  foreign key (group_id,owner_id,fgts_id) references public.fgts_accounts(group_id,owner_id,id)
);
call finance_private.protect('public.fgts_balance_history');

create table public.fgts_blocked_contracts (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  balance_id uuid not null,
  institution text,
  contract_ref text not null,
  blocked nonnegative_amount not null,
  starts_on date,
  release_expected date,
  active boolean not null default true,
  notes text,
  unique(balance_id,contract_ref),
  foreign key (group_id,owner_id) references public.group_members(group_id,user_id),
  unique(group_id,id),
  unique(group_id,owner_id,id),
  foreign key (group_id,owner_id,balance_id) references public.fgts_balance_history(group_id,owner_id,id)
);
call finance_private.protect('public.fgts_blocked_contracts');

create table public.fgts_contributions (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  fgts_id uuid not null,
  competence date not null,
  kind text not null,
  amount positive_amount not null,
  deposited_on date not null,
  unique(fgts_id,competence,kind),
  foreign key (group_id,owner_id) references public.group_members(group_id,user_id),
  unique(group_id,id),
  unique(group_id,owner_id,id),
  foreign key (group_id,owner_id,fgts_id) references public.fgts_accounts(group_id,owner_id,id)
);
call finance_private.protect('public.fgts_contributions');

create table public.fgts_projections (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  balance_id uuid not null,
  competence date not null,
  deposit nonnegative_amount not null,
  interest money_amount not null,
  distribution nonnegative_amount not null default 0,
  unique(balance_id,competence),
  foreign key (group_id,owner_id) references public.group_members(group_id,user_id),
  unique(group_id,id),
  unique(group_id,owner_id,id),
  foreign key (group_id,owner_id,balance_id) references public.fgts_balance_history(group_id,owner_id,id)
);
call finance_private.protect('public.fgts_projections');

create table public.fgts_adjustments (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  fgts_id uuid not null,
  adjusted_on date not null,
  amount money_amount not null,
  reason text not null,
  foreign key (group_id,owner_id) references public.group_members(group_id,user_id),
  unique(group_id,id),
  unique(group_id,owner_id,id),
  foreign key (group_id,owner_id,fgts_id) references public.fgts_accounts(group_id,owner_id,id)
);
call finance_private.protect('public.fgts_adjustments');

create view public.fgts_availability with (security_invoker=true) as
select h.group_id,h.fgts_id,h.id balance_id,h.as_of,h.confirmed,b.blocked,
 greatest(0,h.confirmed-b.blocked) unblocked,b.blocked>h.confirmed inconsistent
from public.fgts_balance_history h cross join lateral (
 select coalesce(sum(blocked),0) blocked from public.fgts_blocked_contracts where balance_id=h.id and active
) b;
