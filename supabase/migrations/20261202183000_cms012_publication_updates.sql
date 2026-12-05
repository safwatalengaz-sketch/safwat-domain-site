create or replace function public.safwat_cms011_publication() returns trigger
language plpgsql set search_path='' as $$
declare d jsonb := new.details; k text; v text;
begin
  if tg_op='INSERT' and new.slug !~ '^[a-z][a-z0-9-]{0,48}$' then
    raise exception 'Property slug outside measurement contract' using errcode='23514';
  end if;
  if d ? 'city' and (coalesce(char_length(btrim(d->>'city')),0) not between 1 and 100 or char_length(coalesce(d->>'district',''))>100) then
    raise exception 'Property city required' using errcode='23514';
  end if;
  if d ? 'city' then new.location=concat_ws('، ',nullif(btrim(d->>'district'),''),btrim(d->>'city')); end if;
  foreach k in array array['land_area','built_area','rooms','bathrooms'] loop
    v := d->>k;
    if coalesce(v,'')<>'' and (v !~ '^[0-9]{1,8}(\.[0-9]{1,2})?$' or
      (k in ('rooms','bathrooms') and v !~ '^[0-9]{1,3}$')) then
      raise exception 'Invalid numeric field: %',k using errcode='23514';
    end if;
  end loop;
  if d->>'rental_period' not in ('','daily','monthly','yearly') or d->>'availability' not in ('','available','reserved','unavailable') then
    raise exception 'Invalid property state' using errcode='23514';
  end if;
  if new.published then
    if new.transaction_type is null or nullif(btrim(new.description),'') is null
      or nullif(btrim(new.license),'') is null or new.cover='' then
      raise exception 'Publication fields missing' using errcode='23514';
    end if;
    if tg_op='INSERT' or not old.published then new.published_at=statement_timestamp();
    else new.published_at=old.published_at; end if;
  else new.published_at=null; end if;
  return new;
end $$;

