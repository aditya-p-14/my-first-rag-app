create schema if not exists agras_private;
grant usage on schema agras_private to authenticated;
create table if not exists agras_private.customer_corpus (
  singleton boolean primary key default true check(singleton),owner_id uuid not null
);
revoke all on agras_private.customer_corpus from public,anon,authenticated;
insert into agras_private.customer_corpus(owner_id)
select min(owner_id::text)::uuid from public.agras_documents having count(distinct owner_id)=1
on conflict(singleton) do nothing;
create or replace function agras_private.is_ai_owner()
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from agras_private.customer_corpus where owner_id=(select auth.uid()))
$$;
revoke all on function agras_private.is_ai_owner() from public, anon, authenticated;
grant execute on function agras_private.is_ai_owner() to authenticated;

create function public.agras_ai_search(
  question text, query_vec extensions.vector(384) default null, match_count int default 5
) returns table(id text, name text, loc text, text text, score double precision)
language plpgsql stable security invoker set search_path = pg_catalog, extensions as $$
#variable_conflict use_column
begin
  if not agras_private.is_ai_owner() then
    raise insufficient_privilege using message = 'Only the private corpus owner can retrieve AI evidence.';
  end if;
  return query
  with terms as (
    select string_agg(quote_literal(term), ' | ') as expression
    from unnest(tsvector_to_array(to_tsvector('english', left(question,1000)))) term
  ), query as (
    select to_tsquery('simple',coalesce(expression,'')) tsq,
      array(select distinct m[1] from regexp_matches(lower(left(question, 1000)),
        '\mt[ -]?([0-9]{2,3}p?)\M','g') m) as models
    from terms
  ), candidates as materialized (
    select p.doc_id, p.seq, p.title, p.loc, p.body,
      ts_rank_cd(p.keywords,q.tsq) lexical,
      case when query_vec is not null then 1-(p.embedding <=> query_vec) end similarity
    from public.agras_documents d
    join public.agras_passages p using (owner_id,doc_id)
    cross join query q
    cross join lateral (
      select array(select distinct m[1] from regexp_matches(replace(lower(p.title),'_',' '),
        '\mt[ -]?([0-9]{2,3}p?)\M','g') m) models
    ) tagged
    where d.owner_id = (select auth.uid())
      and length(trim(question)) between 1 and 1000
      and (cardinality(q.models)=0 or cardinality(tagged.models)=0 or q.models && tagged.models)
  ), lexical as (
    select doc_id,seq,row_number() over(order by lexical desc,doc_id,seq) as ranking
    from candidates where lexical > 0 order by ranking limit 32
  ), semantic as (
    select doc_id,seq,row_number() over(order by similarity desc,doc_id,seq) as ranking
    from candidates where similarity >= 0.30 order by ranking limit 32
  ), fused as (
    select c.*, coalesce(1.0/(30+l.ranking),0)+coalesce(1.0/(30+s.ranking),0) relevance
    from candidates c left join lexical l using (doc_id,seq) left join semantic s using (doc_id,seq)
    where l.ranking is not null or s.ranking is not null
  ), pages as (
    select distinct on (doc_id,loc,body) * from fused order by doc_id,loc,body,relevance desc,seq
  )
  select doc_id,title,loc,body,relevance::double precision
  from pages order by relevance desc,lexical desc,similarity desc nulls last,doc_id,seq
  limit least(greatest(coalesce(match_count,5),1),12);
end;
$$;
revoke all on function public.agras_ai_search(text,extensions.vector,int) from public, anon, authenticated, service_role;
grant execute on function public.agras_ai_search(text,extensions.vector,int) to authenticated;
