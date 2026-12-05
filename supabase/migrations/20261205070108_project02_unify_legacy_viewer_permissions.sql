create or replace function public.safwat_staff_effective_permissions()
returns text[] language sql stable security definer set search_path='' as $$
  with current_user_state as (
    select u.id from auth.users u
    where u.id = (select auth.uid()) and u.email_confirmed_at is not null
      and (u.banned_until is null or u.banned_until <= now())
  )
  select coalesce((
    select case
      when p.user_id is not null then case when p.active then
        array(select g.code from safwat_staff.grants g where g.user_id = u.id order by g.code)
        else array[]::text[] end
      when exists (select 1 from safwat_measurement.viewers v where v.user_id = u.id)
        then array['advertising.read']::text[]
      else array[]::text[]
    end
    from current_user_state u
    left join safwat_staff.profiles p on p.user_id = u.id
  ), array[]::text[])
$$;

revoke all on function public.safwat_staff_effective_permissions() from public, anon;
grant execute on function public.safwat_staff_effective_permissions() to authenticated;
