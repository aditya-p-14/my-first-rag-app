begin;
create table talos_ops.aircraft_reviews (
  id bigint generated always as identity primary key,
  product_id bigint not null, actor uuid not null, reviewed_at timestamptz not null default now(),
  before_value jsonb not null, after_value jsonb not null
);
create table talos_ops.playbook_drafts (
  id uuid primary key, version integer not null check(version>0), body jsonb not null,
  actor uuid not null, updated_at timestamptz not null default now(),
  check(jsonb_typeof(body)='object' and octet_length(body::text)<=14000)
);
alter table talos_ops.aircraft_reviews enable row level security;
alter table talos_ops.playbook_drafts enable row level security;
revoke all on talos_ops.aircraft_reviews,talos_ops.playbook_drafts from public,anon,authenticated,service_role;

-- The API verifies the exact access token and MFA before supplying actor.
create function public.talos_staff_release(actor uuid,op text,args jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare staff_role text; result jsonb; previous jsonb; next_value jsonb; product bigint; draft talos_ops.playbook_drafts;
begin
  select role into staff_role from talos_ops.staff_profiles where user_id=actor and active for share;
  if staff_role is null then raise insufficient_privilege; end if;
  if op='release_status' then
    if staff_role<>'admin' then raise insufficient_privilege; end if;
    result:=jsonb_build_object('activeStaff',(select count(*) from talos_ops.staff_profiles where active),
      'publishedPlaybooks',(select count(*) from talos_ops.playbooks where enabled),
      'supportDrafts',(select count(*) from talos_ops.playbook_drafts),
      'queuedHandoffs',(select count(*) from talos_core.handoffs where status='queued'));
    if to_regclass('talos_products.products') is not null then
      execute 'select jsonb_build_object(''total'',count(*),''approved'',count(*) filter(where approved)) from talos_products.products where category=''aircraft''' into next_value;
    else next_value:='{"total":0,"approved":0}'; end if;
    return result||jsonb_build_object('aircraft',next_value);
  end if;
  if op in ('aircraft','save_aircraft') then
    if staff_role not in ('admin','sales') then raise insufficient_privilege; end if;
    if to_regclass('talos_products.products') is null then
      if op='aircraft' then return '[]'; else raise invalid_parameter_value; end if;
    end if;
    if op='aircraft' then
      execute $q$select coalesce(jsonb_agg(x order by (x->>'id')::bigint),'[]') from (
        select to_jsonb(r)||jsonb_build_object('version',md5(to_jsonb(r)::text)) as x from (
          select p.id::text,p.name,p.handle,p.approved,p.source_id::text,s.url,
            coalesce((select jsonb_agg(jsonb_build_object('attribute',v.attribute,'value',v.value,'unit',v.unit) order by v.attribute,v.value,v.unit)
              from talos_products.specifications v where v.product_id=p.id and v.source_id=p.source_id),'[]') as specifications
          from talos_products.products p join talos_products.sources s on s.id=p.source_id
          where p.category='aircraft' and ($1 is null or p.id>$1) order by p.id limit 25
        ) r) t$q$ into result using (args->>'after')::bigint;
      return result;
    end if;
    if staff_role<>'admin' then raise insufficient_privilege; end if;
    if jsonb_typeof(args->'approved') is distinct from 'boolean' or jsonb_typeof(args->'name') is distinct from 'string'
      or length(trim(args->>'name')) not between 1 and 180 or args->>'id' !~ '^[1-9][0-9]{0,17}$'
      or args->>'version' !~ '^[a-f0-9]{32}$'
      or (args->'approved'='true' and args->'reviewed' is distinct from 'true') then raise invalid_parameter_value; end if;
    product:=(args->>'id')::bigint;
    -- Lock all source-backed fields used by the review snapshot against concurrent ingestion.
    execute 'lock table talos_products.products,talos_products.sources,talos_products.specifications in share row exclusive mode';
    execute $q$select to_jsonb(r) from (
      select p.id::text,p.name,p.handle,p.approved,p.source_id::text,s.url,
        coalesce((select jsonb_agg(jsonb_build_object('attribute',v.attribute,'value',v.value,'unit',v.unit) order by v.attribute,v.value,v.unit)
          from talos_products.specifications v where v.product_id=p.id and v.source_id=p.source_id),'[]') as specifications
      from talos_products.products p join talos_products.sources s on s.id=p.source_id
      where p.category='aircraft' and p.id=$1) r$q$ into previous using product;
    if previous is null then raise invalid_parameter_value; end if;
    if md5(previous::text) is distinct from args->>'version' then raise serialization_failure; end if;
    if args->'approved'='true' and previous->>'url' !~ '^https://talosdrones[.]com/products/[^/?#[:space:]]+$' then raise invalid_parameter_value; end if;
    execute 'update talos_products.products set name=$1,approved=$2 where id=$3 and category=''aircraft'''
      using trim(args->>'name'),(args->>'approved')::boolean,product;
    next_value:=previous||jsonb_build_object('name',trim(args->>'name'),'approved',args->'approved');
    insert into talos_ops.aircraft_reviews(product_id,actor,before_value,after_value) values(product,actor,previous,next_value);
    return jsonb_build_object('saved',true,'approved',args->'approved');
  end if;
  if op in ('playbook_drafts','save_playbook_draft') then
    if staff_role not in ('admin','technician') then raise insufficient_privilege; end if;
    if op='playbook_drafts' then
      return (select coalesce(jsonb_agg(to_jsonb(r) order by id),'[]') from (
        select id,version,body,updated_at from talos_ops.playbook_drafts
        where args->>'after' is null or id>(args->>'after')::uuid order by id limit 25) r);
    end if;
    if args->>'id' is null or args->>'version' is null or args->>'version' !~ '^(0|[1-9][0-9]{0,8})$'
      or jsonb_typeof(args->'body') is distinct from 'object' or octet_length((args->'body')::text)>14000 then raise invalid_parameter_value; end if;
    lock table talos_ops.playbook_drafts in share row exclusive mode;
    select * into draft from talos_ops.playbook_drafts where id=(args->>'id')::uuid;
    if coalesce(draft.version,0)<>(args->>'version')::int then raise serialization_failure; end if;
    insert into talos_ops.playbook_drafts values((args->>'id')::uuid,1,args->'body',actor,now())
      on conflict(id) do update set version=talos_ops.playbook_drafts.version+1,body=excluded.body,actor=excluded.actor,updated_at=now()
      returning * into draft;
    insert into talos_ops.audit_logs(actor_id,action,section,target_id) values(actor,op,'knowledge',draft.id);
    return jsonb_build_object('id',draft.id,'version',draft.version);
  end if;
  raise invalid_parameter_value;
end $$;
revoke all on function public.talos_staff_release(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.talos_staff_release(uuid,text,jsonb) to service_role;
commit;
