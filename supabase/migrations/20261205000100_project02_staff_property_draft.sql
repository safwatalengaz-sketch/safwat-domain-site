create function public.safwat_staff_save_property_draft(
 target_slug text, draft_title text, draft_kind text, draft_location text,
 draft_description text, expected_updated_at timestamptz default null
) returns timestamptz language plpgsql security definer set search_path='' as $$
declare
 allowed text[] := public.safwat_staff_effective_permissions();
 changed timestamptz;
begin
 if auth.uid() is null or not ('properties.read'=any(allowed)) then raise sqlstate '42501'; end if;
 if expected_updated_at is null then
   if not ('properties.create'=any(allowed)) then raise sqlstate '42501'; end if;
   insert into public.safwat_property_listings(slug,title,kind,location,description,published)
   values(target_slug,btrim(draft_title),draft_kind,btrim(draft_location),btrim(draft_description),false)
   returning updated_at into changed;
 else
   if not ('properties.update'=any(allowed)) then raise sqlstate '42501'; end if;
   update public.safwat_property_listings
     set title=btrim(draft_title), kind=draft_kind, location=btrim(draft_location),
         description=btrim(draft_description), updated_at=clock_timestamp()
     where slug=target_slug and not published and updated_at=expected_updated_at
     returning updated_at into changed;
   if not found then raise sqlstate '40001'; end if;
 end if;
 return changed;
end
$$;
revoke all on function public.safwat_staff_save_property_draft(text,text,text,text,text,timestamptz) from public,anon,authenticated;
grant execute on function public.safwat_staff_save_property_draft(text,text,text,text,text,timestamptz) to authenticated;
