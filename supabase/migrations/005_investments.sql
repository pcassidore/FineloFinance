create table public.investment_products (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  name text not null,
  institution_id uuid,
  terms jsonb not null default '{}',
  unique nulls not distinct(group_id,institution_id,name),
  foreign key (group_id,owner_id) references public.group_members(group_id,user_id),
  unique(group_id,id),
  unique(group_id,owner_id,id),
  foreign key (group_id,institution_id) references public.financial_institutions(group_id,id)
);
call finance_private.protect('public.investment_products');

create table public.investment_accounts (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  product_id uuid not null,
  name text not null,
  maturity date,
  liquidity text not null,
  opened_on date not null,
  foreign key (group_id,owner_id) references public.group_members(group_id,user_id),
  unique(group_id,id),
  unique(group_id,owner_id,id),
  foreign key (group_id,product_id) references public.investment_products(group_id,id)
);
call finance_private.protect('public.investment_accounts');

create table public.investment_rate_history (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  investment_id uuid not null,
  effective_on date not null,
  index_name text not null,
  rate numeric(16,8) not null,
  conditions jsonb not null default '{}',
  unique(investment_id,effective_on),
  foreign key (group_id,owner_id) references public.group_members(group_id,user_id),
  unique(group_id,id),
  unique(group_id,owner_id,id),
  foreign key (group_id,owner_id,investment_id) references public.investment_accounts(group_id,owner_id,id)
);
call finance_private.protect('public.investment_rate_history');

create table public.market_indices (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  name text not null,
  reference_date date not null,
  rate numeric(18,10) not null,
  source text not null,
  unique(group_id,name,reference_date),
  foreign key (group_id,owner_id) references public.group_members(group_id,user_id),
  unique(group_id,id),
  unique(group_id,owner_id,id)
);
call finance_private.protect('public.market_indices');

create table public.investment_valuations (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  investment_id uuid not null,
  as_of date not null,
  estimated nonnegative_amount not null,
  confirmed nonnegative_amount,
  unique(investment_id,as_of),
  foreign key (group_id,owner_id) references public.group_members(group_id,user_id),
  unique(group_id,id),
  unique(group_id,owner_id,id),
  foreign key (group_id,owner_id,investment_id) references public.investment_accounts(group_id,owner_id,id)
);
call finance_private.protect('public.investment_valuations');

create table public.investment_transactions (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  investment_id uuid not null,
  account_id uuid not null,
  kind text not null check(kind in ('deposit','redemption')),
  amount positive_amount not null,
  occurred_on date not null,
  unique(group_id,owner_id,investment_id,id,kind),
  foreign key (group_id,owner_id) references public.group_members(group_id,user_id),
  unique(group_id,id),
  unique(group_id,owner_id,id),
  foreign key (group_id,owner_id,investment_id) references public.investment_accounts(group_id,owner_id,id),
  foreign key (group_id,owner_id,account_id) references public.financial_accounts(group_id,owner_id,id)
);
call finance_private.protect('public.investment_transactions');

create table public.investment_contributions (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  investment_id uuid not null,
  movement_id uuid not null unique,
  kind text generated always as ('deposit'::text) stored,
  foreign key(group_id,owner_id,investment_id,movement_id,kind) references public.investment_transactions(group_id,owner_id,investment_id,id,kind),
  unique(group_id,owner_id,investment_id,id),
  foreign key (group_id,owner_id) references public.group_members(group_id,user_id),
  unique(group_id,id),
  unique(group_id,owner_id,id),
  foreign key (group_id,owner_id,investment_id) references public.investment_accounts(group_id,owner_id,id)
);
call finance_private.protect('public.investment_contributions');

create table public.investment_redemptions (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  investment_id uuid not null,
  movement_id uuid not null unique,
  kind text generated always as ('redemption'::text) stored,
  estimated_net nonnegative_amount not null,
  confirmed_net nonnegative_amount,
  foreign key(group_id,owner_id,investment_id,movement_id,kind) references public.investment_transactions(group_id,owner_id,investment_id,id,kind),
  unique(group_id,owner_id,investment_id,id),
  foreign key (group_id,owner_id) references public.group_members(group_id,user_id),
  unique(group_id,id),
  unique(group_id,owner_id,id),
  foreign key (group_id,owner_id,investment_id) references public.investment_accounts(group_id,owner_id,id)
);
call finance_private.protect('public.investment_redemptions');

create table public.investment_tax_rules (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  product_id uuid not null,
  name text not null,
  tax_type text not null check(tax_type in ('IR','IOF','come_cotas','exempt','other')),
  foreign key (group_id,owner_id) references public.group_members(group_id,user_id),
  unique(group_id,id),
  unique(group_id,owner_id,id),
  foreign key (group_id,product_id) references public.investment_products(group_id,id)
);
call finance_private.protect('public.investment_tax_rules');

create table public.tax_rule_history (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  rule_id uuid not null,
  valid_from date not null,
  valid_until date check(valid_until>=valid_from),
  parameters jsonb not null,
  source text not null,
  verified_on date not null,
  unique(rule_id,valid_from),
  foreign key (group_id,owner_id) references public.group_members(group_id,user_id),
  unique(group_id,id),
  unique(group_id,owner_id,id),
  foreign key (group_id,rule_id) references public.investment_tax_rules(group_id,id)
);
call finance_private.protect('public.tax_rule_history');

create table public.investment_tax_events (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  investment_id uuid not null,
  redemption_id uuid not null,
  contribution_id uuid not null,
  rule_version uuid not null,
  tax_base nonnegative_amount not null,
  estimated nonnegative_amount not null,
  confirmed nonnegative_amount,
  foreign key(group_id,owner_id,investment_id,redemption_id) references public.investment_redemptions(group_id,owner_id,investment_id,id),
  foreign key(group_id,owner_id,investment_id,contribution_id) references public.investment_contributions(group_id,owner_id,investment_id,id),
  foreign key (group_id,owner_id) references public.group_members(group_id,user_id),
  unique(group_id,id),
  unique(group_id,owner_id,id),
  foreign key (group_id,owner_id,investment_id) references public.investment_accounts(group_id,owner_id,id),
  foreign key (group_id,rule_version) references public.tax_rule_history(group_id,id)
);
call finance_private.protect('public.investment_tax_events');

create table public.investment_collaterals (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  investment_id uuid not null,
  card_id uuid not null,
  credit_limit_generated nonnegative_amount not null,
  committed_amount nonnegative_amount not null default 0,
  unique(investment_id),
  foreign key (group_id,owner_id) references public.group_members(group_id,user_id),
  unique(group_id,id),
  unique(group_id,owner_id,id),
  foreign key (group_id,owner_id,investment_id) references public.investment_accounts(group_id,owner_id,id),
  foreign key (group_id,owner_id,card_id) references public.credit_cards(group_id,owner_id,id)
);
call finance_private.protect('public.investment_collaterals');

create view public.collateral_availability with (security_invoker=true) as
select c.group_id,c.investment_id,c.card_id,c.credit_limit_generated,c.committed_amount,v.as_of,
 v.balance as invested_amount, case when v.balance is not null then greatest(0,v.balance-c.committed_amount) end as withdrawable_amount,
 v.balance<c.committed_amount as inconsistent
from public.investment_collaterals c left join lateral (
 select as_of,coalesce(confirmed,estimated) balance from public.investment_valuations
 where investment_id=c.investment_id order by as_of desc limit 1
) v on true;
