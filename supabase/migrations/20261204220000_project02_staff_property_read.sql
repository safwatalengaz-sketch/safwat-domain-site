create policy "Staff reads property listings" on public.safwat_property_listings
for select to authenticated using (
 'properties.read'=any((select public.safwat_staff_effective_permissions())::text[])
);
create policy "Staff reads listed property media" on storage.objects
for select to authenticated using (
 bucket_id='safwat-property-media'
 and 'properties.read'=any((select public.safwat_staff_effective_permissions())::text[])
 and exists(select 1 from public.safwat_property_listings l
            where cover=objects.name or objects.name=any(l.photos)
               or objects.name=any(l.videos) or objects.name=any(l.posters))
);
