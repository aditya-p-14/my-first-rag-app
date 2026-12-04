create function public.agras_private_inventory(after_document text default null)
returns table (
  document_id text, document_title text, passage_count bigint,
  embedded_passages bigint
)
language plpgsql stable security invoker set search_path = ''
as $$
begin
  if not agras_private.is_ai_owner() then
    raise insufficient_privilege using message = 'Only the private corpus owner can view the inventory.';
  end if;

  return query
  select d.doc_id, coalesce(s.title, d.doc_id), s.passages, s.embedded
  from (
    select * from public.agras_documents
    where owner_id = (select auth.uid())
      and (after_document is null or doc_id > after_document)
    order by doc_id
    limit 25
  ) d
  cross join lateral (
    select min(p.title) as title, count(*) as passages, count(p.embedding) as embedded
    from public.agras_passages p
    where p.owner_id = d.owner_id and p.doc_id = d.doc_id
  ) s
  order by d.doc_id;
end;
$$;

revoke all on function public.agras_private_inventory(text) from public, anon, authenticated;
grant execute on function public.agras_private_inventory(text) to authenticated;
