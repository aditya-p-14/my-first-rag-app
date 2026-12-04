-- Isolated fixture database only. Changes roll back.
begin;
do $$
declare
  k jsonb:='{"sid":"first","principal":"guest","network":"test","rid":"ab583fe1-53db-4756-b4ef-6bf829100901","fingerprint":"one"}';
  k2 jsonb:=k||'{"sid":"second","rid":"ab583fe1-53db-4756-b4ef-6bf829100902"}'; result jsonb;
begin
  if has_function_privilege('anon','public.talos_core_rpc(text,jsonb)','execute') or
    has_function_privilege('authenticated','public.talos_core_rpc(text,jsonb)','execute') then raise exception 'role leak'; end if;
  perform public.talos_core_rpc('config','{"cap":100,"enabled":true}');
  result:=public.talos_core_rpc('begin',k);
  if result->>'status' is distinct from 'ok' then raise exception 'begin %',result; end if;
  if public.talos_core_rpc('begin',k)->>'status' is distinct from 'pending' then raise exception 'missing lease'; end if;
  if public.talos_core_rpc('reserve',k||'{"amount":80}')->>'ok' is distinct from 'true' then raise exception 'reserve'; end if;
  perform public.talos_core_rpc('begin',k2);
  if public.talos_core_rpc('reserve',k2||'{"amount":21}')->>'ok' is distinct from 'false' then raise exception 'over cap'; end if;
  perform public.talos_core_rpc('finish',k||'{"state":{},"reply":{"version":1},"charge":20,"metrics":{}}');
  if public.talos_core_rpc('begin',k)->>'status' is distinct from 'replay' then raise exception 'no replay'; end if;
  if public.talos_core_rpc('begin',k||'{"principal":"other"}')->>'status' is distinct from 'denied' then raise exception 'identity leak'; end if;
  if public.talos_core_rpc('reserve',k2||'{"amount":80}')->>'ok' is distinct from 'true' then raise exception 'reconciliation'; end if;
  perform public.talos_core_rpc('finish',k2||'{"state":{},"reply":{"version":1},"charge":null,"metrics":{}}');
  result:=public.talos_core_rpc('admin','{}');
  if result->>'committedMicros' is distinct from '100' or result->>'confirmedMicros' is distinct from '20' or jsonb_array_length(result->'alerts')<>3 then raise exception 'admin accounting %',result; end if;
end $$;
rollback;
begin;
do $$
declare k jsonb:='{"sid":"lease","principal":"guest","rid":"4c3301d5-d59c-4d9a-950b-d3b89cf40287","fingerprint":"fixture","network":"test"}'; r jsonb;
begin
  perform public.talos_core_rpc('config','{"cap":100,"enabled":true}');
  perform public.talos_core_rpc('begin',k);
  perform public.talos_core_rpc('reserve',k||'{"amount":40}');
  update talos_core.sessions set expires=now()-interval '1 second' where sid='lease';
  r:=public.talos_core_rpc('begin',k);
  if r->>'held' is distinct from '40' or r->>'modelEnabled' is distinct from 'false' then raise exception 'ambiguous retry %',r; end if;
  perform public.talos_core_rpc('finish',k||'{"state":{},"reply":{"version":1},"charge":null,"metrics":{}}');
  if jsonb_array_length(public.talos_core_rpc('resume',k||'{"principal":"other"}'))<>0 then raise exception 'resume identity leak'; end if;
  perform public.talos_core_rpc('tool','{"id":"model_selection","enabled":false}');
  perform public.talos_core_rpc('metric','{"kind":"owner_hybrid","ms":3,"hits":2}');
  perform public.talos_core_rpc('metric','{"kind":"owner_hybrid","ms":5,"hits":1}');
  if (select details->>'count' from talos_core.events where kind='owner_hybrid') is distinct from '2' then raise exception 'missing metrics'; end if;
end $$;
rollback;
