begin;

-- One durable reference per submitted request. The source and its status stay in core.
alter table talos_core.handoffs add column staff_id bigint generated always as identity unique;
create index handoffs_kind_staff_id on talos_core.handoffs(kind,staff_id desc);

create table talos_ops.zoho_outbox (
  handoff_id bigint primary key references talos_core.handoffs(staff_id) on delete cascade,
  external_key uuid unique not null default gen_random_uuid(),
  status text not null default 'pending' check(status in ('pending','sending','delivered','needs_review')),
  remote_id text,
  started_at timestamptz,
  completed_at timestamptz
);
alter table talos_ops.zoho_outbox enable row level security;
revoke all on talos_ops.zoho_outbox from public, anon, authenticated, service_role;

-- Preserve the existing turn transaction and make CRM opt-in atomic with its successful finish.
alter function public.talos_core_rpc(text,jsonb) rename to talos_core_rpc_base;
revoke all on function public.talos_core_rpc_base(text,jsonb) from public, anon, authenticated, service_role;
create function public.talos_core_rpc(op text,args jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
  if op='finish' and args ? 'handoff' and (
    args#>'{handoff,consent}' is distinct from 'true'::jsonb or
    coalesce(args#>>'{handoff,kind}','') not in ('lead','support')
  ) then raise invalid_parameter_value; end if;
  result := public.talos_core_rpc_base(op,args);
  if op='finish' and result->>'status'='ok' and args#>'{handoff,crmConsent}'='true'::jsonb then
    insert into talos_ops.zoho_outbox(handoff_id)
      select staff_id from talos_core.handoffs where sid=args->>'sid' and rid=(args->>'rid')::uuid
      on conflict(handoff_id) do nothing;
  end if;
  return result;
end $$;
revoke all on function public.talos_core_rpc(text,jsonb) from public,anon,authenticated;
grant execute on function public.talos_core_rpc(text,jsonb) to service_role;

create function talos_ops.handoff_summary(h talos_core.handoffs) returns jsonb
language sql stable set search_path='' as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'aircraft',h.context->'model','firmware',h.context->'firmware','issue',h.context->'error',
    'requirements',case when h.kind='lead' then h.context->'requirements' end,
    'reportedChecks',h.context->'reportedChecks',
    'diagnosticOutcomes',(select jsonb_agg(jsonb_build_object('step',(s->>'index')::int+1,'outcome',s->>'outcome') order by pos)
      from jsonb_array_elements(coalesce(h.context->'completed','[]')) with ordinality as steps(s,pos)
      where s->>'index' ~ '^[0-9]{1,4}$' and s->>'outcome' in ('persists','resolved','unable'))))
$$;
revoke all on function talos_ops.handoff_summary(talos_core.handoffs) from public,anon,authenticated,service_role;

create function public.talos_staff_handoffs(actor uuid,op text,args jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare staff_role text; permitted_kind text; row_data talos_core.handoffs; desired text:=args->>'status';
begin
  select role into staff_role from talos_ops.staff_profiles where user_id=actor and active for share;
  if staff_role is null or staff_role not in ('admin','technician','sales') then raise insufficient_privilege; end if;
  permitted_kind := case staff_role when 'technician' then 'support' when 'sales' then 'lead' end;
  if op='handoffs' then
    return (select coalesce(jsonb_agg(to_jsonb(q) order by q.sequence desc),'[]') from (
      select h.staff_id as sequence,h.staff_id::text as id,h.created,h.kind,h.status,h.email,
        talos_ops.handoff_summary(h) as summary,h.attachment is not null as has_attachment,
        coalesce(d.status,'not_requested') as delivery
      from talos_core.handoffs h left join talos_ops.zoho_outbox d on d.handoff_id=h.staff_id
      where (staff_role='admin' or h.kind=permitted_kind)
        and ((args->>'before') is null or h.staff_id<(args->>'before')::bigint)
      order by h.staff_id desc limit 50) q);
  end if;
  select * into row_data from talos_core.handoffs where staff_id=(args->>'id')::bigint
    and (staff_role='admin' or kind=permitted_kind) for update;
  if not found then raise insufficient_privilege; end if;
  if op='handoff_attachment' then
    if row_data.attachment is null then raise invalid_parameter_value; end if;
    insert into talos_ops.audit_logs(actor_id,action,section,target_id) values(actor,'customer attachment access','crm',row_data.rid);
    return row_data.attachment;
  elsif op='handoff_status' then
    if desired is null or desired not in ('queued','in_review','closed') then raise invalid_parameter_value; end if;
    if desired=row_data.status then return '{"ok":true}'; end if;
    if row_data.status is distinct from args->>'previous' then raise serialization_failure; end if;
    update talos_core.handoffs set status=desired where staff_id=row_data.staff_id;
    insert into talos_ops.audit_logs(actor_id,action,section,target_id) values(actor,'handoff:'||desired,'crm',row_data.rid);
    return '{"ok":true}';
  end if;
  raise invalid_parameter_value;
end $$;
revoke all on function public.talos_staff_handoffs(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.talos_staff_handoffs(uuid,text,jsonb) to service_role;

-- Only a server-operated worker may claim opted-in requests. An interrupted send stays
-- in the reviewable sending state rather than issuing an unconfirmed duplicate ticket.
create function public.talos_zoho_delivery(op text,args jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare item talos_ops.zoho_outbox; h talos_core.handoffs;
begin
  if op='claim' then
    select * into item from talos_ops.zoho_outbox where status='pending'
      order by handoff_id limit 1 for update skip locked;
    if not found then return null; end if;
    update talos_ops.zoho_outbox set status='sending',started_at=now() where handoff_id=item.handoff_id;
    select * into strict h from talos_core.handoffs where staff_id=item.handoff_id;
    return jsonb_build_object('reference',item.external_key,'kind',h.kind,'email',h.email,'summary',talos_ops.handoff_summary(h));
  elsif op='finish' then
    if args->>'status' is null or args->>'status' not in ('delivered','needs_review') then raise invalid_parameter_value; end if;
    if args->>'status'='delivered' and coalesce(args->>'remoteId','') !~ '^[0-9]{1,30}$' then raise invalid_parameter_value; end if;
    update talos_ops.zoho_outbox set status=args->>'status',remote_id=args->>'remoteId',completed_at=now()
      where external_key=(args->>'reference')::uuid and status='sending';
    if not found then raise serialization_failure; end if;
    return '{"ok":true}';
  end if;
  raise invalid_parameter_value;
end $$;
revoke all on function public.talos_zoho_delivery(text,jsonb) from public,anon,authenticated;
grant execute on function public.talos_zoho_delivery(text,jsonb) to service_role;
commit;
