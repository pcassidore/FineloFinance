-- Preserva os nomes das RPCs do cliente. As verificações de identidade e de
-- participação permanecem dentro das funções privilegiadas no esquema privado.
alter function public.create_financial_group(text) set schema finance_private;
alter function public.invite_partner(uuid,text) set schema finance_private;
alter function public.list_couple_invites() set schema finance_private;
alter function public.respond_couple_invite(uuid,boolean) set schema finance_private;
alter function public.revoke_group_member(uuid,uuid) set schema finance_private;
alter function public.accept_group_invitation(uuid) set schema finance_private;

create function public.create_financial_group(group_name text) returns uuid
language sql security invoker set search_path='' as $$
 select finance_private.create_financial_group(group_name)
$$;
create function public.invite_partner(g uuid,address text) returns void
language sql security invoker set search_path='' as $$
 select finance_private.invite_partner(g,address)
$$;
create function public.list_couple_invites()
returns table(invite_id uuid,group_id uuid,group_name text,creator text,email text,expires_at timestamptz,sent boolean)
language sql stable security invoker set search_path='' as $$
 select * from finance_private.list_couple_invites()
$$;
create function public.respond_couple_invite(invitation uuid,accept boolean) returns uuid
language sql security invoker set search_path='' as $$
 select finance_private.respond_couple_invite(invitation,accept)
$$;
create function public.revoke_group_member(g uuid,target uuid) returns void
language sql security invoker set search_path='' as $$
 select finance_private.revoke_group_member(g,target)
$$;
revoke all on function public.create_financial_group(text),public.invite_partner(uuid,text),
 public.list_couple_invites(),public.respond_couple_invite(uuid,boolean),public.revoke_group_member(uuid,uuid)
 from public,anon;
grant execute on function public.create_financial_group(text),public.invite_partner(uuid,text),
 public.list_couple_invites(),public.respond_couple_invite(uuid,boolean),public.revoke_group_member(uuid,uuid)
 to authenticated;

create policy no_direct_access on finance_private.couple_invitations as restrictive
 for all to public using(false) with check(false);
revoke all on public.group_invitations from authenticated;
drop policy invitation_read on public.group_invitations;
drop policy invitation_cancel on public.group_invitations;
drop policy invitation_add on public.group_invitations;
create policy retired on public.group_invitations as restrictive for all to public using(false) with check(false);

alter policy profile_read on public.users using(
 id=(select auth.uid()) or exists(select 1 from public.group_members m where m.user_id=users.id and m.revoked_at is null));
alter policy profile_add on public.users with check(id=(select auth.uid()));
alter policy profile_edit on public.users using(id=(select auth.uid())) with check(id=(select auth.uid()));
alter policy personal on public.user_preferences using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));

-- A leitura do grupo já inclui o autor. Evita avaliar duas políticas de leitura.
do $$
declare t regclass; own text:='owner_id=(select auth.uid()) and finance_private.member_of(group_id)';
begin
 for t in select p.polrelid::regclass from pg_policy p join pg_class c on c.oid=p.polrelid
   where c.relnamespace='public'::regnamespace and p.polname='manage_own'
     and exists(select 1 from pg_policy q where q.polrelid=p.polrelid and q.polname='read_group')
 loop
  execute format('drop policy manage_own on %s',t);
  execute format('create policy add_own on %s for insert to authenticated with check(%s)',t,own);
  execute format('create policy edit_own on %s for update to authenticated using(%s) with check(%s)',t,own,own);
  execute format('create policy remove_own on %s for delete to authenticated using(%s)',t,own);
 end loop;
end $$;
notify pgrst,'reload schema';
