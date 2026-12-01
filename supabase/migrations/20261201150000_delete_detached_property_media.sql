create policy "Owner deletes detached property media" on storage.objects
  for delete to authenticated using (
    bucket_id = 'safwat-property-media'
    and (select public.safwat_v2_access_role()) = 'OWNER_ADMIN'
    and not exists (
      select 1 from public.safwat_property_listings as listing
      where listing.cover = storage.objects.name
         or storage.objects.name = any(listing.photos)
         or storage.objects.name = any(listing.videos)
    )
  );
