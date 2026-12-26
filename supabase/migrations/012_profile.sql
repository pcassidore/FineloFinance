-- Atualização atômica, sob as políticas RLS de users e user_preferences.
create function public.save_profile(display_label text, full_name text, pronouns text, avatar text)
returns void language plpgsql security invoker set search_path='' as $$
declare me uuid:=auth.uid();
begin
 if me is null or nullif(btrim(display_label),'') is null or length(display_label)>48
    or length(full_name)>100 or length(pronouns)>40 then
   raise exception 'Perfil inválido';
 end if;
 if avatar is not null and (octet_length(avatar)>160000
    or avatar !~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+={0,2}$') then
   raise exception 'Foto inválida';
 end if;
 update public.users set display_name=btrim(display_label) where id=me;
 if not found then raise exception 'Perfil ausente'; end if;
 insert into public.user_preferences as prefs(user_id,preferences)
 values(me,jsonb_build_object('fullName',btrim(full_name),'pronouns',btrim(pronouns),'avatar',avatar))
 on conflict(user_id) do update set preferences=prefs.preferences || excluded.preferences;
end $$;
revoke all on function public.save_profile(text,text,text,text) from public,anon;
grant execute on function public.save_profile(text,text,text,text) to authenticated;
notify pgrst,'reload schema';
