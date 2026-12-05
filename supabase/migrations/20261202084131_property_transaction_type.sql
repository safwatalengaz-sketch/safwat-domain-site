-- Existing records retain an unspecified transaction type until reviewed.
alter table public.safwat_property_listings
  add column transaction_type text,
  add constraint safwat_property_transaction_type_check
    check (transaction_type is null or transaction_type in ('sale', 'rent'));
