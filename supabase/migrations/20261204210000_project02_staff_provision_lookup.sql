create function public.safwat_staff_provisioning_target(actor uuid,target_email text,requested text[])
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  target record;
begin
  if not exists (
    select 1 from safwat_measurement.admins a join auth.users u on u.id=a.user_id
    where a.user_id=actor and u.email_confirmed_at is not null
      and (u.banned_until is null or u.banned_until<=now())
  ) then raise sqlstate '42501'; end if;
  if target_email is null or length(target_email)>254 or requested is null
     or cardinality(requested) not between 1 and 17
     or exists(select 1 from unnest(requested) r(code)
               where r.code is null or not exists(select 1 from safwat_staff.permissions p where p.code=r.code))
  then raise sqlstate '22023'; end if;
  select u.id,u.email_confirmed_at is not null as confirmed,
         coalesce(u.raw_app_meta_data->'safwat_staff_provisioning'='true'::jsonb,false) as managed,
         p.user_id is not null as existing_profile
  into strict target
  from auth.users u left join safwat_staff.profiles p on p.user_id=u.id
  where lower(u.email)=target_email;
  if target.id=actor
     or exists(select 1 from safwat_measurement.admins where user_id=target.id)
     or exists(select 1 from safwat_measurement.viewers where user_id=target.id)
  then raise sqlstate '42501'; end if;
  return to_jsonb(target);
exception when no_data_found then return null;
end
$$;
revoke all on function public.safwat_staff_provisioning_target(uuid,text,text[]) from public,anon,authenticated;
grant execute on function public.safwat_staff_provisioning_target(uuid,text,text[]) to service_role;
