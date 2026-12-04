create function public.talos_first_staff(actor uuid, activate boolean)
returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select from agras_private.customer_corpus where owner_id = actor)
    or not exists (select from auth.mfa_factors where user_id = actor and factor_type = 'totp' and status = 'verified') then
    if activate then raise insufficient_privilege; end if;
    return false;
  end if;

  if activate then
    lock table talos_ops.staff_profiles in share row exclusive mode;
  end if;

  if exists (select from talos_ops.staff_profiles)
    or exists (select from talos_ops.audit_logs where action = 'first_staff:admin') then
    if activate then raise insufficient_privilege; end if;
    return false;
  end if;

  if activate then
    insert into talos_ops.staff_profiles(user_id,role,active) values (actor,'admin',true);
    insert into talos_ops.audit_logs(actor_id,action,section,target_id)
      values (actor,'first_staff:admin','security',actor);
  end if;
  return true;
end;
$$;

revoke all on function public.talos_first_staff(uuid,boolean) from public,anon,authenticated;
grant execute on function public.talos_first_staff(uuid,boolean) to service_role;
