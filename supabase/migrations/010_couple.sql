-- Um convite por grupo. O e-mail só é visível ao criador e ao destinatário
-- confirmado. Nenhum endereço de terceiros é consultado durante a criação.
create table finance_private.couple_invitations (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null unique references public.financial_groups,
  email text not null,
  expires_at timestamptz not null default now() + interval '7 days'
);
alter table finance_private.couple_invitations enable row level security;
revoke all on finance_private.couple_invitations from public, anon, authenticated;
create index invitations_by_email on finance_private.couple_invitations(email);
create trigger record_change after insert or delete on finance_private.couple_invitations
 for each row execute function finance_private.log_change();

create function finance_private.verified_email() returns text
language sql stable security definer set search_path='' as $$
 select lower(btrim(email)) from auth.users where id=auth.uid() and email_confirmed_at is not null
$$;
revoke all on function finance_private.verified_email() from public,anon,authenticated;

-- Protege também o fluxo original por UUID. A criação do grupo insere o proprietário.
create function finance_private.couple_capacity() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.revoked_at is null then
   perform 1 from public.financial_groups where id=new.group_id for update;
   if (select count(*) from public.group_members where group_id=new.group_id
       and revoked_at is null and user_id<>new.user_id)>=2 then
     raise exception 'Grupo completo';
   end if;
 end if;
 return new;
end $$;
revoke all on function finance_private.couple_capacity() from public,anon,authenticated;
create trigger couple_capacity before insert or update on public.group_members
 for each row execute function finance_private.couple_capacity();

-- Apenas a nova interface de convites fica disponível ao cliente.
revoke insert(group_id,recipient) on public.group_invitations from authenticated;
revoke insert on public.group_invitations from authenticated;
revoke execute on function public.accept_group_invitation(uuid) from authenticated;

create function public.invite_partner(g uuid, address text) returns void
language plpgsql security definer set search_path='' as $$
declare normalized text:=lower(btrim(address)); own_email text:=finance_private.verified_email();
begin
 perform 1 from public.financial_groups where id=g and created_by=auth.uid() for update;
 if not found or own_email is null then raise exception 'Acesso negado'; end if;
 if normalized is null or length(normalized)>254 or normalized=own_email
    or normalized !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then
   raise exception 'E-mail inválido';
 end if;
 if exists(select 1 from public.group_members where group_id=g and user_id<>auth.uid() and revoked_at is null)
 then raise exception 'Grupo completo'; end if;
 delete from finance_private.couple_invitations where group_id=g and expires_at<=now();
 insert into finance_private.couple_invitations(group_id,email) values(g,normalized);
end $$;

create function public.list_couple_invites()
returns table(invite_id uuid, group_id uuid, group_name text, creator text, email text, expires_at timestamptz, sent boolean)
language sql stable security definer set search_path='' as $$
 select i.id,i.group_id,f.name,u.display_name,i.email,i.expires_at,f.created_by=auth.uid()
 from finance_private.couple_invitations i join public.financial_groups f on f.id=i.group_id
 join public.users u on u.id=f.created_by
 where (f.created_by=auth.uid() or i.email=finance_private.verified_email()) and i.expires_at>now()
 order by i.expires_at
$$;

create function public.respond_couple_invite(invitation uuid, accept boolean) returns uuid
language plpgsql security definer set search_path='' as $$
declare g uuid; creator uuid; recipient text;
begin
 select i.group_id,f.created_by,i.email into g,creator,recipient
 from finance_private.couple_invitations i join public.financial_groups f on f.id=i.group_id
 where i.id=invitation and (f.created_by=auth.uid() or i.email=finance_private.verified_email())
 for update of f;
 if not found or (accept and creator=auth.uid()) or accept is null then raise exception 'Convite inválido'; end if;
 delete from finance_private.couple_invitations where id=invitation and expires_at>now();
 if not found then raise exception 'Convite inválido ou expirado'; end if;
 if accept then
   insert into public.group_members(group_id,user_id) values(g,auth.uid())
   on conflict(group_id,user_id) do update set joined_at=now(),revoked_at=null;
 end if;
 return g;
end $$;
revoke all on function public.invite_partner(uuid,text), public.list_couple_invites(),
 public.respond_couple_invite(uuid,boolean) from public,anon;
grant execute on function public.invite_partner(uuid,text), public.list_couple_invites(),
 public.respond_couple_invite(uuid,boolean) to authenticated;
