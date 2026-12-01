create function public.safwat_v2_campaign_history(source_name text, start_day date, end_day date, selected_campaign text)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(history) order by day, campaign_id), '[]'::jsonb)
  from (
    select distinct on (r.day,r.campaign_id) r.day,r.campaign_id,r.entity_id,r.currency,r.timezone,r.payload,r.mode
    from safwat_measurement.reporting_rows r
    where public.safwat_v2_access_role() = 'OWNER_ADMIN'
      and source_name in ('google','snapchat','tiktok') and r.source=source_name
      and r.entity_level='campaign' and r.mode in ('AUTOMATIC','MANUAL_IMPORT')
      and (start_day is null or r.day>=start_day) and (end_day is null or r.day<=end_day)
      and (selected_campaign is null or r.campaign_id=selected_campaign)
    order by r.day,r.campaign_id,
      case when r.payload->>'verification'='SOURCE_EXPORT_UNRECONCILED' then 1 else 0 end,
      case when r.mode='AUTOMATIC' then 0 else 1 end,r.entity_id
    limit 5001
  ) history;
$$;
revoke all on function public.safwat_v2_campaign_history(text,date,date,text) from public,anon,authenticated;
grant execute on function public.safwat_v2_campaign_history(text,date,date,text) to authenticated;
