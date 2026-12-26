-- Teste transacional exclusivo para desenvolvimento. Execute o arquivo inteiro.
begin;
do $test$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); g uuid; token uuid; bank uuid; movement uuid;
begin
 insert into auth.users(id,email,email_confirmed_at) select u,u::text||'@example.invalid',now() from unnest(array[a,b,c]) u;
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',a::text,true);
 insert into public.users values(a,'Test A');
 perform public.save_profile('Pat','Patrick Teste','Ele/dele','data:image/jpeg;base64,/9j/');
 if (select preferences->>'pronouns' from public.user_preferences where user_id=a) is distinct from 'Ele/dele' then raise exception 'save';end if;
 g:=public.create_financial_group('Teste descartável');
 insert into public.financial_accounts(group_id,name,kind) values(g,'Conta de teste','bank') returning id into bank;
 movement:=public.save_movement(g,null,jsonb_build_object('account_id',bank,'description','Teste','amount',12.5,'kind','expense','competence',current_date,'paid_on',current_date,'state','posted','shared',false),null,null,null,null,false);
 if not exists(select from public.transactions where id=movement and amount=12.5) then raise exception 'movement'; end if;
 perform public.import_statement(g,bank,'csv','test',jsonb_build_array(jsonb_build_object('date',current_date,'name','Crédito','amount',2500,'source','test')));
 if (select sum(amount) from public.transactions where account_id=bank)<>37.5 then raise exception 'import'; end if;
 perform public.invite_partner(g,b::text||'@example.invalid');
 perform set_config('request.jwt.claim.sub',b::text,true);
 insert into public.users values(b,'Test B');
 select invite_id into strict token from public.list_couple_invites();
 if exists(select 1 from public.financial_accounts where group_id=g) then raise exception 'guest access'; end if;
 perform public.respond_couple_invite(token,true);
 if exists(select 1 from public.user_preferences where user_id=a) then raise exception 'profile leak';end if;
 if (select display_name from public.users where id=a) is distinct from 'Pat' then raise exception 'display name';end if;
 if not exists(select 1 from public.financial_accounts where group_id=g) then raise exception 'no member access'; end if;
 update public.financial_accounts set name='Outro' where group_id=g;
 if found then raise exception 'member modified foreign account'; end if;
 perform set_config('request.jwt.claim.sub',c::text,true);
 if exists(select 1 from public.financial_accounts where group_id=g) then raise exception 'third party'; end if;
 perform set_config('request.jwt.claim.sub',a::text,true);
 perform public.revoke_group_member(g,b);
 perform set_config('request.jwt.claim.sub',b::text,true);
 if exists(select 1 from public.financial_accounts where group_id=g) then raise exception 'revoked'; end if;
 reset role;
end $test$;
select 'ok' as smoke_test;
rollback;
