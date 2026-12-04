begin;
grant select on public.agras_documents, public.agras_passages to authenticated;
insert into agras_private.customer_corpus (owner_id)
values ('10000000-0000-4000-8000-000000000001');
insert into public.agras_documents (owner_id, doc_id, revision) values
  ('10000000-0000-4000-8000-000000000001', 'a', 'current'),
  ('10000000-0000-4000-8000-000000000001', 'b', 'current'),
  ('10000000-0000-4000-8000-000000000002', 'outside', 'current');
insert into public.agras_passages (owner_id, doc_id, seq, title, loc, body, excerpt, review_pages, embedding)
values ('10000000-0000-4000-8000-000000000001', 'a', 0, 'Fixture manual', '1', 'Fixture passage', 'Fixture passage', '[]', array_fill(0::real, array[384])::extensions.vector);
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000002', true);
do $$
begin
  begin
    perform public.agras_private_inventory();
    raise exception 'Non-owner could read the inventory';
  exception when insufficient_privilege then null;
  end;
end;
$$;
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', true);
do $$
begin
  if has_function_privilege('anon', 'public.agras_private_inventory(text)', 'execute')
    or (select count(*) from public.agras_private_inventory()) <> 2
    or not exists (select from public.agras_private_inventory()
      where document_id = 'a' and document_title = 'Fixture manual'
        and passage_count = 1 and embedded_passages = 1)
    or not exists (select from public.agras_private_inventory('a')
      where document_id = 'b' and passage_count = 0) then
    raise exception 'Inventory access, indexing status, or cursor failed';
  end if;
end;
$$;
rollback;
