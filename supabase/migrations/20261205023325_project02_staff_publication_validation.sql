create or replace function safwat_staff.change_property_state(
 target_slug text, action_name text, expected_updated_at timestamptz
) returns void language plpgsql security definer set search_path='' as $$
declare
 allowed text[] := public.safwat_staff_effective_permissions();
 required_permission text;
 listing public.safwat_property_listings%rowtype;
 media record;
begin
 required_permission := case action_name
   when 'publish' then 'properties.publish'
   when 'unpublish' then 'properties.unpublish'
   when 'delete' then 'properties.delete'
 end;
 if auth.uid() is null or required_permission is null
   or (allowed @> array['properties.read',required_permission]) is distinct from true then
   raise sqlstate '42501';
 end if;

 select * into listing from public.safwat_property_listings
   where slug=target_slug and updated_at=expected_updated_at for update;
 if not found then raise sqlstate '40001'; end if;

 if action_name='publish' then
   if listing.published or listing.transaction_type is null
     or nullif(btrim(listing.description),'') is null
     or nullif(btrim(listing.license),'') is null or listing.cover='' then
     raise sqlstate '23514';
   end if;
   for media in
     select path,'image' as kind from unnest(array[listing.cover]||listing.photos||listing.posters) path
     union all select path,'video' from unnest(listing.videos) path
   loop
     if media.path is null or split_part(media.path,'/',1)<>target_slug then
       raise sqlstate '23514';
     end if;
     perform 1 from storage.objects object
      where object.bucket_id='safwat-property-media' and object.name=media.path
        and (case media.kind when 'image' then object.metadata->>'mimetype' in ('image/jpeg','image/png','image/webp')
                             when 'video' then object.metadata->>'mimetype' in ('video/mp4','video/webm') end)
      for key share;
     if not found then raise sqlstate '23514'; end if;
   end loop;
   update public.safwat_property_listings
      set published=true,details=details-'publication_status',updated_at=clock_timestamp()
    where slug=target_slug;
 elsif action_name='unpublish' then
   if not listing.published then raise sqlstate '40001'; end if;
   update public.safwat_property_listings
      set published=false,details=jsonb_set(details,'{publication_status}','"paused"'),updated_at=clock_timestamp()
    where slug=target_slug;
 else
   if listing.published then raise sqlstate '23514'; end if;
   delete from public.safwat_property_listings where slug=target_slug;
 end if;
end
$$;
