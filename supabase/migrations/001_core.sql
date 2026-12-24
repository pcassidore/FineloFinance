create schema finance_private;
revoke all on schema finance_private from public, anon, authenticated;
grant usage on schema finance_private to authenticated;

create domain public.money_amount as numeric(19,2) check (value <> 'NaN'::numeric);
create domain public.positive_amount as public.money_amount check (value > 0);
create domain public.nonnegative_amount as public.money_amount check (value >= 0);
create type public.entry_state as enum ('planned','posted','cancelled');

create table public.users (
 id uuid primary key references auth.users(id),
 display_name text not null check (btrim(display_name)<>'')
);
create table public.user_preferences (
 user_id uuid primary key references public.users,
 preferences jsonb not null default '{}'
);
create table public.financial_groups (
 id uuid primary key default gen_random_uuid(),
 name text not null check (btrim(name)<>''),
 created_by uuid not null references public.users,
 created_at timestamptz not null default now()
);
create table public.group_members (
 group_id uuid references public.financial_groups,
 user_id uuid references public.users,
 joined_at timestamptz not null default now(),
 revoked_at timestamptz,
 primary key(group_id,user_id)
);
create index members_active on public.group_members(user_id,group_id) where revoked_at is null;
create table public.group_invitations (
 group_id uuid references public.financial_groups,
 recipient uuid references public.users,
 expires_at timestamptz not null default now()+interval '7 days',
 primary key(group_id,recipient)
);

do $$
declare t text;
begin
 foreach t in array array['users','user_preferences','financial_groups','group_members','group_invitations'] loop
   execute format('alter table public.%I enable row level security',t);
   execute format('revoke all on public.%I from public, anon, authenticated',t);
   execute format('grant select on public.%I to authenticated',t);
 end loop;
end $$;

create function finance_private.member_of(g uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.group_members where group_id=g and user_id=auth.uid() and revoked_at is null)
$$;
revoke all on function finance_private.member_of(uuid) from public,anon;
grant execute on function finance_private.member_of(uuid) to authenticated;

create policy group_read on public.financial_groups for select to authenticated using(finance_private.member_of(id));
create policy member_read on public.group_members for select to authenticated using(finance_private.member_of(group_id));
create policy profile_read on public.users for select to authenticated using(
 id=auth.uid() or exists(select 1 from public.group_members m where m.user_id=users.id and m.revoked_at is null)
);
grant insert,update(display_name) on public.users to authenticated;
create policy profile_add on public.users for insert to authenticated with check(id=auth.uid());
create policy profile_edit on public.users for update to authenticated using(id=auth.uid()) with check(id=auth.uid());
grant insert, update(preferences) on public.user_preferences to authenticated;
create policy personal on public.user_preferences to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());

create function public.create_financial_group(group_name text) returns uuid
language plpgsql security definer set search_path='' as $$
declare g uuid;
begin
 insert into public.financial_groups(name,created_by) values(group_name,auth.uid()) returning id into g;
 insert into public.group_members(group_id,user_id) values(g,auth.uid());
 return g;
end $$;

grant insert(group_id,recipient),delete on public.group_invitations to authenticated;
create policy invitation_read on public.group_invitations for select to authenticated using(
 recipient=auth.uid() or exists(select 1 from public.financial_groups f where f.id=group_id and f.created_by=auth.uid()));
create policy invitation_add on public.group_invitations for insert to authenticated with check(
 recipient<>auth.uid() and exists(select 1 from public.financial_groups f where f.id=group_id and f.created_by=auth.uid()));
create policy invitation_cancel on public.group_invitations for delete to authenticated using(
 recipient=auth.uid() or exists(select 1 from public.financial_groups f where f.id=group_id and f.created_by=auth.uid()));

create function public.accept_group_invitation(g uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
 delete from public.group_invitations where group_id=g and recipient=auth.uid() and expires_at>now();
 if not found then raise exception 'Convite inválido ou expirado'; end if;
 insert into public.group_members(group_id,user_id) values(g,auth.uid())
 on conflict(group_id,user_id) do update set revoked_at=null, joined_at=now();
end $$;
create function public.revoke_group_member(g uuid, target uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from public.financial_groups where id=g and created_by=auth.uid() and target<>created_by)
 then raise exception 'Apenas o criador pode remover outro integrante'; end if;
 delete from public.group_invitations where group_id=g and recipient=target;
 update public.group_members set revoked_at=now() where group_id=g and user_id=target;
end $$;
revoke all on function public.create_financial_group(text), public.accept_group_invitation(uuid), public.revoke_group_member(uuid,uuid) from public,anon;
grant execute on function public.create_financial_group(text), public.accept_group_invitation(uuid), public.revoke_group_member(uuid,uuid) to authenticated;

-- Uma regra uniforme por tabela. O grupo e o autor não podem ser trocados.
create function finance_private.keep_identity() returns trigger language plpgsql set search_path='' as $$
begin
 if (new.id,new.group_id,new.owner_id,new.created_at) is distinct from (old.id,old.group_id,old.owner_id,old.created_at)
 then raise exception 'Identidade imutável'; end if;
 return new;
end $$;
create procedure finance_private.protect(t regclass) language plpgsql set search_path='' as $$
begin
 execute format('alter table %s enable row level security',t);
 execute format('revoke all on %s from public,anon,authenticated',t);
 execute format('grant select,insert,update,delete on %s to authenticated',t);
 execute format('create policy read_group on %s for select to authenticated using(finance_private.member_of(group_id))',t);
 execute format('create policy manage_own on %s for all to authenticated using(owner_id=auth.uid() and finance_private.member_of(group_id)) with check(owner_id=auth.uid() and finance_private.member_of(group_id))',t);
 execute format('create trigger keep_identity before update on %s for each row execute function finance_private.keep_identity()',t);
end $$;
revoke all on procedure finance_private.protect(regclass) from public,anon,authenticated;
