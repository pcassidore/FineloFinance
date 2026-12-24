create table public.liabilities (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  name text not null,
  kind text not null,
  creditor text not null,
  principal positive_amount not null,
  starts_on date not null,
  installment_count integer check(installment_count>0),
  foreign key (group_id,owner_id) references public.group_members(group_id,user_id),
  unique(group_id,id),
  unique(group_id,owner_id,id)
);
call finance_private.protect('public.liabilities');

create table public.liability_installments (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  liability_id uuid not null,
  position integer not null check(position>0),
  due_on date not null,
  amount positive_amount not null,
  charges nonnegative_amount not null default 0,
  unique(liability_id,position),
  foreign key (group_id,owner_id) references public.group_members(group_id,user_id),
  unique(group_id,id),
  unique(group_id,owner_id,id),
  foreign key (group_id,owner_id,liability_id) references public.liabilities(group_id,owner_id,id)
);
call finance_private.protect('public.liability_installments');

create table public.liability_payments (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  installment_id uuid not null,
  transaction_id uuid not null,
  unique(transaction_id),
  foreign key (group_id,owner_id) references public.group_members(group_id,user_id),
  unique(group_id,id),
  unique(group_id,owner_id,id),
  foreign key (group_id,owner_id,installment_id) references public.liability_installments(group_id,owner_id,id),
  foreign key (group_id,owner_id,transaction_id) references public.transactions(group_id,owner_id,id)
);
call finance_private.protect('public.liability_payments');

create table public.liability_interest_rates (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  liability_id uuid not null,
  effective_on date not null,
  rate numeric(16,8) not null,
  period text not null,
  unique(liability_id,effective_on),
  foreign key (group_id,owner_id) references public.group_members(group_id,user_id),
  unique(group_id,id),
  unique(group_id,owner_id,id),
  foreign key (group_id,owner_id,liability_id) references public.liabilities(group_id,owner_id,id)
);
call finance_private.protect('public.liability_interest_rates');

create table public.liability_participants (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  liability_id uuid not null,
  participant uuid not null,
  foreign key(group_id,participant) references public.group_members,
  unique(liability_id,participant),
  foreign key (group_id,owner_id) references public.group_members(group_id,user_id),
  unique(group_id,id),
  unique(group_id,owner_id,id),
  foreign key (group_id,owner_id,liability_id) references public.liabilities(group_id,owner_id,id)
);
call finance_private.protect('public.liability_participants');

create table public.liability_history (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  liability_id uuid not null,
  as_of date not null,
  outstanding nonnegative_amount not null,
  unique(liability_id,as_of),
  foreign key (group_id,owner_id) references public.group_members(group_id,user_id),
  unique(group_id,id),
  unique(group_id,owner_id,id),
  foreign key (group_id,owner_id,liability_id) references public.liabilities(group_id,owner_id,id)
);
call finance_private.protect('public.liability_history');
