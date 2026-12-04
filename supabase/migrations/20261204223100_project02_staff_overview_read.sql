create function public.safwat_staff_overview(start_day date,end_day date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if ('overview.read'=any(public.safwat_staff_effective_permissions())) is distinct from true then
   raise sqlstate '42501';
 end if;
 if start_day is null or end_day is null or end_day-start_day not between 0 and 366 then
   raise sqlstate '22023';
 end if;
 return coalesce((select jsonb_agg(to_jsonb(summary) order by source,currency) from (
   select source,currency,count(distinct campaign_id) campaign_count,
    sum(case when jsonb_typeof(payload->'spend')='number' then (payload->>'spend')::numeric end) spend,
    sum(case when jsonb_typeof(payload->'impressions')='number' then (payload->>'impressions')::numeric end) impressions,
    sum(case when jsonb_typeof(coalesce(payload->'destination_clicks',payload->'clicks'))='number'
      then coalesce(payload->>'destination_clicks',payload->>'clicks')::numeric end) clicks
   from (
     select distinct on (source,day,campaign_id) source,currency,campaign_id,payload
     from safwat_measurement.reporting_rows
     where entity_level='campaign' and mode in ('AUTOMATIC','MANUAL_IMPORT')
       and day between start_day and end_day and source in ('google','snapchat','tiktok')
       and coalesce(payload->>'verification','')<>'SOURCE_EXPORT_UNRECONCILED'
     order by source,day,campaign_id,(mode='AUTOMATIC') desc,entity_id
   ) candidates group by source,currency
 ) summary),'[]'::jsonb);
end
$$;
revoke all on function public.safwat_staff_overview(date,date) from public,anon,authenticated;
grant execute on function public.safwat_staff_overview(date,date) to authenticated;
