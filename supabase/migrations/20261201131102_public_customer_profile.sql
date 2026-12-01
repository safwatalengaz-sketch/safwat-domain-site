create table safwat_measurement.customer_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  verified_email text,
  verified_phone text,
  created_at timestamptz not null,
  last_sign_in_at timestamptz,
  check (verified_email is not null or verified_phone is not null)
);
create unique index customer_profiles_email_unique on safwat_measurement.customer_profiles (lower(verified_email));
create unique index customer_profiles_phone_unique on safwat_measurement.customer_profiles (verified_phone);
alter table safwat_measurement.customer_profiles enable row level security;
revoke all on safwat_measurement.customer_profiles from public, anon, authenticated;

create function safwat_measurement.refresh_customer_profile()
returns table(account_role text, verified_email text, verified_phone text)
language plpgsql security definer set search_path = '' as $$
declare
  actor auth.users%rowtype;
  actor_role text;
begin
  select u.* into actor from auth.users u where u.id = (select auth.uid());
  if not found or actor.is_anonymous is distinct from false then return; end if;
  actor_role := coalesce(public.safwat_v2_access_role(), 'CUSTOMER');
  if actor.email_confirmed_at is null then actor.email := null; end if;
  if actor.phone_confirmed_at is null then actor.phone := null; end if;
  if actor.email is null and actor.phone is null then return; end if;
  if actor_role = 'CUSTOMER' then
    insert into safwat_measurement.customer_profiles as profile
      (user_id, verified_email, verified_phone, created_at, last_sign_in_at)
    values (actor.id, actor.email, actor.phone, actor.created_at, actor.last_sign_in_at)
    on conflict (user_id) do update set
      verified_email = excluded.verified_email, verified_phone = excluded.verified_phone,
      last_sign_in_at = excluded.last_sign_in_at;
  end if;
  return query select actor_role, actor.email::text, actor.phone::text;
end;
$$;
revoke all on function safwat_measurement.refresh_customer_profile() from public, anon, authenticated;
grant execute on function safwat_measurement.refresh_customer_profile() to authenticated;
create function public.safwat_customer_profile()
returns table(account_role text, verified_email text, verified_phone text)
language sql security invoker set search_path = '' as $$
  select * from safwat_measurement.refresh_customer_profile();
$$;
revoke all on function public.safwat_customer_profile() from public, anon, authenticated;
grant execute on function public.safwat_customer_profile() to authenticated;
