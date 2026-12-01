create function public.safwat_v2_pixel_receipts(source_name text)
returns table(pixel_id text,event_name text,period_from date,period_through date,report_timezone text,received_count bigint,captured_at timestamptz)
language sql stable security invoker set search_path='' as $$
select r.pixel_id,r.event_name,r.period_from,r.period_through,r.report_timezone,r.received_count,r.captured_at
from safwat_measurement.platform_pixel_receipts r
where r.source=source_name and source_name in ('snapchat','tiktok')
and public.safwat_v2_access_role()='OWNER_ADMIN'
order by r.period_through desc,r.period_from desc,r.pixel_id,r.event_name
$$;
revoke all on function public.safwat_v2_pixel_receipts(text) from public,anon,authenticated;
grant execute on function public.safwat_v2_pixel_receipts(text) to authenticated;
