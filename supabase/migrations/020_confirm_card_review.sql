-- Serialize changes per holder. The original RPC validates ownership, dates and amounts.
create function public.confirm_card_review(g uuid,item uuid,action_name text,choice text,expected text,receipt uuid)
returns uuid language plpgsql security invoker set search_path='' as $$
declare
 me uuid:=auth.uid();
 bucket text:='cardReview:'||g::text;
 history_key text:='cardHistory:'||g::text;
 decision_key text:=action_name||':'||item::text;
 prefs jsonb; events jsonb; previous text;
begin
 if me is null or g is null or item is null or receipt is null or not finance_private.member_of(g) then
   raise exception 'Revisão inválida';
 end if;
 insert into public.user_preferences(user_id) values(me) on conflict(user_id) do nothing;
 select preferences into strict prefs from public.user_preferences where user_id=me for update;
 events:=coalesce(prefs->history_key,'[]'::jsonb);
 previous:=prefs->bucket->>decision_key;
 if exists(select 1 from jsonb_array_elements(events) e where e->>'receipt'=receipt::text) then
   if previous is not distinct from choice and exists(
     select 1 from jsonb_array_elements(events) e where e->>'receipt'=receipt::text
     and e->>'key'=decision_key and (e->>'value') is not distinct from choice
   ) then return receipt; end if;
   raise exception 'Revisão desatualizada';
 end if;
 if previous is distinct from expected then raise exception 'Revisão desatualizada'; end if;
 perform public.review_card_line(g,item,action_name,choice);
 update public.user_preferences
 set preferences=jsonb_set(preferences,array[history_key],events||jsonb_build_array(jsonb_build_object(
   'receipt',receipt,'key',decision_key,'at',clock_timestamp(),'previous',previous,'value',choice)))
 where user_id=me and (preferences->bucket->>decision_key) is not distinct from choice;
 if not found then raise exception 'Falha na confirmação'; end if;
 return receipt;
end $$;
revoke all on function public.confirm_card_review(uuid,uuid,text,text,text,uuid) from public,anon;
grant execute on function public.confirm_card_review(uuid,uuid,text,text,text,uuid) to authenticated;
notify pgrst,'reload schema';
