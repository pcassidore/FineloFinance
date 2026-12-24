create table public.audit_events (
 id bigint generated always as identity primary key,
 group_id uuid not null,
 actor uuid,
 changed_at timestamptz not null default clock_timestamp(),
 relation_name text not null,
 operation text not null,
 row_key text not null
);
alter table public.audit_events enable row level security;
revoke all on public.audit_events from public,anon,authenticated;
grant select on public.audit_events to authenticated;
create policy group_audit on public.audit_events for select to authenticated using(finance_private.member_of(group_id));
create index audit_period on public.audit_events(group_id,changed_at);

create function finance_private.log_change() returns trigger language plpgsql security definer set search_path='' as $$
declare r jsonb;
begin
 r:=case when tg_op='DELETE' then to_jsonb(old) else to_jsonb(new) end;
 insert into public.audit_events(group_id,actor,relation_name,operation,row_key)
 values(coalesce(r->>'group_id',r->>'id')::uuid,auth.uid(),tg_table_name,tg_op,coalesce(r->>'id',r->>'user_id',r->>'recipient'));
 return null;
end $$;
revoke all on function finance_private.log_change() from public,anon,authenticated;
do $$
declare t text;
begin
 foreach t in array array['financial_groups','group_members','group_invitations',
 'financial_institutions',
 'financial_accounts',
 'account_balances',
 'transaction_categories',
 'monthly_budgets',
 'recurring_transactions',
 'import_batches',
 'imported_transactions',
 'transactions',
 'transaction_splits',
 'transaction_attachments',
 'transfers',
 'assets',
 'credit_cards',
 'card_invoices',
 'card_purchases',
 'installments',
 'invoice_payments',
 'card_credit_usage',
 'card_refunds',
 'employment_profiles',
 'salary_history',
 'payroll_projections',
 'salary_payments',
 'thirteenth_salary',
 'vacation_periods',
 'vacation_payments',
 'extra_income',
 'payroll_deductions',
 'investment_products',
 'investment_accounts',
 'investment_rate_history',
 'market_indices',
 'investment_valuations',
 'investment_transactions',
 'investment_contributions',
 'investment_redemptions',
 'investment_tax_rules',
 'tax_rule_history',
 'investment_tax_events',
 'investment_collaterals',
 'fgts_accounts',
 'fgts_balance_history',
 'fgts_blocked_contracts',
 'fgts_contributions',
 'fgts_projections',
 'fgts_adjustments',
 'liabilities',
 'liability_installments',
 'liability_payments',
 'liability_interest_rates',
 'liability_participants',
 'liability_history',
 'projects',
 'project_members',
 'project_milestones',
 'project_accounts',
 'project_investments',
 'project_fgts',
 'project_transactions',
 'project_progress_history',
 'project_budgets'] loop
 execute format('create trigger record_change after insert or update or delete on public.%I for each row execute function finance_private.log_change()',t);
 end loop;
end $$;

-- Catálogos independentes por grupo. Sem taxas fiscais fictícias.
create function finance_private.seed_catalogs() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from public.financial_groups where id=new.group_id and created_by=new.user_id) then
 insert into public.transaction_categories(group_id,owner_id,name)
 select new.group_id,new.user_id,x from unnest(array['Moradia','Alimentação','Transporte','Saúde','Lazer','Salário','Extras']) x;
 insert into public.financial_institutions(group_id,owner_id,name)
 select new.group_id,new.user_id,x from unnest(array['Nubank','Santander','Itaú']) x;
 insert into public.investment_products(group_id,owner_id,name)
 select new.group_id,new.user_id,x from unnest(array['Caixinha','Caixinha Turbo','Limite Garantido','CDB','RDB','Tesouro Selic','Tesouro Prefixado','Tesouro IPCA+']) x;
 end if;
 return null;
end $$;
revoke all on function finance_private.seed_catalogs() from public,anon,authenticated;
create trigger seed_catalogs after insert on public.group_members for each row execute function finance_private.seed_catalogs();

create view public.monthly_activity with (security_invoker=true) as
select group_id,owner_id,shared,date_trunc('month',competence)::date as month_start,
 sum(income) as income,sum(expense) as net_expenses
from (
 select group_id,owner_id,shared,competence,case when kind='income' then amount else 0 end income,
 case kind when 'expense' then amount when 'refund' then -amount else 0 end expense
 from public.transactions where state='posted'
 union all
 select group_id,owner_id,shared,purchased_on,0,amount from public.card_purchases
 union all
 select r.group_id,r.owner_id,c.shared,r.refunded_on,0,-r.amount from public.card_refunds r join public.card_purchases c on c.id=r.purchase_id
) events group by 1,2,3,4;

revoke all on public.monthly_activity,public.project_progress,public.fgts_availability,public.collateral_availability from public,anon,authenticated;
grant select on public.monthly_activity,public.project_progress,public.fgts_availability,public.collateral_availability to authenticated;
