-- Additive operational tables. Never read or publish owner-only Agras evidence.
begin;
create schema talos_ops;
revoke all on schema talos_ops from public, anon, authenticated, service_role;

create table talos_ops.staff_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('admin','technician','sales','engineering')),
  active boolean not null default true
);
create table talos_ops.entries (
  id uuid primary key default gen_random_uuid(),
  section text not null check (section in ('conversations','knowledge','models','tools','costs','evaluation','crm','settings','notifications','emergency')),
  data jsonb not null check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 16000),
  version integer not null default 1 check (version > 0),
  updated_at timestamptz not null default now()
);
create index talos_entries_section_page on talos_ops.entries(section,id desc);
create unique index talos_one_emergency_control on talos_ops.entries(section) where section = 'emergency';
create unique index talos_one_policy_per_tool on talos_ops.entries((data->>'name')) where section = 'tools';

create table talos_ops.revisions (
  entry_id uuid not null references talos_ops.entries(id),
  version integer not null,
  data jsonb not null,
  updated_at timestamptz not null,
  primary key (entry_id,version)
);
create table talos_ops.audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid not null,
  action text not null,
  section text,
  target_id uuid,
  created_at timestamptz not null default now()
);
alter table talos_ops.staff_profiles enable row level security;
alter table talos_ops.entries enable row level security;
alter table talos_ops.revisions enable row level security;
alter table talos_ops.audit_logs enable row level security;

