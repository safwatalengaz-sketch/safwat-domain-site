create schema safwat_staff;
revoke all on schema safwat_staff from public, anon, authenticated;
create table safwat_staff.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (length(btrim(display_name)) between 1 and 120),
  active boolean not null default false,
  version bigint not null default 1,
  changed_at timestamptz not null default now()
);
create table safwat_staff.permissions (
  code text primary key
);
insert into safwat_staff.permissions(code) values
 ('overview.read'),('advertising.read'),('measurement.read'),
 ('properties.read'),('properties.create'),('properties.update'),('properties.publish'),
 ('properties.unpublish'),('properties.delete'),('media.upload'),('media.manage'),
 ('settings.read'),('settings.update'),('accounts.read'),('accounts.manage'),
 ('permissions.manage'),('audit.read');
create table safwat_staff.grants (
  user_id uuid not null references safwat_staff.profiles(user_id) on delete cascade,
  code text not null references safwat_staff.permissions(code),
  primary key (user_id,code)
);
create table safwat_staff.audit (
  id bigint generated always as identity primary key,
  actor uuid not null,
  target uuid not null,
  operation text not null check (operation in ('assigned','updated','suspended','reactivated')),
  previous_permissions text[] not null,
  current_permissions text[] not null,
  occurred_at timestamptz not null default now()
);
alter table safwat_staff.profiles enable row level security;
alter table safwat_staff.permissions enable row level security;
alter table safwat_staff.grants enable row level security;
alter table safwat_staff.audit enable row level security;
revoke all on all tables in schema safwat_staff from public, anon, authenticated;

create function public.safwat_staff_effective_permissions()
returns text[] language sql stable security definer set search_path='' as $$
 select coalesce(array_agg(g.code order by g.code),array[]::text[])
 from safwat_staff.profiles p join safwat_staff.grants g using (user_id)
 join auth.users u on u.id=p.user_id
 where p.user_id=auth.uid() and p.active and u.email_confirmed_at is not null
   and (u.banned_until is null or u.banned_until<=now())
$$;
revoke all on function public.safwat_staff_effective_permissions() from public,anon,authenticated;
grant execute on function public.safwat_staff_effective_permissions() to authenticated;

-- Only the backend can call this RPC. It must authenticate the caller and derive actor from Auth.
create function public.safwat_staff_commit(
  actor uuid, target uuid, employee_name text, requested text[], enable_access boolean, expected_version bigint
) returns bigint language plpgsql security definer set search_path='' as $$
declare
 prior safwat_staff.profiles%rowtype;
 before_grants text[];
 next_grants text[];
 result_version bigint;
 action_name text;
begin
 if actor is null or target is null or actor=target
   or not exists(select 1 from safwat_measurement.admins a join auth.users u on u.id=a.user_id
                 where a.user_id=actor and u.email_confirmed_at is not null
                 and (u.banned_until is null or u.banned_until<=now())) then
   raise exception 'Forbidden' using errcode='42501';
 end if;
 if exists(select 1 from safwat_measurement.admins where user_id=target)
   or exists(select 1 from safwat_measurement.viewers where user_id=target) then
   raise exception 'Existing legacy authorization must be reviewed separately' using errcode='42501';
 end if;
 if employee_name is null or length(btrim(employee_name)) not between 1 and 120
   or requested is null or enable_access is null or cardinality(requested)>17
   or exists(select 1 from unnest(requested) r(code) where r.code is null or
      not exists(select 1 from safwat_staff.permissions p where p.code=r.code))
   or (enable_access and cardinality(requested)=0) then
   raise exception 'Invalid staff assignment' using errcode='22023';
 end if;
 perform pg_advisory_xact_lock(hashtextextended(target::text,44732));
 if not exists(select 1 from auth.users where id=target) then
   raise exception 'Authentication identity required' using errcode='22023';
 end if;
 select * into prior from safwat_staff.profiles where user_id=target for update;
 if prior.version is distinct from expected_version then
   raise exception 'Staff record changed' using errcode='40001';
 end if;
 select coalesce(array_agg(g.code order by g.code),array[]::text[]) into before_grants
 from safwat_staff.grants g where g.user_id=target;
 select coalesce(array_agg(distinct code order by code),array[]::text[]) into next_grants from unnest(requested) r(code);
 insert into safwat_staff.profiles(user_id,display_name,active) values(target,btrim(employee_name),enable_access)
 on conflict (user_id) do update set display_name=excluded.display_name,active=excluded.active,
   version=prior.version+1, changed_at=clock_timestamp()
 returning version into result_version;
 delete from safwat_staff.grants where user_id=target and not(code=any(next_grants));
 insert into safwat_staff.grants(user_id,code) select target,code from unnest(next_grants) r(code)
 on conflict do nothing;
 action_name:=case when prior.version is null then 'assigned' when prior.active and not enable_access then 'suspended'
                  when not prior.active and enable_access then 'reactivated' else 'updated' end;
 insert into safwat_staff.audit(actor,target,operation,previous_permissions,current_permissions)
 values(actor,target,action_name,before_grants,next_grants);
 return result_version;
end
$$;
revoke all on function public.safwat_staff_commit(uuid,uuid,text,text[],boolean,bigint) from public,anon,authenticated;
grant execute on function public.safwat_staff_commit(uuid,uuid,text,text[],boolean,bigint) to service_role;
