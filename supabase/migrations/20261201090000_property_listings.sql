create table public.safwat_property_listings (
  slug text primary key check (slug ~ '^[a-z0-9][a-z0-9-]{0,79}$'),
  title text not null check (char_length(trim(title)) between 1 and 150),
  kind text not null check (kind in ('شقة','عمارة','فيلا','دور','أرض','عقار آخر')),
  location text not null check (char_length(trim(location)) between 1 and 200),
  price text not null default '' check (char_length(price) <= 100),
  area text not null default '' check (char_length(area) <= 100),
  reference text not null default '' check (char_length(reference) <= 60),
  license text not null default '' check (license ~ '^[0-9]{0,24}$'),
  description text not null default '' check (char_length(description) <= 8000),
  features text not null default '' check (char_length(features) <= 4000),
  map_url text not null default '' check (char_length(map_url) <= 2000),
  inquiry text not null default '' check (char_length(inquiry) <= 500),
  cover text not null default '',
  photos text[] not null default '{}',
  videos text[] not null default '{}',
  published boolean not null default false,
  updated_at timestamptz not null default now(),
  check (not published or (cover <> '' and license <> '' and description <> '')),
  check (cardinality(photos) <= 30 and cardinality(videos) <= 5)
);
alter table public.safwat_property_listings enable row level security;
revoke all on public.safwat_property_listings from public, anon, authenticated;
grant select on public.safwat_property_listings to anon, authenticated;
grant insert, update on public.safwat_property_listings to authenticated;
create policy "Read published property listings" on public.safwat_property_listings
  for select to anon, authenticated using (published);
create policy "Owner manages property listings" on public.safwat_property_listings
  for all to authenticated
  using ((select public.safwat_v2_access_role()) = 'OWNER_ADMIN')
  with check ((select public.safwat_v2_access_role()) = 'OWNER_ADMIN');

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('safwat-property-media', 'safwat-property-media', false, 52428800,
  array['image/jpeg','image/png','image/webp','video/mp4','video/webm']);

create policy "Owner uploads property media" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'safwat-property-media' and
    (select public.safwat_v2_access_role()) = 'OWNER_ADMIN'
  );
create policy "Owner reads property media" on storage.objects
  for select to authenticated using (
    bucket_id = 'safwat-property-media' and
    (select public.safwat_v2_access_role()) = 'OWNER_ADMIN'
  );
create policy "Public reads published property media" on storage.objects
  for select to anon, authenticated using (
    bucket_id = 'safwat-property-media' and exists (
      select 1 from public.safwat_property_listings l
      where l.published and (l.cover = name or name = any(l.photos) or name = any(l.videos))
    )
  );
