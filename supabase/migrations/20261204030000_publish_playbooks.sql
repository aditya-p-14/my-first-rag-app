begin;
-- Only deliberately authored public material enters these tables. Owner manuals are never read.
create table talos_ops.playbooks (
  id uuid primary key, revision integer not null check(revision>0), enabled boolean not null, body jsonb not null
);
create table talos_ops.playbook_history (
  id uuid references talos_ops.playbooks, revision integer not null, enabled boolean not null,
  body jsonb not null, actor uuid not null, reviewed_at timestamptz not null default now(), primary key(id,revision)
);
alter table talos_ops.playbooks enable row level security;
alter table talos_ops.playbook_history enable row level security;
revoke all on talos_ops.playbooks,talos_ops.playbook_history from public,anon,authenticated,service_role;

create function talos_ops.valid_public_playbook(b jsonb) returns boolean
language plpgsql immutable set search_path='' as $$
declare step jsonb; alias_value jsonb; phrase text; first_page integer; last_page integer;
begin
  if jsonb_typeof(b) is distinct from 'object' or octet_length(b::text)>14000 then return false; end if;
  if not b ?& array['model','firmware','error','title','url','steps'] or
    (b - array['model','firmware','error','title','url','steps','aliases']) <> '{}' then return false; end if;
  if exists (select 1 from jsonb_each(b-array['steps','aliases']) as e(k,v) where jsonb_typeof(v)<>'string' or length(trim(v#>>'{}'))=0) then return false; end if;
  if b->>'model' !~ '^T[0-9]{2,3}[PX]?$' or length(b->>'firmware')>50 or length(b->>'error')>240 or
    length(b->>'title')>100 or length(b->>'url')>1000 or b->>'url' !~ '^https://(talosdrones[.]com|www[.]dji[.]com|ag[.]dji[.]com|dl[.]djicdn[.]com)/[^[:space:]?#\\]+$'
    then return false; end if;
  if b ? 'aliases' then
    if jsonb_typeof(b->'aliases') is distinct from 'array' then return false; end if;
    if jsonb_array_length(b->'aliases')>16 then return false; end if;
    for alias_value in select value from jsonb_array_elements(b->'aliases') loop
      if jsonb_typeof(alias_value)<>'string' then return false; end if;
      phrase:=lower(alias_value#>>'{}');
      if length(phrase)>240 or (not (phrase ~ '^[a-z0-9-]{3,}$' and phrase ~ '[a-z]' and phrase ~ '[0-9]') and
        (select count(*) from regexp_split_to_table(phrase,'[^[:alnum:]]+') term
         where term not in ('','a','an','the','my','our','is','are','has','on','of','with','keeps','says','reports','shows','error','warning','fault'))<2) then return false; end if;
    end loop;
  end if;
  if jsonb_typeof(b->'steps') is distinct from 'array' then return false; end if;
  if jsonb_array_length(b->'steps') not between 1 and 12 then return false; end if;
  for step in select value from jsonb_array_elements(b->'steps') loop
    if jsonb_typeof(step) is distinct from 'object' then return false; end if;
    if not step ?& array['text','firstPage','lastPage'] or step-array['text','firstPage','lastPage']<>'{}'
      or jsonb_typeof(step->'text')<>'string' or length(trim(step->>'text'))=0 or length(step->>'text')>800
      or jsonb_typeof(step->'firstPage')<>'number' or jsonb_typeof(step->'lastPage')<>'number'
      or step->>'firstPage' !~ '^[1-9][0-9]{0,4}$' or step->>'lastPage' !~ '^[1-9][0-9]{0,4}$' then return false; end if;
    first_page:=(step->>'firstPage')::int; last_page:=(step->>'lastPage')::int;
    if last_page<first_page then return false; end if;
  end loop;
  return true;
end $$;
revoke all on function talos_ops.valid_public_playbook(jsonb) from public,anon,authenticated,service_role;

create function public.talos_staff_playbooks(actor uuid,op text,args jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare staff_role text; book_id uuid:=(args->>'id')::uuid; item talos_ops.playbooks;
  desired boolean:=op='publish_playbook'; incoming jsonb:=args->'body';
begin
  select role into staff_role from talos_ops.staff_profiles where user_id=actor and active for share;
  if staff_role is null or staff_role not in ('admin','technician') then raise insufficient_privilege; end if;
  if op='playbooks' then
    return (select coalesce(jsonb_agg(to_jsonb(q) order by q.id),'[]') from (
      select id,revision,enabled,body from talos_ops.playbooks where args->>'after' is null or id>(args->>'after')::uuid order by id limit 25) q);
  elsif op='playbook_history' then
    return (select coalesce(jsonb_agg(to_jsonb(q) order by revision desc),'[]') from (
      select revision,enabled,body,reviewed_at from talos_ops.playbook_history where id=book_id
        and (args->>'before' is null or revision<(args->>'before')::int) order by revision desc limit 25) q);
  end if;
  if staff_role<>'admin' then raise insufficient_privilege; end if;
  if op not in ('publish_playbook','revoke_playbook') or book_id is null or args->>'revision' is null
    or args->>'revision' !~ '^(0|[1-9][0-9]{0,8})$' then raise invalid_parameter_value; end if;
  lock table talos_ops.playbooks in share row exclusive mode;
  select * into item from talos_ops.playbooks where id=book_id;
  if coalesce(item.revision,0)<>(args->>'revision')::int then raise serialization_failure; end if;
  if desired then
    if args->'reviewed' is distinct from 'true'::jsonb or not talos_ops.valid_public_playbook(incoming) then raise invalid_parameter_value; end if;
    if coalesce(item.enabled,false)=false and (select count(*) from talos_ops.playbooks where enabled)>=50 then raise invalid_parameter_value; end if;
    if exists(select 1 from talos_ops.playbooks where enabled and id<>book_id and body->>'model'=incoming->>'model'
      and (body->>'firmware'=incoming->>'firmware' or body->>'firmware'='all' or incoming->>'firmware'='all')
      and exists(
        select lower(trim(value)) from jsonb_array_elements_text(jsonb_build_array(body->'error')||coalesce(body->'aliases','[]'))
        intersect
        select lower(trim(value)) from jsonb_array_elements_text(jsonb_build_array(incoming->'error')||coalesce(incoming->'aliases','[]'))
      )) then raise unique_violation; end if;
  else
    if item.enabled is distinct from true then raise invalid_parameter_value; end if;
    incoming:=item.body;
  end if;
  insert into talos_ops.playbooks values(book_id,1,desired,incoming) on conflict(id) do update
    set revision=talos_ops.playbooks.revision+1,enabled=excluded.enabled,body=excluded.body returning * into item;
  insert into talos_ops.playbook_history(id,revision,enabled,body,actor) values(book_id,item.revision,desired,incoming,actor);
  insert into talos_ops.audit_logs(actor_id,action,section,target_id) values(actor,op,'knowledge',book_id);
  return jsonb_build_object('id',book_id,'revision',item.revision,'enabled',desired);
end $$;
revoke all on function public.talos_staff_playbooks(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.talos_staff_playbooks(uuid,text,jsonb) to service_role;

alter function public.talos_core_rpc(text,jsonb) rename to talos_core_rpc_handoffs;
revoke all on function public.talos_core_rpc_handoffs(text,jsonb) from public,anon,authenticated,service_role;
create function public.talos_core_rpc(op text,args jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
  result:=public.talos_core_rpc_handoffs(op,args);
  if op='begin' and result->>'status'='ok' and result#>>'{controls,playbook_lookup}' is distinct from 'false' then
    return result||jsonb_build_object('publishedBooks',(
      select coalesce(jsonb_agg(body||jsonb_build_object('id','staff-'||id||'-v'||revision) order by id),'[]')
      from talos_ops.playbooks where enabled));
  end if;
  return result;
end $$;
revoke all on function public.talos_core_rpc(text,jsonb) from public,anon,authenticated;
grant execute on function public.talos_core_rpc(text,jsonb) to service_role;
commit;
