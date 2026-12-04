create policy company_staff_read on public.safwat_company_profile for select to authenticated
using ('settings.read'=any((select public.safwat_staff_effective_permissions())::text[]));
create policy company_staff_audit on public.safwat_company_audit for select to authenticated
using ('audit.read'=any((select public.safwat_staff_effective_permissions())::text[]));
CREATE OR REPLACE FUNCTION public.safwat_save_company_settings(data jsonb, expected_updated_at timestamp with time zone)
 RETURNS timestamp with time zone
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  entry record;
  old_data jsonb;
  old_version timestamptz;
  saved timestamptz;
  changed text[];
begin
  if auth.uid() is null or (public.safwat_v2_access_role()='OWNER_ADMIN' or 'settings.update'=any(public.safwat_staff_effective_permissions())) is distinct from true then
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
$function$;
