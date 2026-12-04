-- Run after the Talos migration in a disposable Supabase or compatible test database.
begin;
insert into auth.users(id) values
 ('11111111-1111-4111-8111-111111111111'),
 ('22222222-2222-4222-8222-222222222222'),
 ('33333333-3333-4333-8333-333333333333');
insert into talos_ops.staff_profiles(user_id,role) values
 ('11111111-1111-4111-8111-111111111111','admin'),
 ('22222222-2222-4222-8222-222222222222','technician'),
 ('33333333-3333-4333-8333-333333333333','sales');

do $$
begin
  if has_function_privilege('authenticated','public.talos_staff_operation(uuid,text,jsonb)','execute')
    or has_function_privilege('anon','public.talos_preview_allowed()','execute')
    or has_schema_privilege('service_role','talos_ops','usage') then
    raise exception 'Unexpected direct database grant';
  end if;
end;
$$;

set local role service_role;
do $$
declare
  admin uuid := '11111111-1111-4111-8111-111111111111';
  technician uuid := '22222222-2222-4222-8222-222222222222';
  sales uuid := '33333333-3333-4333-8333-333333333333';
  item jsonb;
  args jsonb;
  note jsonb;
begin
  if public.talos_preview_allowed() then raise exception 'Preview must begin paused'; end if;
  item := public.talos_staff_operation(admin,'save','{"section":"emergency","version":0,"data":{"paused":false,"reason":"Test resume"}}');
  if not public.talos_preview_allowed() then raise exception 'Resume must persist'; end if;
  perform public.talos_staff_operation(admin,'save',jsonb_build_object('section','emergency','id',item->'id','version',1,'data','{"paused":true,"reason":"Test pause"}'::jsonb));
  if public.talos_preview_allowed() then raise exception 'Pause must persist'; end if;
  begin
    perform public.talos_staff_operation(technician,'list','{"section":"emergency"}');
    raise exception 'Technician could read emergency state';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.talos_staff_operation(technician,'save','{"section":"knowledge","version":0,"data":{"access":"public candidate","status":"approved"}}');
    raise exception 'Technician could approve public candidate';
  exception when insufficient_privilege then null;
  end;

  item := public.talos_staff_operation(technician,'save','{"section":"conversations","version":0,"data":{"title":"Test","queue":"support","status":"flagged"}}');
  if jsonb_array_length(public.talos_staff_operation(sales,'list','{"section":"conversations"}')) <> 0 then
    raise exception 'Sales could read support records';
  end if;
  begin
    perform public.talos_staff_operation(sales,'save',jsonb_build_object('section','conversations','id',item->'id','version',1,'data','{"queue":"sales"}'::jsonb));
    raise exception 'Sales could update support records';
  exception when insufficient_privilege then null;
  end;
  note := public.talos_staff_operation(technician,'list','{"section":"notifications"}')->0;
  if note->'data'->>'status' is distinct from 'open' then raise exception 'Flagged support review must create alert'; end if;
  perform public.talos_staff_operation(technician,'save',jsonb_build_object('section','notifications','id',note->'id','version',1,'data',note->'data'||'{"status":"acknowledged"}'::jsonb));
  if jsonb_array_length(public.talos_staff_operation(sales,'metrics','{}')) <> 0 then
    raise exception 'Sales metrics include support records';
  end if;

  item := public.talos_staff_operation(admin,'save','{"section":"models","version":0,"data":{"title":"First draft"}}');
  args := jsonb_build_object('section','models','id',item->'id','version',1,'data','{"title":"Second draft"}'::jsonb);
  perform public.talos_staff_operation(admin,'save',args);
  begin
    perform public.talos_staff_operation(admin,'save',args);
    raise exception 'Stale update was accepted';
  exception when serialization_failure then null;
  end;
  if jsonb_array_length(public.talos_staff_operation(admin,'history',args)) <> 2 then raise exception 'Model history incomplete'; end if;
  if jsonb_array_length(public.talos_staff_operation(admin,'security','{}')->'audit') <> 6 then raise exception 'Audit activity incomplete'; end if;
  perform public.talos_staff_operation(admin,'staff',jsonb_build_object('user',technician,'role','technician','active',false));
  begin
    perform public.talos_staff_operation(technician,'bootstrap','{}');
    raise exception 'Inactive staff could bootstrap';
  exception when insufficient_privilege then null;
  end;
end;
$$;
rollback;
