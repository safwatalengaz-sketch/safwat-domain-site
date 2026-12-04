create function public.safwat_public_company_config()
returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce((
   select jsonb_object_agg(item.key,item.value)
   from public.safwat_company_profile p
   cross join lateral jsonb_each(p.settings) item
   where p.singleton and item.key in (
     'company_name','official_email','address','description','primary_phone',
     'extra_phones','whatsapp','whatsapp_message','map_url','tiktok',
     'snapchat','instagram','facebook','youtube','x'
   ) and jsonb_typeof(item.value)='string'
 ),'{}'::jsonb)
$$;
revoke all on function public.safwat_public_company_config() from public,anon,authenticated;
grant execute on function public.safwat_public_company_config() to anon,authenticated;