-- Called exclusively by the trusted Vercel API after Supabase verification and MFA.
create function public.talos_staff_operation(actor uuid, op text, args jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  role_name text;
  section_name text := args->>'section';
  entry_id uuid := (args->>'id')::uuid;
  payload jsonb := args->'data';
  current_entry talos_ops.entries;
  result jsonb;
  recipient text;
  queue text;
  target uuid;
begin
  select role into role_name from talos_ops.staff_profiles
    where user_id = actor and active for share;
  if role_name is null then raise insufficient_privilege; end if;

  if op = 'bootstrap' then
    return jsonb_build_object('role',role_name,'user',actor);
  end if;

  if op = 'metrics' then
    queue := case role_name when 'technician' then 'support' else role_name end;
    return (select coalesce(jsonb_agg(to_jsonb(m) order by m.section,m.status),'[]') from (
      select section, coalesce(data->>'status','recorded') as status, count(*) as total
      from talos_ops.entries
      where (section in ('conversations','crm','notifications') and (role_name='admin' or data->>'queue'=queue))
         or (section='knowledge' and role_name in ('admin','technician'))
         or (section='evaluation' and role_name in ('admin','engineering'))
      group by section,coalesce(data->>'status','recorded')
    ) m);
  end if;

  if op = 'security' then
    if role_name <> 'admin' then raise insufficient_privilege; end if;
    return jsonb_build_object(
      'staff',(select coalesce(jsonb_agg(to_jsonb(s)),'[]') from
        (select user_id,role,active from talos_ops.staff_profiles order by user_id limit 100) s),
      'audit',(select coalesce(jsonb_agg(to_jsonb(a) order by a.id desc),'[]') from
        (select * from talos_ops.audit_logs order by id desc limit 100) a));
  end if;

  if op = 'staff' then
    if role_name <> 'admin' then raise insufficient_privilege; end if;
    target := (args->>'user')::uuid;
    if target is null or target = actor or not exists(
      select 1 from auth.users where id = target and not coalesce(is_anonymous,false)
    ) then raise invalid_parameter_value; end if;
    insert into talos_ops.staff_profiles(user_id,role,active)
      values (target,args->>'role',(args->>'active')::boolean)
      on conflict (user_id) do update set role=excluded.role,active=excluded.active;
    insert into talos_ops.audit_logs(actor_id,action,section,target_id)
      values(actor,'membership:'||(args->>'role')||':'||(args->>'active'),'security',target);
    return jsonb_build_object('ok',true);
  end if;

  if section_name is null or section_name not in (
    'conversations','knowledge','models','tools','costs','evaluation','crm','settings','notifications','emergency'
  ) then raise invalid_parameter_value; end if;
  if role_name <> 'admin' and not (
    (section_name in ('conversations','notifications'))
    or (role_name = 'technician' and section_name in ('knowledge','crm'))
    or (role_name = 'sales' and section_name = 'crm')
    or (role_name = 'engineering' and section_name in ('models','tools','evaluation'))
  ) then raise insufficient_privilege; end if;

  queue := case role_name when 'technician' then 'support' else role_name end;
  if op = 'list' then
    return (
      select coalesce(jsonb_agg(to_jsonb(e) order by e.id desc),'[]')
      from (
        select * from talos_ops.entries
        where section = section_name and ((args->>'before') is null or id < (args->>'before')::uuid)
          and (role_name = 'admin' or section_name not in ('conversations','crm','notifications') or data->>'queue' = queue)
        order by id desc limit 50
      ) e
    );
  end if;

  if entry_id is not null then
    select * into current_entry from talos_ops.entries where id = entry_id and section = section_name for update;
    if not found or (role_name <> 'admin' and section_name in ('conversations','crm','notifications')
      and current_entry.data->>'queue' is distinct from queue) then raise insufficient_privilege; end if;
  end if;

  if op = 'history' then
    if entry_id is null or section_name <> 'models' then raise insufficient_privilege; end if;
    return (select coalesce(jsonb_agg(to_jsonb(r) order by r.version desc),'[]') from (
      select version,data,updated_at from talos_ops.revisions where revisions.entry_id = current_entry.id order by version desc limit 30
    ) r);
  end if;

  if op <> 'save' or jsonb_typeof(payload) is distinct from 'object' then raise invalid_parameter_value; end if;
  if role_name <> 'admin' and (
    section_name in ('models','tools','costs','settings','emergency')
    or (section_name in ('conversations','crm','notifications') and payload->>'queue' is distinct from queue)
    or (section_name = 'knowledge' and payload->>'access' = 'public candidate' and payload->>'status' = 'approved')
  ) then raise insufficient_privilege; end if;
  if section_name = 'notifications' and role_name <> 'admin' and (
    entry_id is null or payload->>'status' is distinct from 'acknowledged'
    or (payload - 'status') is distinct from (current_entry.data - 'status')
  ) then raise insufficient_privilege; end if;
  -- Queue ownership is immutable to avoid disclosing content through reassignment.
  if entry_id is not null and section_name in ('conversations','crm','notifications')
    and payload->>'queue' is distinct from current_entry.data->>'queue' then raise invalid_parameter_value; end if;

  if entry_id is null then
    if (args->>'version')::integer is distinct from 0 then raise serialization_failure; end if;
    insert into talos_ops.entries(section,data) values(section_name,payload) returning to_jsonb(entries.*) into result;
  else
    if current_entry.version is distinct from (args->>'version')::integer then raise serialization_failure; end if;
    update talos_ops.entries set data=payload,version=version+1,updated_at=now() where id=entry_id returning to_jsonb(entries.*) into result;
  end if;
  entry_id := (result->>'id')::uuid;
  if section_name = 'models' then
    insert into talos_ops.revisions values(entry_id,(result->>'version')::integer,payload,now());
  end if;
  insert into talos_ops.audit_logs(actor_id,action,section,target_id)
    values(actor,case when current_entry.id is null then 'create' else 'update' end,section_name,entry_id);

  if section_name in ('conversations','crm') and payload->>'status' in ('flagged','escalated','qualified')
    and payload->>'status' is distinct from current_entry.data->>'status' then
    recipient := case when payload->>'status' = 'flagged' then 'support' else payload->>'queue' end;
    insert into talos_ops.entries(section,data) values('notifications',
      jsonb_build_object('title','Review '||section_name||' record','queue',recipient,'status','open','notes',entry_id::text));
  end if;
  return result;
exception
  when foreign_key_violation or check_violation or invalid_text_representation then raise invalid_parameter_value;
end;
$$;
revoke all on function public.talos_staff_operation(uuid,text,jsonb) from public, anon, authenticated;
grant execute on function public.talos_staff_operation(uuid,text,jsonb) to service_role;

create function public.talos_preview_allowed() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select data->'paused' = 'false'::jsonb from talos_ops.entries
    where section = 'emergency'),false);
$$;
revoke all on function public.talos_preview_allowed() from public, anon, authenticated;
grant execute on function public.talos_preview_allowed() to service_role;
commit;
