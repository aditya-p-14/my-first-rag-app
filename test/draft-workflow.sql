begin;
insert into auth.users(id) values('13000000-0000-4000-8000-000000000001'),('13000000-0000-4000-8000-000000000002');
insert into talos_ops.staff_profiles values('13000000-0000-4000-8000-000000000001','admin',true),('13000000-0000-4000-8000-000000000002','technician',true);
set local role service_role;
do $$
declare a uuid:='13000000-0000-4000-8000-000000000001'; t uuid:='13000000-0000-4000-8000-000000000002'; id uuid:=gen_random_uuid(); result jsonb; published jsonb; command jsonb;
  body jsonb:='{"model":"T55","firmware":"all","error":"fixture display warning","title":"Fixture source","aliases":[],"url":"https://talosdrones.com/pages/fixture","steps":[{"text":"Fixture text.","firstPage":1,"lastPage":2}]}';
begin
  if has_function_privilege('authenticated','public.talos_staff_draft_workflow(uuid,text,jsonb)','execute') then raise exception 'Direct draft access';end if;
  perform public.talos_staff_draft_workflow(t,'save_playbook_draft',jsonb_build_object('id',id,'version',0,'body',body));
  command:=jsonb_build_object('id',id,'version',1,'revision',0,'reviewed',true,'body',body);
  begin perform public.talos_staff_draft_workflow(t,'publish_draft',command);raise exception 'Technician published';exception when insufficient_privilege then null;end;
  published:=public.talos_staff_draft_workflow(a,'publish_draft',command);
  result:=public.talos_staff_draft_workflow(t,'playbook_drafts','{}');
  if result#>>'{0,published_id}'<>published->>'id' or result#>>'{0,version}'<>'2' then raise exception 'Publication link missing';end if;
  begin perform public.talos_staff_draft_workflow(a,'publish_draft',command);raise exception 'Duplicate stale publish';exception when serialization_failure then null;end;
  command:=command||'{"version":2,"revision":1}';
  result:=public.talos_staff_draft_workflow(a,'publish_draft',command);
  if result->>'id'<>published->>'id' or result->>'revision'<>'2' then raise exception 'Draft created duplicate publication';end if;
  perform public.talos_staff_draft_workflow(t,'archive_playbook_draft',jsonb_build_object('id',id,'version',3,'archived',true));
  if public.talos_staff_draft_workflow(t,'playbook_drafts','{}')<>'[]' or jsonb_array_length(public.talos_staff_draft_workflow(t,'playbook_drafts','{"archived":true}'))<>1 then raise exception 'Archive visibility incorrect';end if;
  begin perform public.talos_staff_draft_workflow(t,'save_playbook_draft',jsonb_build_object('id',id,'version',4,'body',body));raise exception 'Archived draft edited';exception when invalid_parameter_value then null;end;
  if jsonb_array_length(public.talos_staff_playbooks(a,'playbooks','{}'))<>1 then raise exception 'Archiving deleted publication';end if;
  perform public.talos_staff_draft_workflow(t,'archive_playbook_draft',jsonb_build_object('id',id,'version',4,'archived',false));
  if jsonb_array_length(public.talos_staff_draft_workflow(t,'playbook_drafts','{}'))<>1 then raise exception 'Restore failed';end if;
end $$;
rollback;
