create table public.financial_institutions (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  name text not null,
  unique(group_id,name),
  foreign key (group_id,owner_id) references public.group_members(group_id,user_id),
  unique(group_id,id),
  unique(group_id,owner_id,id)
);
call finance_private.protect('public.financial_institutions');

create table public.financial_accounts (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  institution_id uuid,
  name text not null,
  kind text not null,
  opening_balance money_amount not null default 0,
  opening_date date not null default current_date,
  foreign key (group_id,owner_id) references public.group_members(group_id,user_id),
  unique(group_id,id),
  unique(group_id,owner_id,id),
  foreign key (group_id,institution_id) references public.financial_institutions(group_id,id)
);
call finance_private.protect('public.financial_accounts');

create table public.account_balances (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  account_id uuid not null,
  as_of date not null,
  balance money_amount not null,
  unique(account_id,as_of),
  foreign key (group_id,owner_id) references public.group_members(group_id,user_id),
  unique(group_id,id),
  unique(group_id,owner_id,id),
  foreign key (group_id,owner_id,account_id) references public.financial_accounts(group_id,owner_id,id)
);
call finance_private.protect('public.account_balances');

create table public.transaction_categories (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  name text not null,
  parent_id uuid,
  unique nulls not distinct(group_id,parent_id,name),
  foreign key (group_id,owner_id) references public.group_members(group_id,user_id),
  unique(group_id,id),
  unique(group_id,owner_id,id),
  foreign key (group_id,parent_id) references public.transaction_categories(group_id,id)
);
call finance_private.protect('public.transaction_categories');

create table public.monthly_budgets (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  month_start date not null check(extract(day from month_start)=1),
  category_id uuid,
  limit_amount nonnegative_amount not null,
  shared boolean not null default false,
  unique nulls not distinct(group_id,owner_id,month_start,category_id,shared),
  foreign key (group_id,owner_id) references public.group_members(group_id,user_id),
  unique(group_id,id),
  unique(group_id,owner_id,id),
  foreign key (group_id,category_id) references public.transaction_categories(group_id,id)
);
call finance_private.protect('public.monthly_budgets');

create table public.recurring_transactions (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  account_id uuid not null,
  description text not null,
  amount positive_amount not null,
  kind text not null check(kind in ('income','expense')),
  frequency text not null,
  starts_on date not null,
  ends_on date check(ends_on>=starts_on),
  foreign key (group_id,owner_id) references public.group_members(group_id,user_id),
  unique(group_id,id),
  unique(group_id,owner_id,id),
  foreign key (group_id,owner_id,account_id) references public.financial_accounts(group_id,owner_id,id)
);
call finance_private.protect('public.recurring_transactions');

create table public.import_batches (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  account_id uuid not null,
  file_format text not null check(file_format in ('csv','ofx')),
  fingerprint text not null,
  unique(account_id,fingerprint),
  foreign key (group_id,owner_id) references public.group_members(group_id,user_id),
  unique(group_id,id),
  unique(group_id,owner_id,id),
  foreign key (group_id,owner_id,account_id) references public.financial_accounts(group_id,owner_id,id)
);
call finance_private.protect('public.import_batches');

create table public.imported_transactions (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  batch_id uuid not null,
  source_key text not null,
  raw_data jsonb not null,
  review_state text not null default 'pending' check(review_state in ('pending','duplicate','approved','ignored')),
  unique(batch_id,source_key),
  foreign key (group_id,owner_id) references public.group_members(group_id,user_id),
  unique(group_id,id),
  unique(group_id,owner_id,id),
  foreign key (group_id,owner_id,batch_id) references public.import_batches(group_id,owner_id,id)
);
call finance_private.protect('public.imported_transactions');

