begin;
create table auth.mfa_factors(user_id uuid, factor_type text, status text);
insert into auth.users(id) values ('10000000-0000-4000-8000-000000000001'), ('10000000-0000-4000-8000-000000000002');
insert into agras_private.customer_corpus(owner_id) values ('10000000-0000-4000-8000-000000000001');
insert into auth.mfa_factors values ('10000000-0000-4000-8000-000000000002','totp','verified');
do $$
declare
  owner uuid := '10000000-0000-4000-8000-000000000001';
  other uuid := '10000000-0000-4000-8000-000000000002';
begin
  if has_function_privilege('authenticated','public.talos_first_staff(uuid,boolean)','execute')
    or has_function_privilege('anon','public.talos_first_staff(uuid,boolean)','execute')
    or public.talos_first_staff(owner,false) then
    raise exception 'Direct access or owner access without MFA';
  end if;
  begin
    perform public.talos_first_staff(other,true);
    raise exception 'Non-owner created staff account';
  exception when insufficient_privilege then null;
  end;
  insert into auth.mfa_factors values (owner,'totp','verified');
  if not public.talos_first_staff(owner,false) or exists (select from talos_ops.staff_profiles) then
    raise exception 'Owner eligibility check failed or changed staff membership';
  end if;
  perform public.talos_first_staff(owner,true);
  if public.talos_first_staff(owner,false)
    or not exists (select from talos_ops.staff_profiles where user_id=owner and active and role='admin')
    or not exists (select from talos_ops.audit_logs where actor_id=owner and action='first_staff:admin') then
    raise exception 'First owner grant or audit failed';
  end if;
  delete from talos_ops.staff_profiles where user_id=owner;
  if public.talos_first_staff(owner,false) then raise exception 'Setup reopened after deletion'; end if;
end;
$$;
rollback;
