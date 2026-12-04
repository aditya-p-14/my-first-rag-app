begin;
do $$
begin
  if public.talos_approved_aircraft_catalog() <> '[]'::jsonb then
    raise exception 'Unprovisioned catalog must be empty';
  end if;
end;
$$;
create schema talos_products;
create table talos_products.sources(id bigint primary key, url text);
create table talos_products.products(id bigint primary key, handle text, name text, category text, approved boolean, source_id bigint);
create table talos_products.specifications(product_id bigint, attribute text, unit text, source_id bigint, value text);
insert into talos_products.sources values
  (1,'https://talosdrones.com/products/t60x'), (2,'https://example.org/unsupported');
insert into talos_products.products values
  (1,'t60x','Talos T60X','aircraft',true,1),
  (2,'pending','Pending drone','aircraft',false,1),
  (3,'tank','Component','part',true,1),
  (4,'unknown','Aircraft with no confirmed capacity','aircraft',true,1),
  (5,'bad-source','Aircraft with unsupported listing','aircraft',true,2);
insert into talos_products.specifications values
  (1,'spray_tank_capacity','L',1,'60'), (1,'optional_spray_tank_capacity','L',1,'50'),
  (4,'spray_tank_capacity','L',2,'75');
set local role service_role;
do $$
declare
  result jsonb := public.talos_approved_aircraft_catalog();
begin
  if has_function_privilege('anon','public.talos_approved_aircraft_catalog()','execute')
    or has_function_privilege('authenticated','public.talos_approved_aircraft_catalog()','execute')
    or jsonb_array_length(result) <> 2
    or not result @> '[{"id":"t60x","model":"T60X","tank":60},{"id":"unknown","tank":null}]'::jsonb then
    raise exception 'Aircraft visibility or source-backed capacity is incorrect: %', result;
  end if;
end;
$$;
rollback;