create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  account_id uuid not null,
  category_id uuid,
  recurrence_id uuid,
  imported_id uuid,
  reimburses_id uuid,
  description text not null,
  amount positive_amount not null,
  kind text not null check(kind in ('income','expense','refund')),
  competence date not null,
  due_on date,
  paid_on date,
  state entry_state not null default 'planned',
  shared boolean not null default false,
  origin text not null default 'manual' check(origin in ('manual','import','integration')),
  source_key text,
  unique(imported_id),
  unique(account_id,source_key),
  check((state='posted')=(paid_on is not null)),
  check((kind='refund')=(reimburses_id is not null)),
  check(origin='manual' or source_key is not null),
  foreign key (group_id,owner_id) references public.group_members(group_id,user_id),
  unique(group_id,id),
  unique(group_id,owner_id,id),
  foreign key (group_id,owner_id,account_id) references public.financial_accounts(group_id,owner_id,id),
  foreign key (group_id,category_id) references public.transaction_categories(group_id,id),
  foreign key (group_id,owner_id,recurrence_id) references public.recurring_transactions(group_id,owner_id,id),
  foreign key (group_id,owner_id,imported_id) references public.imported_transactions(group_id,owner_id,id),
  foreign key (group_id,reimburses_id) references public.transactions(group_id,id)
);
call finance_private.protect('public.transactions');

create table public.transaction_splits (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  transaction_id uuid not null,
  participant uuid not null,
  share positive_amount not null,
  foreign key(group_id,participant) references public.group_members,
  unique(transaction_id,participant),
  foreign key (group_id,owner_id) references public.group_members(group_id,user_id),
  unique(group_id,id),
  unique(group_id,owner_id,id),
  foreign key (group_id,owner_id,transaction_id) references public.transactions(group_id,owner_id,id)
);
call finance_private.protect('public.transaction_splits');

create table public.transaction_attachments (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  transaction_id uuid not null,
  storage_path text not null,
  foreign key (group_id,owner_id) references public.group_members(group_id,user_id),
  unique(group_id,id),
  unique(group_id,owner_id,id),
  foreign key (group_id,owner_id,transaction_id) references public.transactions(group_id,owner_id,id)
);
call finance_private.protect('public.transaction_attachments');

create table public.transfers (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  from_account uuid not null,
  to_account uuid not null,
  amount positive_amount not null,
  paid_on date not null,
  check(from_account<>to_account),
  foreign key (group_id,owner_id) references public.group_members(group_id,user_id),
  unique(group_id,id),
  unique(group_id,owner_id,id),
  foreign key (group_id,owner_id,from_account) references public.financial_accounts(group_id,owner_id,id),
  foreign key (group_id,owner_id,to_account) references public.financial_accounts(group_id,owner_id,id)
);
call finance_private.protect('public.transfers');

create table public.assets (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  kind text not null,
  name text not null,
  valuation nonnegative_amount not null,
  as_of date not null,
  foreign key (group_id,owner_id) references public.group_members(group_id,user_id),
  unique(group_id,id),
  unique(group_id,owner_id,id)
);
call finance_private.protect('public.assets');

create index transactions_period on public.transactions(group_id,competence);
create function finance_private.check_split() returns trigger language plpgsql set search_path='' as $$
declare tx uuid; total numeric; expected numeric; is_shared boolean;
begin
 if tg_table_name='transactions' then tx:=new.id;
 elsif tg_op='DELETE' then tx:=old.transaction_id;
 else
   if tg_op='UPDATE' and new.transaction_id<>old.transaction_id then raise exception 'Rateio não pode mudar de lançamento'; end if;
   tx:=new.transaction_id;
 end if;
 select amount,shared into expected,is_shared from public.transactions where id=tx for update;
 select sum(share) into total from public.transaction_splits where transaction_id=tx;
 if total is not null and (not is_shared or total<>expected) then raise exception 'Rateio inconsistente'; end if;
 return null;
end $$;
create constraint trigger validate_split after insert or update or delete on public.transaction_splits
 deferrable initially deferred for each row execute function finance_private.check_split();
create constraint trigger validate_amount after update on public.transactions
 deferrable initially deferred for each row execute function finance_private.check_split();
