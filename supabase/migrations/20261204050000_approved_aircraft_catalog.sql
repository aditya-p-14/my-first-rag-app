-- The product schema is provisioned separately on Talos CB. Fresh environments
-- without it serve an empty catalog until their approved inventory is available.
alter function public.talos_core_rpc(text,jsonb) rename to talos_core_rpc_playbooks;
revoke all on function public.talos_core_rpc_playbooks(text,jsonb) from public,anon,authenticated,service_role;

create function public.talos_core_rpc(op text, args jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  catalog jsonb;
begin
  if op <> 'aircraft_catalog' or op is null then
    return public.talos_core_rpc_playbooks(op,args);
  end if;

  if to_regclass('talos_products.products') is null
    or to_regclass('talos_products.sources') is null
    or to_regclass('talos_products.specifications') is null then
    return '[]'::jsonb;
  end if;

  execute $query$
    select coalesce(jsonb_agg(to_jsonb(aircraft) order by aircraft.name, aircraft.id),'[]'::jsonb)
    from (
      select p.handle as id, p.name, source.url,
        (regexp_match(p.name,'(?:^|[^[:alnum:]])(T[0-9]{2,3}[PX]?)(?:$|[^[:alnum:]])','i'))[1] as model,
        tank.capacity as tank
      from talos_products.products p
      join talos_products.sources source on source.id=p.source_id
      left join lateral (
        select case when count(distinct s.value)=1 then min(s.value)::numeric end as capacity
        from talos_products.specifications s
        where s.product_id=p.id and s.attribute='spray_tank_capacity' and s.unit='L'
          and s.source_id=p.source_id and s.value ~ '^[0-9]{1,4}(\.[0-9]{1,2})?$'
      ) tank on true
      where p.approved is true and p.category='aircraft'
        and source.url ~ '^https://talosdrones[.]com/products/[^/?#]+$'
      order by p.name,p.handle
      limit 100
    ) aircraft
  $query$ into catalog;
  return catalog;
end;
$$;

revoke all on function public.talos_core_rpc(text,jsonb) from public,anon,authenticated;
grant execute on function public.talos_core_rpc(text,jsonb) to service_role;
