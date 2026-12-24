create table public.credit_cards (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  name text not null,
  holder text not null,
  third_party boolean not null default false,
  base_limit nonnegative_amount not null,
  closing_day smallint not null check(closing_day between 1 and 31),
  due_day smallint not null check(due_day between 1 and 31),
  foreign key (group_id,owner_id) references public.group_members(group_id,user_id),
  unique(group_id,id),
  unique(group_id,owner_id,id)
);
call finance_private.protect('public.credit_cards');

create table public.card_invoices (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  card_id uuid not null,
  closing_date date not null,
  due_date date not null check(due_date>=closing_date),
  status text not null default 'open' check(status in ('open','closed','paid')),
  unique(card_id,closing_date),
  unique(group_id,owner_id,card_id,id),
  foreign key (group_id,owner_id) references public.group_members(group_id,user_id),
  unique(group_id,id),
  unique(group_id,owner_id,id),
  foreign key (group_id,owner_id,card_id) references public.credit_cards(group_id,owner_id,id)
);
call finance_private.protect('public.card_invoices');

create table public.card_purchases (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  card_id uuid not null,
  category_id uuid,
  description text not null,
  purchased_on date not null,
  amount positive_amount not null,
  installment_count int not null default 1 check(installment_count>0),
  shared boolean not null default false,
  payer text,
  receivable nonnegative_amount not null default 0 check(receivable<=amount),
  unique(group_id,owner_id,card_id,id),
  foreign key (group_id,owner_id) references public.group_members(group_id,user_id),
  unique(group_id,id),
  unique(group_id,owner_id,id),
  foreign key (group_id,owner_id,card_id) references public.credit_cards(group_id,owner_id,id),
  foreign key (group_id,category_id) references public.transaction_categories(group_id,id)
);
call finance_private.protect('public.card_purchases');

create table public.installments (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  card_id uuid not null,
  purchase_id uuid not null,
  invoice_id uuid not null,
  position int not null check(position>0),
  amount positive_amount not null,
  unique(purchase_id,position),
  foreign key(group_id,owner_id,card_id,purchase_id) references public.card_purchases(group_id,owner_id,card_id,id),
  foreign key(group_id,owner_id,card_id,invoice_id) references public.card_invoices(group_id,owner_id,card_id,id),
  foreign key (group_id,owner_id) references public.group_members(group_id,user_id),
  unique(group_id,id),
  unique(group_id,owner_id,id),
  foreign key (group_id,owner_id,card_id) references public.credit_cards(group_id,owner_id,id)
);
call finance_private.protect('public.installments');

create table public.invoice_payments (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  invoice_id uuid not null,
  account_id uuid not null,
  paid_on date not null,
  amount positive_amount not null,
  foreign key (group_id,owner_id) references public.group_members(group_id,user_id),
  unique(group_id,id),
  unique(group_id,owner_id,id),
  foreign key (group_id,owner_id,invoice_id) references public.card_invoices(group_id,owner_id,id),
  foreign key (group_id,owner_id,account_id) references public.financial_accounts(group_id,owner_id,id)
);
call finance_private.protect('public.invoice_payments');

create table public.card_credit_usage (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  card_id uuid not null,
  as_of timestamptz not null,
  used_amount nonnegative_amount not null,
  unique(card_id,as_of),
  foreign key (group_id,owner_id) references public.group_members(group_id,user_id),
  unique(group_id,id),
  unique(group_id,owner_id,id),
  foreign key (group_id,owner_id,card_id) references public.credit_cards(group_id,owner_id,id)
);
call finance_private.protect('public.card_credit_usage');

create table public.card_refunds (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  purchase_id uuid not null,
  amount positive_amount not null,
  refunded_on date not null,
  foreign key (group_id,owner_id) references public.group_members(group_id,user_id),
  unique(group_id,id),
  unique(group_id,owner_id,id),
  foreign key (group_id,owner_id,purchase_id) references public.card_purchases(group_id,owner_id,id)
);
call finance_private.protect('public.card_refunds');

-- Gravar compra e parcelas na mesma transação. Permitir ajuste de centavos
-- na última parcela, mantendo quantidade, sequência e soma exatas.
create function finance_private.check_purchase() returns trigger
language plpgsql set search_path='' as $$
declare
  purchase uuid;
  expected numeric;
  parts integer;
  paid numeric;
  n integer;
  last_part integer;
begin
  if tg_table_name='card_purchases' then
    purchase:=new.id;
  elsif tg_op='DELETE' then
    purchase:=old.purchase_id;
  else
    if tg_op='UPDATE' and new.purchase_id<>old.purchase_id then
      raise exception 'Vínculo com a compra é imutável';
    end if;
    purchase:=new.purchase_id;
  end if;
  select amount,installment_count into expected,parts
  from public.card_purchases where id=purchase for update;
  if not found then return null; end if;
  select sum(amount),count(*),max(position) into paid,n,last_part
  from public.installments where purchase_id=purchase;
  if n<>parts or last_part<>parts or paid<>expected then
    raise exception 'Parcelas incompatíveis com a compra';
  end if;
  if (select sum(amount) from public.card_refunds where purchase_id=purchase)>expected then
    raise exception 'Estorno excede a compra';
  end if;
  return null;
end $$;
create constraint trigger purchase_total after insert or update on public.card_purchases
 deferrable initially deferred for each row execute function finance_private.check_purchase();
create constraint trigger installment_total after insert or update or delete on public.installments
 deferrable initially deferred for each row execute function finance_private.check_purchase();
create constraint trigger refund_total after insert or update on public.card_refunds
 deferrable initially deferred for each row execute function finance_private.check_purchase();
