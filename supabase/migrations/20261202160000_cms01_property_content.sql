-- Local candidate only. Apply after the existing listing and Storage migrations.
alter table public.safwat_property_listings
  add column details jsonb not null default '{}'::jsonb,
  add column posters text[] not null default '{}',
  add column video_details jsonb not null default '{}'::jsonb;
alter table public.safwat_property_listings
  add constraint cms01_details_shape check (
    jsonb_typeof(details) = 'object' and octet_length(details::text) <= 72000
    and (not details ? 'units' or case when jsonb_typeof(details->'units') = 'array'
      then jsonb_array_length(details->'units') <= 30 else false end)),
  add constraint cms01_video_shape check (jsonb_typeof(video_details) = 'object' and octet_length(video_details::text) <= 12000 and cardinality(posters) <= 5);
create function public.safwat_cms01_validate() returns trigger
language plpgsql set search_path='' as $$
declare media text; entry record;
begin
  if tg_op='UPDATE' and old.slug<>new.slug then raise exception 'Immutable property slug' using errcode='23514'; end if;
  if tg_op='INSERT' and new.slug in ('mb-254','mb-246','king-fahd-building','ranouna-200','listings','index','preview','media') then
    raise exception 'Reserved public property slug' using errcode='23505';
  end if;
  foreach media in array (array[new.cover] || new.photos || new.videos || new.posters) loop
    if media <> '' and (split_part(media,'/',1)<>new.slug or media !~ '^[a-z0-9-]+/[a-zA-Z0-9.-]+$') then
      raise exception 'Media must belong to the property' using errcode='23514';
    end if;
  end loop;
  if new.map_url <> '' and new.map_url !~* '^https://[^ /]+' then raise exception 'HTTPS map URL required' using errcode='23514'; end if;
  for entry in select key,value from jsonb_each(new.video_details) loop
    if not (entry.key=any(new.videos)) or jsonb_typeof(entry.value)<>'object'
      or char_length(coalesce(entry.value->>'title',''))>150
      or (coalesce(entry.value->>'poster','')<>'' and not (entry.value->>'poster'=any(new.posters))) then
      raise exception 'Invalid video metadata association' using errcode='23514';
    end if;
  end loop;
  return new;
end $$;
create trigger safwat_cms01_validate before insert or update on public.safwat_property_listings
  for each row execute function public.safwat_cms01_validate();
alter policy "Public reads published property media" on storage.objects using (
  bucket_id='safwat-property-media' and exists (
    select 1 from public.safwat_property_listings l where l.published
      and (l.cover=storage.objects.name or storage.objects.name=any(l.photos)
        or storage.objects.name=any(l.videos) or storage.objects.name=any(l.posters))));
alter policy "Owner deletes detached property media" on storage.objects using (
  bucket_id='safwat-property-media' and (select public.safwat_v2_access_role())='OWNER_ADMIN'
  and not exists (select 1 from public.safwat_property_listings l
    where l.cover=storage.objects.name or storage.objects.name=any(l.photos)
      or storage.objects.name=any(l.videos) or storage.objects.name=any(l.posters)));
create table if not exists public.safwat_cms01_slug_reservations (slug text primary key);
alter table public.safwat_cms01_slug_reservations enable row level security;
revoke all on public.safwat_cms01_slug_reservations from public, anon, authenticated;
insert into public.safwat_cms01_slug_reservations(slug)
  select slug from public.safwat_property_listings on conflict do nothing;
create function public.safwat_cms01_reserve_slug() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  insert into public.safwat_cms01_slug_reservations(slug) values (new.slug);
  return new;
end $$;
revoke all on function public.safwat_cms01_reserve_slug() from public, anon, authenticated;
create trigger safwat_cms01_reserve_slug after insert on public.safwat_property_listings
  for each row execute function public.safwat_cms01_reserve_slug();
