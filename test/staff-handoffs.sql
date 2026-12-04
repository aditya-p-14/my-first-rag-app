begin;
insert into auth.users(id)
select ('00000000-0000-4000-8000-00000000000'||n)::uuid from generate_series(1,4) n;
insert into talos_ops.staff_profiles(user_id,role)
select ('00000000-0000-4000-8000-00000000000'||n)::uuid,r from unnest(array['admin','technician','sales','engineering']) with ordinality roles(r,n);
do $$
declare
  k jsonb := '{"sid":"session","rid":"11111111-ffff-4000-8000-111111111111","principal":"guest","network":"network","fingerprint":"one"}';
  data jsonb := '{"reply":{"version":1},"state":{"model":"T55","error":"fixture message","reportedChecks":["fixture check"],"completed":[{"index":0,"outcome":"persists","book":"private book"}],"evidence":["private id"]},"metrics":{},"charge":0,"handoff":{"kind":"support","consent":true,"crmConsent":true,"email":"support@example.org","attachment":{"type":"application/pdf","data":"fixture bytes"}}}';
  tech uuid:='00000000-0000-4000-8000-000000000002'; sales uuid:='00000000-0000-4000-8000-000000000003';
  row_id text; rows jsonb; job jsonb;
begin
  if has_function_privilege('authenticated','public.talos_staff_handoffs(uuid,text,jsonb)','execute') or
     has_function_privilege('service_role','public.talos_core_rpc_base(text,jsonb)','execute') or
     has_function_privilege('anon','public.talos_zoho_delivery(text,jsonb)','execute') then raise exception 'privilege leak'; end if;
  perform public.talos_core_rpc('begin',k);
  if public.talos_core_rpc('finish',k||data)->>'status' <> 'ok' then raise exception 'finish'; end if;
  if public.talos_core_rpc('begin',k)->>'status' <> 'replay' then raise exception 'replay'; end if;
  k := k||'{"sid":"session2","rid":"11111111-ffff-4000-8000-222222222222"}';
  data := jsonb_set(data,'{handoff}','{"kind":"lead","consent":true,"email":"sales@example.org"}');
  perform public.talos_core_rpc('begin',k);
  perform public.talos_core_rpc('finish',k||data);
  if (select count(*) from talos_ops.zoho_outbox) <> 1 then raise exception 'CRM opt-in/replay'; end if;
  rows:=public.talos_staff_handoffs(tech,'handoffs','{}');
  if jsonb_array_length(rows)<>1 or rows#>>'{0,kind}'<>'support' or rows::text like '%private%' or rows::text like '%fixture bytes%' then raise exception 'queue or summary leak %',rows; end if;
  row_id:=rows#>>'{0,id}';
  if jsonb_array_length(public.talos_staff_handoffs(tech,'handoffs',jsonb_build_object('before',row_id)))<>0 then raise exception 'pagination'; end if;
  if jsonb_array_length(public.talos_staff_handoffs('00000000-0000-4000-8000-000000000001','handoffs','{}'))<>2 then raise exception 'admin view'; end if;
  if public.talos_staff_handoffs(sales,'handoffs','{}')#>>'{0,kind}' <> 'lead' then raise exception 'sales queue'; end if;
  begin perform public.talos_staff_handoffs(sales,'handoff_attachment',jsonb_build_object('id',row_id)); raise exception 'cross-queue attachment'; exception when insufficient_privilege then null; end;
  begin perform public.talos_staff_handoffs(sales,'handoff_status',jsonb_build_object('id',row_id,'status','closed','previous','queued')); raise exception 'cross-queue write'; exception when insufficient_privilege then null; end;
  begin perform public.talos_staff_handoffs('00000000-0000-4000-8000-000000000004','handoffs','{}'); raise exception 'engineer access'; exception when insufficient_privilege then null; end;
  if public.talos_staff_handoffs(tech,'handoff_attachment',jsonb_build_object('id',row_id))->>'data' <> 'fixture bytes' then raise exception 'attachment wrong'; end if;
  perform public.talos_staff_handoffs(tech,'handoff_status',jsonb_build_object('id',row_id,'status','in_review','previous','queued'));
  perform public.talos_staff_handoffs(tech,'handoff_status',jsonb_build_object('id',row_id,'status','in_review','previous','queued'));
  begin perform public.talos_staff_handoffs(tech,'handoff_status',jsonb_build_object('id',row_id,'status','closed','previous','queued')); raise exception 'stale write'; exception when serialization_failure then null; end;
  if (select count(*) from talos_ops.audit_logs where actor_id=tech)<>2 then raise exception 'audit repeat'; end if;
  job:=public.talos_zoho_delivery('claim','{}');
  if job->>'kind'<>'support' or job::text like '%private%' or job::text like '%fixture bytes%' or public.talos_zoho_delivery('claim','{}') is not null then raise exception 'claim leak/duplicate'; end if;
  perform public.talos_zoho_delivery('finish',jsonb_build_object('reference',job->>'reference','status','delivered','remoteId','123'));
  if public.talos_staff_handoffs(tech,'handoffs','{}')#>>'{0,delivery}' <> 'delivered' then raise exception 'delivery visibility'; end if;
end $$;
rollback;
