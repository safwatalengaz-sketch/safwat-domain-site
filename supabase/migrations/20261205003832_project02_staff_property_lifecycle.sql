create function safwat_staff.change_property_state(
 target_slug text, action_name text, expected_updated_at timestamptz
) returns void language plpgsql security definer set search_path='' as $$
declare
 allowed text[] := public.safwat_staff_effective_permissions();
 required_permission text;
 listing public.safwat_property_listings%rowtype;
begin
 required_permission := case action_name
   when 'publish' then 'properties.publish'
   when 'unpublish' then 'properties.unpublish'
   when 'delete' then 'properties.delete'
 end;
 if auth.uid() is null or required_permission is null
   or not ('properties.read'=any(allowed))
   or not (required_permission=any(allowed)) then
   raise sqlstate '42501';
 end if;

 select * into listing from public.safwat_property_listings
   where slug=target_slug and updated_at=expected_updated_at for update;
 if not found then raise sqlstate '40001'; end if;

 if action_name='publish' then
   if listing.published or btrim(listing.description)='' or listing.license=''
     or listing.cover='' or not exists (
       select 1 from storage.objects where bucket_id='safwat-property-media' and name=listing.cover
     ) then
     raise sqlstate '23514';
   end if;
   update public.safwat_property_listings set published=true,updated_at=clock_timestamp()
     where slug=target_slug;
 elsif action_name='unpublish' then
   if not listing.published then raise sqlstate '40001'; end if;
   update public.safwat_property_listings set published=false,updated_at=clock_timestamp()
     where slug=target_slug;
 else
   if listing.published then raise sqlstate '23514'; end if;
   delete from public.safwat_property_listings where slug=target_slug;
 end if;
end
$$;

revoke all on function safwat_staff.change_property_state(text,text,timestamptz) from public,anon,authenticated;
grant usage on schema safwat_staff to authenticated;
grant execute on function safwat_staff.change_property_state(text,text,timestamptz) to authenticated;

create function public.safwat_staff_change_property_state(
 target_slug text, action_name text, expected_updated_at timestamptz
) returns void language sql security invoker set search_path='' as $$
 select safwat_staff.change_property_state(target_slug,action_name,expected_updated_at)
$$;

revoke all on function public.safwat_staff_change_property_state(text,text,timestamptz) from public,anon,authenticated;
grant execute on function public.safwat_staff_change_property_state(text,text,timestamptz) to authenticated;
