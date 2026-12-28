-- Merge only the selected shops into the current user's card preferences.
create function public.save_nupay_preferences(g uuid, card uuid, choices jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  me uuid := auth.uid();
  bucket text := 'nuPayMerchants:' || card::text;
  saved jsonb;
begin
  if me is null or g is null or card is null or not finance_private.member_of(g)
     or not exists(select 1 from public.credit_cards c
                   where c.id=card and c.group_id=g and c.owner_id=me)
     or choices is null or jsonb_typeof(choices)<>'object' or choices='{}'::jsonb then
    raise exception 'Preferência inválida';
  end if;
  if exists(select 1 from jsonb_each(choices)
            where key not in ('ifood','uber') or value not in ('"additional"'::jsonb,'"principal"'::jsonb)) then
    raise exception 'Preferência inválida';
  end if;
  insert into public.user_preferences(user_id) values(me) on conflict(user_id) do nothing;
  update public.user_preferences
     set preferences=jsonb_set(preferences,array[bucket],
       coalesce(preferences->bucket,'{}'::jsonb) || choices)
   where user_id=me returning preferences->bucket into strict saved;
  return saved;
end $$;
revoke all on function public.save_nupay_preferences(uuid,uuid,jsonb) from public,anon;
grant execute on function public.save_nupay_preferences(uuid,uuid,jsonb) to authenticated;
notify pgrst,'reload schema';
