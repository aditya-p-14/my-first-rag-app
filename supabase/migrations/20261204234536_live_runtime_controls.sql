begin;
create table talos_ops.runtime_history (
  id bigint generated always as identity primary key, actor uuid not null,
  created_at timestamptz not null default now(), reason text not null,
  before_value jsonb not null, after_value jsonb not null
);
alter table talos_ops.runtime_history enable row level security;
revoke all on talos_ops.runtime_history from public,anon,authenticated,service_role;

create function public.talos_staff_runtime(actor uuid,op text,args jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare cfg talos_core.config; previous jsonb; desired jsonb; result jsonb;
begin
  if not exists(select from talos_ops.staff_profiles where user_id=actor and active and role='admin' for share) then raise insufficient_privilege; end if;
  select * into strict cfg from talos_core.config where singleton for update;
  previous:=jsonb_build_object('capMicros',cfg.cap,'modelEnabled',cfg.model_enabled,'controls',cfg.controls);
  if op='runtime' then
    result:=public.talos_core_rpc('admin','{}')-'handoffs';
    return result||jsonb_build_object('version',md5(previous::text),
      'history',(select coalesce(jsonb_agg(to_jsonb(h) order by h.created_at desc,(h.id)::bigint desc),'[]') from (
        select id::text,created_at,reason,before_value,after_value from talos_ops.runtime_history order by id desc limit 25) h));
  end if;
  if op<>'save_runtime' or args->>'version' is null or args->>'reason' is null
    or length(trim(args->>'reason')) not between 1 and 400
    or jsonb_typeof(args->'capMicros') is distinct from 'number' or args->>'capMicros' !~ '^(0|[1-9][0-9]{0,8})$'
    or (args->>'capMicros')::bigint>100000000 or jsonb_typeof(args->'modelEnabled') is distinct from 'boolean'
    or jsonb_typeof(args->'controls') is distinct from 'object' then raise invalid_parameter_value; end if;
  desired:=args->'controls';
  if not desired ?& array['assistant_paused','model_selection','playbook_lookup','sales_capture','support_capture']
    or desired-array['assistant_paused','model_selection','playbook_lookup','sales_capture','support_capture']<>'{}'
    or exists(select from jsonb_each(desired) e where jsonb_typeof(e.value)<>'boolean') then raise invalid_parameter_value; end if;
  if md5(previous::text) is distinct from args->>'version' then raise serialization_failure; end if;
  update talos_core.config set cap=(args->>'capMicros')::bigint,model_enabled=(args->>'modelEnabled')::boolean,
    controls=cfg.controls||desired where singleton;
  insert into talos_ops.runtime_history(actor,reason,before_value,after_value)
    values(actor,trim(args->>'reason'),previous,jsonb_build_object('capMicros',args->'capMicros','modelEnabled',args->'modelEnabled','controls',cfg.controls||desired));
  insert into talos_ops.audit_logs(actor_id,action,section) values(actor,'runtime settings saved','settings');
  return '{"saved":true}';
end $$;
revoke all on function public.talos_staff_runtime(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.talos_staff_runtime(uuid,text,jsonb) to service_role;

-- Same configuration lock as the ledger: pause is checked before any new turn
-- or reservation. In-flight work may finish; resume/history remains readable.
create function public.talos_chat_begin(args jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare cfg talos_core.config;
begin
  select * into strict cfg from talos_core.config where singleton for update;
  if cfg.controls->>'assistant_paused'='true' then return '{"status":"paused"}'; end if;
  return public.talos_core_rpc('begin',args);
end $$;
revoke all on function public.talos_chat_begin(jsonb) from public,anon,authenticated;
grant execute on function public.talos_chat_begin(jsonb) to service_role;

alter table talos_ops.playbook_drafts add column archived boolean not null default false;
alter table talos_ops.playbook_drafts add column published_id uuid references talos_ops.playbooks(id);
create function public.talos_staff_draft_workflow(actor uuid,op text,args jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare staff_role text; draft talos_ops.playbook_drafts; publication jsonb; book_id uuid;
begin
  select role into staff_role from talos_ops.staff_profiles where user_id=actor and active for share;
  if staff_role is null or staff_role not in ('admin','technician') then raise insufficient_privilege; end if;
  if op='playbook_drafts' then
    return (select coalesce(jsonb_agg(to_jsonb(r) order by id),'[]') from (
      select d.id,d.version,d.body,d.updated_at,d.archived,d.published_id,p.revision as published_revision,p.enabled as published_enabled
      from talos_ops.playbook_drafts d left join talos_ops.playbooks p on p.id=d.published_id
      where d.archived=coalesce((args->>'archived')::boolean,false) and (args->>'after' is null or d.id>(args->>'after')::uuid)
      order by d.id limit 25) r);
  end if;
  lock table talos_ops.playbook_drafts in share row exclusive mode;
  select * into draft from talos_ops.playbook_drafts where id=(args->>'id')::uuid;
  if op='save_playbook_draft' then
    if coalesce(draft.archived,false) then raise invalid_parameter_value; end if;
    return public.talos_staff_release(actor,op,args);
  end if;
  if draft.id is null or args->>'version' is null then raise invalid_parameter_value; end if;
  if draft.version<>(args->>'version')::int then raise serialization_failure; end if;
  if op='archive_playbook_draft' then
    if jsonb_typeof(args->'archived') is distinct from 'boolean' then raise invalid_parameter_value; end if;
    update talos_ops.playbook_drafts set archived=(args->>'archived')::boolean,version=version+1,updated_at=now() where id=draft.id;
    insert into talos_ops.audit_logs(actor_id,action,section,target_id) values(actor,case when (args->>'archived')::boolean then 'draft archived' else 'draft restored' end,'knowledge',draft.id);
    return '{"saved":true}';
  end if;
  if op<>'publish_draft' or draft.archived then raise invalid_parameter_value; end if;
  if staff_role<>'admin' then raise insufficient_privilege; end if;
  book_id:=coalesce(draft.published_id,gen_random_uuid());
  publication:=public.talos_staff_playbooks(actor,'publish_playbook',jsonb_build_object(
    'id',book_id,'revision',args->'revision','reviewed',args->'reviewed','body',args->'body'));
  update talos_ops.playbook_drafts set published_id=book_id,version=version+1,body=args->'body',updated_at=now() where id=draft.id;
  return publication;
end $$;
revoke all on function public.talos_staff_draft_workflow(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.talos_staff_draft_workflow(uuid,text,jsonb) to service_role;
commit;
