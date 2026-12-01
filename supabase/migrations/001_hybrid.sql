begin;
create extension if not exists vector with schema extensions;
set local search_path = public, extensions, pg_catalog;
create table if not exists public.agras_documents (
 owner_id uuid not null default auth.uid(), doc_id text not null, revision text not null,
 primary key(owner_id,doc_id)
);
create table if not exists public.agras_passages (
 owner_id uuid not null, doc_id text not null, seq int not null, title text not null,
 loc text not null, body text not null, excerpt text not null, review_pages jsonb not null,
 embedding vector(384) not null,
 keywords tsvector generated always as (
 setweight(to_tsvector('english',title),'A') || to_tsvector('english',excerpt)) stored,
 primary key(owner_id,doc_id,seq),
 foreign key(owner_id,doc_id) references public.agras_documents on delete cascade
);
create index if not exists agras_terms on public.agras_passages using gin(keywords);
alter table public.agras_documents enable row level security;
alter table public.agras_passages enable row level security;
revoke all on public.agras_documents,public.agras_passages from public,anon,authenticated;
grant select,insert,update on public.agras_documents to authenticated;
grant select,insert,delete on public.agras_passages to authenticated;
drop policy if exists own_index on public.agras_documents;
create policy own_index on public.agras_documents to authenticated using(owner_id=auth.uid()) with check(owner_id=auth.uid());
drop policy if exists own_index on public.agras_passages;
create policy own_index on public.agras_passages to authenticated using(owner_id=auth.uid()) with check(owner_id=auth.uid());

create or replace function public.agras_save(document_id text, version_hash text, document_title text, pieces jsonb)
returns void language plpgsql security invoker set search_path=public,extensions,pg_catalog as $$
begin
 if auth.uid() is null or jsonb_typeof(pieces) is distinct from 'array' or jsonb_array_length(pieces)=0 then
  raise exception 'A signed-in user and nonempty passages are required';
 end if;
 insert into agras_documents(owner_id,doc_id,revision) values(auth.uid(),document_id,version_hash)
 on conflict(owner_id,doc_id) do update set revision=excluded.revision;
 delete from agras_passages where owner_id=auth.uid() and doc_id=document_id;
 insert into agras_passages(owner_id,doc_id,seq,title,loc,body,excerpt,review_pages,embedding)
 select auth.uid(),document_id,n,document_title,x->>'loc',x->>'text',x->>'excerpt',
 coalesce(x->'reviewPages','[]'),(x->>'embedding')::vector
 from jsonb_array_elements(pieces) with ordinality as t(x,n);
end $$;

create or replace function public.agras_search(question text, query_vec vector(384))
returns table(id text,name text,loc text,text text,"reviewPages" jsonb,similarity float8,lexical real,score float8)
language sql stable security invoker set search_path=public,extensions,pg_catalog as $$
 with query_terms as (
 select string_agg(quote_literal(term),' | ') as expr from unnest(tsvector_to_array(to_tsvector('english',question))) term
 ), q as (
 select to_tsquery('simple',coalesce(expr,'')) as tsq from query_terms
 ), base as materialized (
 select p.*, 1-(embedding <=> query_vec) as sim,ts_rank_cd(keywords,q.tsq) as lex
 from agras_passages p cross join q where owner_id=auth.uid()
 ), lex_hits as (
 select doc_id,seq,row_number() over(order by lex desc,sim desc,doc_id,seq) as pos
 from base where lex>0 order by pos limit 32
 ), sem_hits as (
 select doc_id,seq,row_number() over(order by sim desc,doc_id,seq) as pos
 from base order by pos limit 32
 ), fused as (
 select b.*,coalesce(1.0/(30+l.pos),0)+coalesce(1.0/(30+s.pos),0) as rrf
 from base b left join lex_hits l using(doc_id,seq) left join sem_hits s using(doc_id,seq)
 where s.pos is not null or l.pos is not null
 )
 select doc_id,title,loc,body,review_pages,sim,lex,rrf::float8 from fused
 order by rrf desc,sim desc,doc_id,seq limit 48
$$;
revoke all on function public.agras_save(text,text,text,jsonb),public.agras_search(text,vector) from public,anon;
grant execute on function public.agras_save(text,text,text,jsonb),public.agras_search(text,vector) to authenticated;
commit;
