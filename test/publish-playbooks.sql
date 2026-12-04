begin;
insert into auth.users(id) select ('11110000-0000-4000-8000-00000000000'||n)::uuid from generate_series(1,3) n;
insert into talos_ops.staff_profiles(user_id,role) select ('11110000-0000-4000-8000-00000000000'||n)::uuid,r from unnest(array['admin','technician','sales']) with ordinality roles(r,n);
do $$
declare
  a uuid:='11110000-0000-4000-8000-000000000001'; t uuid:='11110000-0000-4000-8000-000000000002';
  s uuid:='11110000-0000-4000-8000-000000000003';
  id1 uuid:='22220000-0000-4000-8000-000000000001';
  fixture jsonb:='{"model":"T55","firmware":"all","error":"fixture display warning","title":"Fixture source","aliases":["display fixture code","DISP-55"],"url":"https://talosdrones.com/pages/fixture","steps":[{"text":"Fixture text.","firstPage":1,"lastPage":2}]}';
  publish jsonb; k jsonb:='{"sid":"publish-session","principal":"guest","rid":"11112222-ffff-4000-8000-111111111111","network":"test","fingerprint":"test"}'; result jsonb;
begin
  publish:=jsonb_build_object('id',id1,'revision',0,'reviewed',true,'body',fixture);
  if has_function_privilege('anon','public.talos_staff_playbooks(uuid,text,jsonb)','execute') or
     has_function_privilege('service_role','public.talos_core_rpc_handoffs(text,jsonb)','execute') then raise exception 'privilege leak'; end if;
  begin perform public.talos_staff_playbooks(t,'publish_playbook',publish);raise exception 'tech published';exception when insufficient_privilege then null;end;
  begin perform public.talos_staff_playbooks(s,'playbooks','{}');raise exception 'sales read';exception when insufficient_privilege then null;end;
  begin perform public.talos_staff_playbooks(a,'publish_playbook',publish-'reviewed');raise exception 'no review';exception when invalid_parameter_value then null;end;
  if talos_ops.valid_public_playbook(fixture||'{"aliases":["warning"]}') or talos_ops.valid_public_playbook(fixture||'{"notes":"private"}') or
     talos_ops.valid_public_playbook(fixture||'{"steps":[{"text":"x","firstPage":9,"lastPage":1}]}') or
     talos_ops.valid_public_playbook(fixture||'{"url":"https://talosdrones.com.example.org/file"}') then raise exception 'invalid fields allowed';end if;
  perform public.talos_staff_playbooks(a,'publish_playbook',publish);
  begin perform public.talos_staff_playbooks(a,'publish_playbook',publish||'{"id":"22220000-0000-4000-8000-000000000002"}');raise exception 'ambiguous publish';exception when unique_violation then null;end;
  begin perform public.talos_staff_playbooks(a,'publish_playbook',publish);raise exception 'stale update';exception when serialization_failure then null;end;
  result:=public.talos_core_rpc('begin',k);
  if result#>>'{publishedBooks,0,id}' is distinct from ('staff-'||id1||'-v1') or result#>>'{publishedBooks,0,aliases,1}' is distinct from 'DISP-55' or result#>>'{publishedBooks,0,steps,0,lastPage}' is distinct from '2'
     or (result#>'{publishedBooks,0}') ?| array['actor','notes','body','reviewed_at'] then raise exception 'begin leak or missing published instructions %',result;end if;
  perform public.talos_core_rpc('finish',k||'{"state":{},"reply":{},"metrics":{},"charge":0}');
  perform public.talos_staff_playbooks(a,'revoke_playbook',publish||'{"revision":1}');
  k:=k||'{"rid":"11112222-ffff-4000-8000-222222222222"}';
  result:=public.talos_core_rpc('begin',k);
  if result->'publishedBooks' is distinct from '[]'::jsonb then raise exception 'revoked content matched';end if;
  perform public.talos_core_rpc('finish',k||'{"state":{},"reply":{},"metrics":{},"charge":0}');
  perform public.talos_staff_playbooks(a,'publish_playbook',publish||'{"revision":2}');
  perform public.talos_core_rpc('tool','{"id":"playbook_lookup","enabled":false}');
  k:=k||'{"rid":"11112222-ffff-4000-8000-333333333333"}';
  if public.talos_core_rpc('begin',k) ? 'publishedBooks' then raise exception 'disabled lookup returned data';end if;
  result:=public.talos_staff_playbooks(t,'playbook_history',jsonb_build_object('id',id1));
  if jsonb_array_length(result)<>3 or result#>>'{0,revision}'<>'3' or result#>>'{1,enabled}'<>'false' then raise exception 'history incorrect';end if;
  if (select count(*) from talos_ops.audit_logs where actor_id=a and target_id=id1)<>3 then raise exception 'missing audit';end if;
end $$;
rollback;
