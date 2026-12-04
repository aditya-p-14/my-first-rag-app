begin;
create schema if not exists talos_core;
revoke all on schema talos_core from public,anon,authenticated;
create table talos_core.config (
  singleton boolean primary key default true check(singleton),
  cap bigint not null default 25000000 check(cap between 0 and 100000000),
  controls jsonb not null default '{}', model_enabled boolean not null default false
);
insert into talos_core.config default values;
create table talos_core.sessions (
  sid text primary key, principal text not null, state jsonb not null default '{}',
  active uuid, expires timestamptz, updated timestamptz not null default now()
);
create table talos_core.turns (
  sid text references talos_core.sessions on delete cascade, rid uuid, fingerprint text not null,
  principal text not null, network text not null, created timestamptz not null default now(),
  question text, reply jsonb, metrics jsonb, reserved bigint not null default 0,
  charged bigint, feedback smallint check(feedback in (-1,1)), primary key(sid,rid)
);
create index turns_session_created on talos_core.turns(sid,created);
create index turns_network on talos_core.turns(network,created);
create index turns_principal on talos_core.turns(principal,created);
create index turns_created on talos_core.turns(created);
create table talos_core.events (
  id bigint generated always as identity primary key, created timestamptz not null default now(),
  kind text not null, details jsonb not null, dedupe text unique
);
create table talos_core.handoffs (
  sid text references talos_core.sessions on delete cascade, rid uuid, kind text not null,
  status text not null default 'queued' check(status in ('queued','in_review','closed')),
  email text not null, context jsonb not null, attachment jsonb,
  created timestamptz not null default now(), primary key(sid,rid)
);
-- One short database transaction per operation. No locks span a provider request.
create function public.talos_core_rpc(op text, args jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,talos_core as $$
declare
  s sessions; t turns; cfg config; k text:=args->>'sid'; who text:=args->>'principal';
  r uuid:=(args->>'rid')::uuid; used bigint; amount bigint; cutoff timestamptz:=date_trunc('month',now() at time zone 'UTC') at time zone 'UTC';
begin
  select * into strict cfg from config where singleton for update;
  if op='metric' then
    insert into events(kind,details,dedupe) values(args->>'kind',jsonb_build_object('count',1,'totalMs',coalesce((args->>'ms')::bigint,0),'hits',coalesce((args->>'hits')::bigint,0)),
      (now() at time zone 'UTC')::date::text||':'||(args->>'kind'))
    on conflict(dedupe) do update set details=jsonb_build_object('count',(events.details->>'count')::bigint+1,
      'totalMs',(events.details->>'totalMs')::bigint+(excluded.details->>'totalMs')::bigint,
      'hits',(events.details->>'hits')::bigint+(excluded.details->>'hits')::bigint);
    return '{"ok":true}';
  end if;
  if op='tool' then
    update config set controls=jsonb_set(controls,array[args->>'id'],args->'enabled',true);
    insert into events(kind,details) values('tool_control',args);
    return '{"ok":true}';
  end if;
  if op='config' then
    insert into events(kind,details) values('configuration',args - 'actor' || jsonb_build_object('actor',args->>'actor'));
    update config set cap=(args->>'cap')::bigint, model_enabled=(args->>'enabled')::boolean;
    return '{"ok":true}';
  end if;
  if op in ('admin','reserve') then
    select coalesce(sum(coalesce(charged,reserved)),0) into used from turns where created>=cutoff;
  end if;
  if op='admin' then
    return jsonb_build_object('month',cutoff,'committedMicros',used,'capMicros',cfg.cap,
      'controls',cfg.controls,'modelEnabled',cfg.model_enabled,
      'events',(select coalesce(jsonb_agg(to_jsonb(q)),'[]') from (select created,kind,details from events order by id desc limit 100) q),
      'confirmedMicros',(select coalesce(sum(charged),0) from turns where created>=cutoff),
      'alerts',(select coalesce(jsonb_agg(v),'[]') from unnest(array[50,80,100]) v where used*100>=cfg.cap*v),
      'turns',(select coalesce(jsonb_agg(to_jsonb(q)),'[]') from
        (select created,question,reply->>'content' as answer,reply->>'intent' as intent,metrics,charged,reserved,feedback from turns order by created desc limit 100) q),
      'handoffs',(select coalesce(jsonb_agg(to_jsonb(q)),'[]') from (select sid,rid,kind,status,email,context,created,(attachment is not null) as has_attachment from handoffs order by created desc limit 100) q));
  end if;
  if op='resume' then
    return (select coalesce(jsonb_agg(to_jsonb(q) order by q.created),'[]') from
      (select question,reply,rid,created from turns where sid=k and principal=who and reply is not null order by created desc limit 20) q);
  end if;
  if op='evaluation' then
    insert into events(kind,details) values('retrieval_evaluation',args);
    return '{"ok":true}';
  end if;
  if op='review' then
    update handoffs set status=args->>'status' where sid=k and rid=r and status is distinct from args->>'status';
    if found then insert into events(kind,details) values('handoff_review',args-'sid'); end if;
    return jsonb_build_object('ok',exists(select 1 from handoffs where sid=k and rid=r));
  end if;
  if op='attachment' then
    return (select jsonb_build_object('attachment',attachment) from handoffs where sid=k and rid=r);
  end if;
  if op='begin' then
    if exists(select 1 from sessions where sid=k and principal<>who) then return '{"status":"denied"}'; end if;
    select * into t from turns where sid=k and rid=r;
    if found then
      if t.fingerprint<>args->>'fingerprint' then return '{"status":"conflict"}'; end if;
      if t.reply is not null then return jsonb_build_object('status','replay','reply',t.reply); end if;
      select * into strict s from sessions where sid=k;
      if s.active=r and s.expires<=now() then
        update sessions set expires=now()+interval '90 seconds' where sid=k;
        return jsonb_build_object('status','ok','state',s.state,'controls',cfg.controls,'modelEnabled',cfg.model_enabled and t.reserved=0,'held',t.reserved);
      end if;
      if s.active is distinct from r then return '{"status":"conflict"}'; end if;
      return '{"status":"pending"}';
    end if;
    if (select count(*) from turns where network=args->>'network' and created>now()-interval '1 minute')>=30
      or (select count(*) from turns where principal=who and created>now()-interval '1 day')>=250
      or (select count(*) from turns where sid=k and created>now()-interval '1 day')>=100 then return '{"status":"limited"}'; end if;
    insert into sessions(sid,principal) values(k,who) on conflict do nothing;
    select * into strict s from sessions where sid=k;
    if args->>'form' is not null and cfg.controls->>(case when args->>'form'='lead' then 'sales_capture' else 'support_capture' end)='false' then return '{"status":"conflict"}'; end if;
    if args->>'form' is not null and not coalesce((s.state->'offered') ? (args->>'form'), false) then return '{"status":"conflict"}'; end if;
    if args ? 'diagnosticKey' and (s.state#>>'{activeStep,key}') is distinct from args->>'diagnosticKey' then return '{"status":"conflict"}'; end if;
    if s.expires>now() then return '{"status":"pending"}'; end if;
    update sessions set active=r,expires=now()+interval '90 seconds' where sid=k;
    insert into turns(sid,rid,principal,network,fingerprint,question) values(k,r,who,args->>'network',args->>'fingerprint',args->>'question');
    return jsonb_build_object('status','ok','state',s.state,'controls',cfg.controls,'modelEnabled',cfg.model_enabled);
  end if;
  select * into strict s from sessions where sid=k and principal=who;
  if op='feedback' then
    update turns set feedback=(args->>'value')::smallint where sid=k and rid=r and reply is not null;
    return jsonb_build_object('ok',found);
  end if;
  if s.active is distinct from r or s.expires<=now() then return '{"status":"conflict"}'; end if;
  select * into strict t from turns where sid=k and rid=r;
  if op='reserve' then
    amount:=(args->>'amount')::bigint;
    if not cfg.model_enabled or cfg.controls->>'model_selection'='false' or amount<=0 or t.reserved>0 or t.created<cutoff or used+amount>cfg.cap then return '{"ok":false}'; end if;
    update turns set reserved=amount where sid=k and rid=r;
    insert into events(kind,details,dedupe)
    select 'budget_threshold',jsonb_build_object('percent',v,'month',cutoff),cutoff::text||':'||v
    from unnest(array[50,80,100]) v where (used+amount)*100>=cfg.cap*v on conflict(dedupe) do nothing;
    return '{"ok":true}';
  elsif op='finish' then
    amount:=(args->>'charge')::bigint;
    if amount<0 then raise exception 'Invalid charge'; end if;
    if (args#>>'{metrics,safety}')::boolean then
      insert into events(kind,details) values('safety_escalation',jsonb_build_object('rid',r));
    end if;
    update turns set charged=amount, metrics=args->'metrics',reply=args->'reply' where sid=k and rid=r;
    update sessions set active=null,expires=null,state=args->'state',updated=now() where sid=k;
    if args ? 'handoff' then
      insert into handoffs(sid,rid,kind,email,context,attachment) values(k,r,args#>>'{handoff,kind}',args#>>'{handoff,email}',args->'state',args#>'{handoff,attachment}');
    end if;
    return '{"status":"ok"}';
  end if;
  raise exception 'Unknown operation';
end $$;
revoke all on function public.talos_core_rpc(text,jsonb) from public,anon,authenticated;
grant execute on function public.talos_core_rpc(text,jsonb) to service_role;
commit;
