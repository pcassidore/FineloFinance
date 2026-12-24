create table public.employment_profiles (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  employer text not null,
  contract_type text not null,
  starts_on date not null,
  ends_on date check(ends_on>=starts_on),
  foreign key (group_id,owner_id) references public.group_members(group_id,user_id),
  unique(group_id,id),
  unique(group_id,owner_id,id)
);
call finance_private.protect('public.employment_profiles');

create table public.salary_history (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  employment_id uuid not null,
  effective_on date not null,
  gross positive_amount not null,
  net nonnegative_amount,
  unique(employment_id,effective_on),
  foreign key (group_id,owner_id) references public.group_members(group_id,user_id),
  unique(group_id,id),
  unique(group_id,owner_id,id),
  foreign key (group_id,owner_id,employment_id) references public.employment_profiles(group_id,owner_id,id)
);
call finance_private.protect('public.salary_history');

create table public.payroll_projections (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  employment_id uuid not null,
  competence date not null,
  payable_on date not null,
  gross nonnegative_amount not null,
  net money_amount not null,
  advance nonnegative_amount not null default 0,
  details jsonb not null default '{}',
  foreign key (group_id,owner_id) references public.group_members(group_id,user_id),
  unique(group_id,id),
  unique(group_id,owner_id,id),
  foreign key (group_id,owner_id,employment_id) references public.employment_profiles(group_id,owner_id,id)
);
call finance_private.protect('public.payroll_projections');

create table public.salary_payments (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  employment_id uuid not null,
  projection_id uuid,
  transaction_id uuid not null,
  competence date not null,
  unique(transaction_id),
  foreign key (group_id,owner_id) references public.group_members(group_id,user_id),
  unique(group_id,id),
  unique(group_id,owner_id,id),
  foreign key (group_id,owner_id,employment_id) references public.employment_profiles(group_id,owner_id,id),
  foreign key (group_id,owner_id,projection_id) references public.payroll_projections(group_id,owner_id,id),
  foreign key (group_id,owner_id,transaction_id) references public.transactions(group_id,owner_id,id)
);
call finance_private.protect('public.salary_payments');

create table public.thirteenth_salary (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  employment_id uuid not null,
  year int not null,
  part smallint not null check(part in (1,2)),
  expected_on date not null,
  estimate nonnegative_amount not null,
  transaction_id uuid,
  unique(employment_id,year,part),
  foreign key (group_id,owner_id) references public.group_members(group_id,user_id),
  unique(group_id,id),
  unique(group_id,owner_id,id),
  foreign key (group_id,owner_id,employment_id) references public.employment_profiles(group_id,owner_id,id),
  foreign key (group_id,owner_id,transaction_id) references public.transactions(group_id,owner_id,id)
);
call finance_private.protect('public.thirteenth_salary');

create table public.vacation_periods (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  employment_id uuid not null,
  starts_on date not null,
  days int not null check(days>0),
  returns_on date generated always as (starts_on+days) stored,
  sold_days int not null default 0 check(sold_days>=0),
  advance_13 boolean not null default false,
  variable_average nonnegative_amount not null default 0,
  foreign key (group_id,owner_id) references public.group_members(group_id,user_id),
  unique(group_id,id),
  unique(group_id,owner_id,id),
  foreign key (group_id,owner_id,employment_id) references public.employment_profiles(group_id,owner_id,id)
);
call finance_private.protect('public.vacation_periods');

create table public.vacation_payments (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  vacation_id uuid not null,
  expected_on date not null,
  gross nonnegative_amount not null,
  bonus nonnegative_amount not null,
  deductions nonnegative_amount not null,
  net nonnegative_amount not null,
  transaction_id uuid,
  foreign key (group_id,owner_id) references public.group_members(group_id,user_id),
  unique(group_id,id),
  unique(group_id,owner_id,id),
  foreign key (group_id,owner_id,vacation_id) references public.vacation_periods(group_id,owner_id,id),
  foreign key (group_id,owner_id,transaction_id) references public.transactions(group_id,owner_id,id)
);
call finance_private.protect('public.vacation_payments');

create table public.extra_income (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  transaction_id uuid not null,
  source text not null,
  kind text not null,
  notes text,
  unique(transaction_id),
  foreign key (group_id,owner_id) references public.group_members(group_id,user_id),
  unique(group_id,id),
  unique(group_id,owner_id,id),
  foreign key (group_id,owner_id,transaction_id) references public.transactions(group_id,owner_id,id)
);
call finance_private.protect('public.extra_income');

create table public.payroll_deductions (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  projection_id uuid not null,
  name text not null,
  amount nonnegative_amount not null,
  foreign key (group_id,owner_id) references public.group_members(group_id,user_id),
  unique(group_id,id),
  unique(group_id,owner_id,id),
  foreign key (group_id,owner_id,projection_id) references public.payroll_projections(group_id,owner_id,id)
);
call finance_private.protect('public.payroll_deductions');
