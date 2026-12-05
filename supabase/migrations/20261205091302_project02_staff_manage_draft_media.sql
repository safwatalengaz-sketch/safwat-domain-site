create function safwat_staff.manage_draft_media(
 target_slug text, media_kind text, media_order text[], expected_updated_at timestamptz
) returns timestamptz language plpgsql security definer set search_path='' as $$
declare
 listing public.safwat_property_listings%rowtype;
 attached text[];
 changed timestamptz;
begin
 if auth.uid() is null or (public.safwat_staff_effective_permissions()
     @> array['properties.read','media.manage']) is not true then raise sqlstate '42501'; end if;

 select * into listing from public.safwat_property_listings
  where slug=target_slug and not published for update;
 if not found or listing.updated_at is distinct from expected_updated_at then
   raise sqlstate '40001';
 end if;

 attached := case media_kind when 'cover' then
     case when listing.cover='' then array[]::text[] else array[listing.cover] end
   when 'photo' then listing.photos when 'video' then listing.videos
   when 'poster' then listing.posters end;
 if attached is null or media_order is null
   or coalesce(array_ndims(media_order),1)<>1
   or coalesce(array_lower(media_order,1),1)<>1
   or not (attached @> media_order)
   or cardinality(media_order)<>(select count(distinct path) from unnest(media_order) as item(path))
 then raise sqlstate '23514'; end if;

 if attached=media_order then return listing.updated_at; end if;
 changed := clock_timestamp();
 update public.safwat_property_listings set
   cover=case when media_kind='cover' then coalesce(media_order[1],'') else cover end,
   photos=case when media_kind='photo' then media_order else photos end,
   videos=case when media_kind='video' then media_order else videos end,
   posters=case when media_kind='poster' then media_order else posters end,
   video_details=case when media_kind in ('video','poster') then (
     select coalesce(jsonb_object_agg(video,
       case when media_kind='poster' and not coalesce((details->>'poster')=any(media_order),true)
         then jsonb_set(details,'{poster}','""') else details end),'{}'::jsonb)
     from jsonb_each(listing.video_details) as description(video,details)
     where media_kind<>'video' or video=any(media_order)
   ) else video_details end,
   updated_at=changed
 where slug=target_slug;
 return changed;
end
$$;

revoke all on function safwat_staff.manage_draft_media(text,text,text[],timestamptz) from public,anon,authenticated;
grant execute on function safwat_staff.manage_draft_media(text,text,text[],timestamptz) to authenticated;

create function public.safwat_staff_manage_draft_media(
 target_slug text, media_kind text, media_order text[], expected_updated_at timestamptz
) returns timestamptz language sql security invoker set search_path='' as $$
 select safwat_staff.manage_draft_media(target_slug,media_kind,media_order,expected_updated_at)
$$;

revoke all on function public.safwat_staff_manage_draft_media(text,text,text[],timestamptz) from public,anon,authenticated;
grant execute on function public.safwat_staff_manage_draft_media(text,text,text[],timestamptz) to authenticated;
