CREATE OR REPLACE FUNCTION public.safwat_campaign_history_page(source_name text, start_day date, end_day date, after_day date DEFAULT NULL::date, after_campaign text DEFAULT NULL::text, page_size integer DEFAULT 500)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if (public.safwat_v2_access_role() = 'OWNER_ADMIN' or 'advertising.read' = any(public.safwat_staff_effective_permissions())) is distinct from true then
    raise sqlstate '42501';
  end if;
  if source_name is null or source_name not in ('google','snapchat','tiktok')
    or start_day is null or end_day is null or end_day - start_day not between 0 and 366
    or (after_day is null) <> (after_campaign is null)
    or page_size is null or page_size not between 1 and 500 then
    raise sqlstate '22023';
  end if;

  return coalesce((
    select jsonb_agg(to_jsonb(page) order by page.day,page.campaign_id)
    from (
      select distinct on (r.day,r.campaign_id)
        r.day,r.campaign_id,r.entity_id,r.currency,r.timezone,r.payload,r.mode
      from safwat_measurement.reporting_rows r
      where r.source = source_name and r.entity_level = 'campaign'
        and r.mode in ('AUTOMATIC','MANUAL_IMPORT') and r.day between start_day and end_day
        and (after_day is null or (r.day,r.campaign_id) > (after_day,after_campaign))
      order by r.day,r.campaign_id,
        case when r.payload->>'verification'='SOURCE_EXPORT_UNRECONCILED' then 1 else 0 end,
        case when r.mode='AUTOMATIC' then 0 else 1 end,r.entity_id
      limit page_size + 1
    ) page
  ), '[]'::jsonb);
end;
$function$;

CREATE OR REPLACE FUNCTION public.safwat_contact_history_page(source_name text, start_day date, end_day date, after_day date DEFAULT NULL::date, after_campaign text DEFAULT NULL::text, after_account text DEFAULT NULL::text, after_mode text DEFAULT NULL::text, page_size integer DEFAULT 500)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if (public.safwat_v2_access_role() = 'OWNER_ADMIN' or 'advertising.read' = any(public.safwat_staff_effective_permissions())) is distinct from true then
    raise sqlstate '42501';
  end if;
  if source_name is null or source_name not in ('google','snapchat','tiktok')
    or start_day is null or end_day is null or end_day - start_day not between 0 and 366
    or (after_day is null) <> (after_campaign is null)
    or (after_day is null) <> (after_account is null)
    or (after_day is null) <> (after_mode is null)
    or page_size is null or page_size not between 1 and 500 then
    raise sqlstate '22023';
  end if;

  return coalesce((
    select jsonb_agg(to_jsonb(page) order by page.day,page.campaign_id,page.account_id,page.import_mode)
    from (
      select r.day,r.campaign_id,r.account_id,r.import_mode,r.retrieved_at,
        r.platform_landing_page_views,r.platform_phone_conversions,r.platform_whatsapp_conversions
      from safwat_measurement.reporting_contact_metrics r
      where r.source = source_name and r.day between start_day and end_day
        and r.import_mode in ('AUTOMATIC','MANUAL_IMPORT')
        and (after_day is null or (r.day,r.campaign_id,r.account_id,r.import_mode) >
          (after_day,after_campaign,after_account,after_mode))
      order by r.day,r.campaign_id,r.account_id,r.import_mode
      limit page_size + 1
    ) page
  ), '[]'::jsonb);
end;
$function$;

