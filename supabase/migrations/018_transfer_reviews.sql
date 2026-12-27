-- Store one decision at a time without overwriting profile fields or concurrent reviews.
create function public.review_own_transfer(g uuid, decision_key text, accepted boolean)
returns void language plpgsql security invoker set search_path='' as $$
declare me uuid:=auth.uid(); bucket text:='transfers:'||g::text;
begin
 if me is null or g is null or not finance_private.member_of(g)
    or decision_key is null or length(decision_key) not between 3 and 500 then
   raise exception 'Revisão inválida';
 end if;
 insert into public.user_preferences(user_id) values(me) on conflict(user_id) do nothing;
 update public.user_preferences set preferences=jsonb_set(preferences,array[bucket],
   (coalesce(preferences->bucket,'{}'::jsonb) - decision_key) ||
   case when accepted is null then '{}'::jsonb else jsonb_build_object(decision_key,accepted) end)
 where user_id=me;
 if not found then raise exception 'Perfil ausente'; end if;
end $$;
revoke all on function public.review_own_transfer(uuid,text,boolean) from public,anon;
grant execute on function public.review_own_transfer(uuid,text,boolean) to authenticated;
notify pgrst,'reload schema';
