create table public.safwat_company_profile (
  singleton boolean primary key default true check (singleton),
  settings jsonb not null default '{}'::jsonb check (jsonb_typeof(settings)='object'),
  updated_at timestamptz not null default now()
);
alter table public.safwat_company_profile enable row level security;
revoke all on public.safwat_company_profile from public, anon, authenticated;
grant select on public.safwat_company_profile to authenticated;
create policy company_owner_read on public.safwat_company_profile for select to authenticated using ((select public.safwat_v2_access_role())='OWNER_ADMIN');

create table public.safwat_company_audit (
  id bigint generated always as identity primary key,
  actor uuid not null,
  changed_keys text[] not null,
  changed_at timestamptz not null default now()
);
alter table public.safwat_company_audit enable row level security;
revoke all on public.safwat_company_audit from public, anon, authenticated;
grant select on public.safwat_company_audit to authenticated;
create policy company_audit_owner_read on public.safwat_company_audit for select to authenticated using ((select public.safwat_v2_access_role())='OWNER_ADMIN');

create function public.safwat_save_company_settings(data jsonb, expected_updated_at timestamptz)
returns timestamptz language plpgsql security definer set search_path='' as $$
declare
  entry record;
  old_data jsonb;
  old_version timestamptz;
  saved timestamptz;
  changed text[];
begin
  if auth.uid() is null or public.safwat_v2_access_role() is distinct from 'OWNER_ADMIN' then
    raise exception 'Forbidden' using errcode='42501';
  end if;
  if data is null or jsonb_typeof(data)<>'object' or pg_column_size(data)>18000 then
    raise exception 'Invalid company settings' using errcode='22023';
  end if;
  for entry in select * from jsonb_each(data) loop
    if entry.key not in ('company_name','official_email','address','description','primary_phone','extra_phones','whatsapp','whatsapp_message','map_url','tiktok','snapchat','instagram','facebook','youtube','x')
       or jsonb_typeof(entry.value)<>'string' or length(entry.value #>> '{}')>3000 then
      raise exception 'Invalid company setting' using errcode='22023';
    end if;
    if entry.value <> '""'::jsonb then
      if entry.key in ('primary_phone','whatsapp') and (entry.value #>> '{}') !~ '^\+[1-9][0-9]{7,14}$' then
        raise exception 'Invalid telephone number' using errcode='22023';
      elsif entry.key='extra_phones' and (entry.value #>> '{}') !~ '^\+[1-9][0-9]{7,14}(, *\+[1-9][0-9]{7,14}){0,9}$' then
        raise exception 'Invalid additional telephone numbers' using errcode='22023';
      elsif entry.key='official_email' and (entry.value #>> '{}') !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
        raise exception 'Invalid email address' using errcode='22023';
      elsif entry.key in ('map_url','tiktok','snapchat','instagram','facebook','youtube','x') and (entry.value #>> '{}') !~ '^https://[a-zA-Z0-9][a-zA-Z0-9.-]+([/?#][^[:space:]]*)?$' then
        raise exception 'Invalid HTTPS URL' using errcode='22023';
      end if;
    end if;
  end loop;
  perform pg_advisory_xact_lock(6204091201);
  select settings,updated_at into old_data,old_version from public.safwat_company_profile where singleton;
  if old_version is distinct from expected_updated_at then
    raise exception 'Company settings changed. Reload before saving.' using errcode='40001';
  end if;
  select array_agg(k order by k) into changed from (
    select jsonb_object_keys(coalesce(old_data,'{}'::jsonb)) k union select jsonb_object_keys(data) k
  ) keys where old_data->k is distinct from data->k;
  if changed is null then return old_version; end if;
  insert into public.safwat_company_profile(singleton,settings) values (true,data)
    on conflict (singleton) do update set settings=excluded.settings,updated_at=clock_timestamp()
    returning updated_at into saved;
  insert into public.safwat_company_audit(actor,changed_keys) values(auth.uid(),changed);
  return saved;
end
$$;
revoke all on function public.safwat_save_company_settings(jsonb,timestamptz) from public,anon,authenticated;
grant execute on function public.safwat_save_company_settings(jsonb,timestamptz) to authenticated;

create function public.safwat_settings_staff_directory()
returns table(email text, role_name text, active boolean)
language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or public.safwat_v2_access_role() is distinct from 'OWNER_ADMIN' then
    raise exception 'Forbidden' using errcode='42501';
  end if;
  return query
  select u.email::text,
    case when a.user_id is not null then 'OWNER_ADMIN' else 'DASHBOARD_VIEWER' end,
    u.email_confirmed_at is not null and coalesce(u.banned_until <= now(),true)
  from auth.users u
  left join safwat_measurement.admins a on a.user_id=u.id
  left join safwat_measurement.viewers v on v.user_id=u.id
  where a.user_id is not null or v.user_id is not null
  order by a.user_id is null,u.email;
end
$$;
revoke all on function public.safwat_settings_staff_directory() from public,anon,authenticated;
grant execute on function public.safwat_settings_staff_directory() to authenticated;
