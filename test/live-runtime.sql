begin;
insert into auth.users(id) values('12000000-0000-4000-8000-000000000001'),('12000000-0000-4000-8000-000000000002');
insert into talos_ops.staff_profiles values('12000000-0000-4000-8000-000000000001','admin',true),('12000000-0000-4000-8000-000000000002','technician',true);
set local role service_role;
do $$
declare a uuid:='12000000-0000-4000-8000-000000000001'; other uuid:='12000000-0000-4000-8000-000000000002'; current jsonb; command jsonb; turn jsonb;
begin
  if has_function_privilege('anon','public.talos_staff_runtime(uuid,text,jsonb)','execute')
    or has_function_privilege('authenticated','public.talos_chat_begin(jsonb)','execute') then raise exception 'Public access';end if;
  begin perform public.talos_staff_runtime(other,'runtime','{}');raise exception 'Technician saw global runtime data';exception when insufficient_privilege then null;end;
  current:=public.talos_staff_runtime(a,'runtime','{}');
  if current ? 'handoffs' then raise exception 'Handoff contacts unnecessarily exposed';end if;
  command:=jsonb_build_object('version',current->'version','capMicros',1000000,'modelEnabled',false,'reason','Pause fixture',
    'controls','{"assistant_paused":true,"model_selection":false,"playbook_lookup":false,"sales_capture":false,"support_capture":false}'::jsonb);
  perform public.talos_staff_runtime(a,'save_runtime',command);
  begin perform public.talos_staff_runtime(a,'save_runtime',command);raise exception 'Stale settings accepted';exception when serialization_failure then null;end;
  turn:='{"sid":"paused-fixture","principal":"fixture","network":"fixture","rid":"ab583fe1-53db-4756-b4ef-6bf829100911","fingerprint":"fixture"}';
  if public.talos_chat_begin(turn)->>'status'<>'paused' then raise exception 'Pause ignored';end if;
  current:=public.talos_staff_runtime(a,'runtime','{}');
  if jsonb_array_length(current->'history')<>1 or current#>>'{history,0,before_value,capMicros}'<>'25000000' then raise exception 'Missing rollback snapshot';end if;
  command:=command||jsonb_build_object('version',current->'version','controls',command->'controls'||'{"assistant_paused":false}');
  perform public.talos_staff_runtime(a,'save_runtime',command);
  current:=public.talos_chat_begin(turn);
  if current->>'status'<>'ok' or current#>>'{controls,playbook_lookup}'<>'false' then raise exception 'Runtime controls not passed to chatbot';end if;
  perform public.talos_core_rpc('finish',turn||'{"state":{},"reply":{"version":1},"charge":0,"metrics":{}}');
end $$;
reset role;
do $$begin if (select count(*) from talos_core.turns where sid='paused-fixture')<>1 then raise exception 'Paused request created turn';end if;end $$;
rollback;
