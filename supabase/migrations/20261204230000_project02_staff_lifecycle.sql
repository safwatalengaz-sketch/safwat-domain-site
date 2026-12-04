create function public.safwat_staff_managed_directory()
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not exists (
   select 1 from safwat_measurement.admins a join auth.users u on u.id=a.user_id
   where a.user_id=auth.uid() and u.email_confirmed_at is not null
     and (u.banned_until is null or u.banned_until<=now())
 ) then raise sqlstate '42501'; end if;
 return coalesce((select jsonb_agg(to_jsonb(s) order by s.name,s.email) from (
   select p.user_id id,p.display_name name,u.email,p.active enabled,
          p.active and u.email_confirmed_at is not null
            and (u.banned_until is null or u.banned_until<=now()) active,
          u.email_confirmed_at is not null confirmed,p.version::text version,
          coalesce((select array_agg(g.code order by g.code)
                    from safwat_staff.grants g where g.user_id=p.user_id),array[]::text[]) permissions
   from safwat_staff.profiles p join auth.users u on u.id=p.user_id
   where not exists(select 1 from safwat_measurement.admins a where a.user_id=p.user_id)
     and not exists(select 1 from safwat_measurement.viewers v where v.user_id=p.user_id)
 ) s),'[]'::jsonb);
end $$;
revoke all on function public.safwat_staff_managed_directory() from public,anon,authenticated;
grant execute on function public.safwat_staff_managed_directory() to authenticated;

alter table safwat_staff.audit drop constraint audit_operation_check;
alter table safwat_staff.audit add constraint audit_operation_check
check (operation in ('assigned','updated','suspended','reactivated','recovery_requested'));

create function public.safwat_staff_request_recovery(target uuid)
returns text language plpgsql security definer set search_path='' as $$
declare destination text;
begin
 if auth.uid() is null or target is null or auth.uid()=target or not exists (
   select 1 from safwat_measurement.admins a join auth.users u on u.id=a.user_id
   where a.user_id=auth.uid() and u.email_confirmed_at is not null
     and (u.banned_until is null or u.banned_until<=now())
 ) then raise sqlstate '42501'; end if;
 select u.email into destination
 from safwat_staff.profiles p join auth.users u on u.id=p.user_id
 where p.user_id=target and u.email_confirmed_at is not null
   and not exists(select 1 from safwat_measurement.admins a where a.user_id=target)
   and not exists(select 1 from safwat_measurement.viewers v where v.user_id=target);
 if destination is null then raise sqlstate '42501'; end if;
 insert into safwat_staff.audit(actor,target,operation,previous_permissions,current_permissions)
 values(auth.uid(),target,'recovery_requested',array[]::text[],array[]::text[]);
 return destination;
end $$;
revoke all on function public.safwat_staff_request_recovery(uuid) from public,anon,authenticated;
grant execute on function public.safwat_staff_request_recovery(uuid) to authenticated;
