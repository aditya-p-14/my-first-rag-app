begin;
create table talos_ops.catalog_invalidations (
  id bigint generated always as identity primary key, product_id bigint not null,
  created_at timestamptz not null default now(), reason text not null
);
alter table talos_ops.catalog_invalidations enable row level security;
revoke all on talos_ops.catalog_invalidations from public,anon,authenticated,service_role;

create function talos_ops.invalidate_aircraft_review() returns trigger
language plpgsql security definer set search_path='' as $$
declare changed bigint; old_product bigint; new_product bigint;
begin
  if tg_table_name='products' then
    if (new.source_id,new.handle,new.category) is distinct from (old.source_id,old.handle,old.category)
      and old.category='aircraft' and old.approved then
      new.approved:=false;
      insert into talos_ops.catalog_invalidations(product_id,reason) values(old.id,'Aircraft identity or source changed');
    end if;
    return new;
  elsif tg_table_name='sources' then
    if new.url is not distinct from old.url then return new; end if;
    for changed in update talos_products.products set approved=false
      where category='aircraft' and approved and source_id=old.id returning id loop
      insert into talos_ops.catalog_invalidations(product_id,reason) values(changed,'Product source URL changed');
    end loop;
    return new;
  end if;
  if tg_op='UPDATE' and (new.product_id,new.source_id,new.attribute,new.value,new.unit)
    is not distinct from (old.product_id,old.source_id,old.attribute,old.value,old.unit) then return new; end if;
  if tg_op<>'INSERT' then old_product:=old.product_id; end if;
  if tg_op<>'DELETE' then new_product:=new.product_id; end if;
  for changed in update talos_products.products set approved=false
    where category='aircraft' and approved and id in (old_product,new_product) returning id loop
    insert into talos_ops.catalog_invalidations(product_id,reason) values(changed,'Product specifications changed');
  end loop;
  return null;
end $$;
revoke all on function talos_ops.invalidate_aircraft_review() from public,anon,authenticated,service_role;

do $$begin
  if to_regclass('talos_products.products') is not null and to_regclass('talos_products.sources') is not null
    and to_regclass('talos_products.specifications') is not null then
    execute 'create trigger talos_aircraft_identity_review before update on talos_products.products for each row execute function talos_ops.invalidate_aircraft_review()';
    execute 'create trigger talos_aircraft_source_review after update on talos_products.sources for each row execute function talos_ops.invalidate_aircraft_review()';
    execute 'create trigger talos_aircraft_specs_review after insert or update or delete on talos_products.specifications for each row execute function talos_ops.invalidate_aircraft_review()';
  end if;
end $$;
commit;
