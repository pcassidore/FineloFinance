create table public.limit_history (
 id bigint generated always as identity primary key,
 group_id uuid not null,
 card_id uuid not null,
 owner_id uuid not null default auth.uid(),
 created_at timestamptz not null default now(),
 kind text not null check(kind in ('main','nupay','pix','combined','split','auto')),
 item_id uuid,
 reported bigint not null check(reported between 0 and 99999999999999),
 calculated bigint not null check(calculated between 0 and 99999999999999),
 check ((item_id is not null) = (kind in ('split','auto'))),
 foreign key(group_id,owner_id,card_id) references public.credit_cards(group_id,owner_id,id) on delete cascade
);
create index limit_history_owner on public.limit_history(group_id,owner_id,card_id,id);
alter table public.limit_history enable row level security;
revoke all on public.limit_history from public,anon,authenticated;
grant select, insert(group_id,card_id,kind,item_id,reported,calculated) on public.limit_history to authenticated;
create policy own_history on public.limit_history for select to authenticated
 using(owner_id=(select auth.uid()) and finance_private.member_of(group_id));
create policy append_history on public.limit_history for insert to authenticated
 with check(owner_id=(select auth.uid()) and finance_private.member_of(group_id)
 and (item_id is null or exists(
 select 1 from public.installments s join public.card_purchases p on p.id=s.purchase_id
 where s.id=limit_history.item_id and s.card_id=limit_history.card_id and not p.is_credit
 and limit_history.reported<=s.amount*100)));
notify pgrst,'reload schema';