CREATE OR REPLACE FUNCTION public.safwat_v2_live(from_time timestamp with time zone, through_time timestamp with time zone, include_test boolean DEFAULT false, event_filter text DEFAULT NULL::text, property_filter text DEFAULT NULL::text, source_filter text DEFAULT NULL::text, campaign_filter text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result jsonb;
begin
  if (public.safwat_v2_access_role() = 'OWNER_ADMIN' or 'measurement.read' = any(public.safwat_staff_effective_permissions())) is distinct from true then raise sqlstate '42501'; end if;
  if from_time is null or through_time is null or include_test is null or through_time <= from_time
    or through_time - from_time > interval '32 days' then raise sqlstate '22023'; end if;
  with windowed as materialized (
    select e.* from safwat_measurement.events e
    where e.test_event_flag = include_test and e.event_timestamp >= from_time and e.event_timestamp < through_time
  ), filtered as materialized (
    select e.* from windowed e
    where (event_filter is null or e.event_type = event_filter)
      and (property_filter is null or e.property_id = property_filter)
      and (source_filter is null or e.campaign_source = source_filter)
      and (campaign_filter is null or e.utm_campaign = campaign_filter)
  ), buckets as (
    select to_char(e.event_timestamp at time zone 'Asia/Riyadh', 'YYYY-MM-DD') as label,
      e.event_type, count(*) as n from filtered e group by 1, 2
  ), hours as (
    select extract(hour from e.event_timestamp at time zone 'Asia/Riyadh') as hour, count(*) as n
    from filtered e where e.event_type = 'website_page_view' group by 1
  )
  select jsonb_build_object(
    'server_time', now(),
    'counts', coalesce((select jsonb_object_agg(event_type, n) from (select event_type, count(*) n from filtered group by 1) counts), '{}'),
    'days', coalesce((select jsonb_agg(to_jsonb(b) order by b.label, b.event_type) from buckets b), '[]'),
    'hours', coalesce((select jsonb_agg(to_jsonb(h) order by h.hour) from hours h), '[]'),
    'properties', coalesce((select jsonb_agg(to_jsonb(p) order by p.n desc, p.label) from (
      select property_id label, count(*) n from filtered where property_id is not null group by 1 limit 50
    ) p), '[]'),
    'sources', coalesce((select jsonb_agg(to_jsonb(s) order by s.n desc, s.label) from (
      select campaign_source label, count(*) n from filtered where event_type = 'landing_page_view' group by 1
    ) s), '[]'),
    'options', jsonb_build_object(
      'properties', coalesce((select jsonb_agg(property_id order by property_id) from (select distinct property_id from windowed where property_id is not null order by 1 limit 100) p), '[]'),
      'campaigns', coalesce((select jsonb_agg(utm_campaign order by utm_campaign) from (select distinct utm_campaign from windowed where utm_campaign is not null order by 1 limit 100) c), '[]')
    ),
    'last_seen', (select max(received_at) from safwat_measurement.events where test_event_flag = include_test),
    'first_seen', (select min(event_timestamp) from safwat_measurement.events where test_event_flag = include_test),
    'delay_seconds', (select round(avg(greatest(0, extract(epoch from (received_at - event_timestamp))))) from filtered),
    'stream', coalesce((select jsonb_agg(to_jsonb(s) order by s.event_timestamp desc, s.event_id desc) from (
      select event_id, event_type, event_timestamp, received_at, page_path, property_id, campaign_source, utm_campaign, test_event_flag
      from filtered order by event_timestamp desc, event_id desc limit 25
    ) s), '[]')
  ) into result;
  return result;
end $function$;

CREATE OR REPLACE FUNCTION public.safwat_v2_pixel_receipts(source_name text)
 RETURNS TABLE(pixel_id text, event_name text, period_from date, period_through date, report_timezone text, received_count bigint, captured_at timestamp with time zone)
 LANGUAGE sql
 STABLE
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
select r.pixel_id,r.event_name,r.period_from,r.period_through,r.report_timezone,r.received_count,r.captured_at
from safwat_measurement.platform_pixel_receipts r
where r.source=source_name and source_name in ('snapchat','tiktok')
and (public.safwat_v2_access_role() = 'OWNER_ADMIN' or 'measurement.read' = any(public.safwat_staff_effective_permissions()))
order by r.period_through desc,r.period_from desc,r.pixel_id,r.event_name
$function$;
