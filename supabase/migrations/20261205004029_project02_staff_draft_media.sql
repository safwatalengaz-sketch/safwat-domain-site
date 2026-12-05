create policy "Staff uploads own files to existing drafts" on storage.objects
for insert to authenticated with check (
 bucket_id = 'safwat-property-media'
 and (select auth.uid()) is not null
 and (select public.safwat_staff_effective_permissions()) @> array['properties.read','media.upload']
 and name ~ ('^[a-z0-9][a-z0-9-]{0,79}/staff-' || (select auth.uid())::text || '-[a-f0-9-]{36}\.(jpg|png|webp|mp4|webm)$')
 and exists (
   select 1 from public.safwat_property_listings l
    where l.slug=split_part(storage.objects.name,'/',1) and not l.published
 )
);

create policy "Staff reads own uploaded draft files" on storage.objects
for select to authenticated using (
 bucket_id = 'safwat-property-media'
 and (select auth.uid()) is not null
 and (select public.safwat_staff_effective_permissions()) @> array['properties.read','media.upload']
 and name ~ ('^[a-z0-9][a-z0-9-]{0,79}/staff-' || (select auth.uid())::text || '-[a-f0-9-]{36}\.(jpg|png|webp|mp4|webm)$')
 and exists (
   select 1 from public.safwat_property_listings l
    where l.slug=split_part(storage.objects.name,'/',1) and not l.published
 )
);

create function safwat_staff.attach_draft_media(
 target_slug text, media_kind text, media_path text, expected_updated_at timestamptz
) returns timestamptz language plpgsql security definer set search_path='' as $$
declare
 listing public.safwat_property_listings%rowtype;
 changed timestamptz := clock_timestamp();
begin
 if auth.uid() is null or not (public.safwat_staff_effective_permissions()
     @> array['properties.read','media.upload']) then raise sqlstate '42501'; end if;
 if target_slug is null or media_path is null or media_kind is null
   or media_kind not in ('cover','photo','video')
   or media_path not like (target_slug || '/staff-' || auth.uid()::text || '-%')
   or not exists (
     select 1 from storage.objects
     where bucket_id='safwat-property-media' and name=media_path
       and case when media_kind='video' then name ~ '\.(mp4|webm)$'
           else name ~ '\.(jpg|png|webp)$' end
   ) then raise sqlstate '23514'; end if;
 select * into listing from public.safwat_property_listings
  where slug=target_slug and not published for update;
 if not found then raise sqlstate '40001'; end if;

 if (media_kind='cover' and listing.cover=media_path)
   or (media_kind='photo' and media_path=any(listing.photos))
   or (media_kind='video' and media_path=any(listing.videos))
 then return listing.updated_at; end if;
 if listing.updated_at is distinct from expected_updated_at then raise sqlstate '40001'; end if;
 if media_kind='cover' then
   if listing.cover<>'' and not ('media.manage'=any(public.safwat_staff_effective_permissions())) then
     raise sqlstate '42501';
   end if;
   update public.safwat_property_listings set cover=media_path, updated_at=changed where slug=target_slug;
 elsif media_kind='photo' then
   update public.safwat_property_listings set photos=array_append(photos,media_path), updated_at=changed where slug=target_slug;
 else
   update public.safwat_property_listings set videos=array_append(videos,media_path), updated_at=changed where slug=target_slug;
 end if;
 return changed;
end
$$;

revoke all on function safwat_staff.attach_draft_media(text,text,text,timestamptz) from public,anon,authenticated;
grant execute on function safwat_staff.attach_draft_media(text,text,text,timestamptz) to authenticated;

create function public.safwat_staff_attach_draft_media(
 target_slug text, media_kind text, media_path text, expected_updated_at timestamptz
) returns timestamptz language sql security invoker set search_path='' as $$
 select safwat_staff.attach_draft_media(target_slug,media_kind,media_path,expected_updated_at)
$$;
revoke all on function public.safwat_staff_attach_draft_media(text,text,text,timestamptz) from public,anon,authenticated;
grant execute on function public.safwat_staff_attach_draft_media(text,text,text,timestamptz) to authenticated;
