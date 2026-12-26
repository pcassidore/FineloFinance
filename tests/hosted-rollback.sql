-- Teste transacional exclusivo para desenvolvimento. Execute o arquivo inteiro.
begin;
do $test$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); g uuid; token uuid; bank uuid; movement uuid; dest uuid; batch_ids uuid[]; refund uuid;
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
 insert into public.financial_accounts(group_id,name,kind) values(g,'Destino','bank') returning id into dest;
 insert into public.transactions(group_id,account_id,description,kind,state,amount,competence,paid_on)
 select g,bank,'Teste '||i,'expense','posted',10,current_date,current_date from generate_series(1,71) i;
 select array_agg(id) into batch_ids from public.transactions where group_id=g and kind='expense';
 if cardinality(batch_ids)<>72 then raise exception 'size'; end if;
 insert into public.transactions(group_id,account_id,description,kind,state,amount,competence,paid_on,reimburses_id)
 values(g,dest,'Estorno','refund','posted',5,current_date+32,current_date+32,movement) returning id into refund;
 perform public.review_month(g,to_char(current_date,'YYYY-MM'),batch_ids,'{}',dest,null);
 if (select count(*) from public.transactions where id=any(batch_ids) and account_id=dest)<>72
 or not exists(select from public.transactions where id=refund and account_id=dest and reimburses_id=movement and paid_on=current_date+32) then raise exception 'linked move'; end if;
 perform public.delete_reviewed_month(g,to_char(current_date,'YYYY-MM'),batch_ids,'{}',array[refund]);
 if exists(select from public.transactions where id=any(batch_ids) or id=refund) then raise exception 'linked deletion'; end if;
 if exists(select from public.transactions where id=movement) then raise exception 'review'; end if;
 movement:=public.save_goal(g,null,'Teste',100,current_date,'[]');
 perform public.save_goal(g,movement,'Teste',1100,current_date,jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'name','Tarefa')));
 if not exists(select from public.projects where id=movement and jsonb_array_length(target_history)=1) then raise exception 'goal'; end if;
 insert into public.credit_cards(group_id,name,holder,base_limit,closing_day,due_day,automatic_closing) values(g,'Teste','Exemplo',0,5,12,true) returning id into movement;
 perform public.record_card_items(g,movement,'[{"name":"Compra","date":"2026-10-08","amount":300,"parts":[{"amount":150,"position":1,"due":"2026-11-12"},{"amount":150,"position":2,"due":"2026-12-12"}]}]');
 if not exists(select from public.card_invoices where card_id=movement and due_date='2026-11-12' and closing_date='2026-11-05') then raise exception 'invoice'; end if;
 if (select sum(amount) from public.installments where card_id=movement)<>3 then raise exception 'installments'; end if;
 perform public.record_card_items(g,movement,'[{"name":"Recebimento de pagamento","date":"2026-10-18","source":"pay","kind":"payment","credit":true,"amount":150,"parts":[{"amount":150,"position":1,"due":"2026-11-12"}]},{"name":"Recebimento de pagamento","date":"2026-10-18","source":"pay#2","kind":"payment","credit":true,"amount":150,"parts":[{"amount":150,"position":1,"due":"2026-11-12"}]}]');
 if (select count(*) from public.card_purchases where card_id=movement and line_kind='payment')<>2 then raise exception 'payments'; end if;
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
