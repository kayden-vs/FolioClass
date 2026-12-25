-- Publishing and removal are separate states. A removed book is never an
-- unfinished upload that a client can cancel or overwrite.
alter table public.books add column removed boolean not null default false;
grant update (removed) on public.books to authenticated;

alter policy books_view on public.books using (
  (ready and not removed and public.class_role() = 'student')
  or public.class_role() = 'teacher'
);
create policy teacher_remove_restore on public.books for update to authenticated
  using (ready and public.class_role() = 'teacher')
  with check (ready and public.class_role() = 'teacher');

-- The Edge Function searches with the service role, so filter both rankings
-- explicitly, even for a question scoped to a previously opened book.
set search_path = public, extensions;
create or replace function public.retrieve(q text, v vector(384), scope uuid default null)
returns table(book_id uuid,title text,page int,content text)
language sql stable set search_path=public,extensions as $$
with lex as (
  select c.book_id,c.seq,row_number() over(order by ts_rank_cd(c.words,plainto_tsquery('english',q)) desc) as pos
  from chunks c join books b on b.id=c.book_id
  where b.ready and not b.removed and (scope is null or c.book_id=scope) and c.words @@ plainto_tsquery('english',q)
  order by pos limit 30
), sem as (
  select c.book_id,c.seq,row_number() over(order by c.embedding <=> v) as pos
  from chunks c join books b on b.id=c.book_id
  where b.ready and not b.removed and (scope is null or c.book_id=scope)
  order by c.embedding <=> v limit 30
), ranked as (
  select book_id,seq,coalesce(1.0/(20+lex.pos),0)+coalesce(1.0/(20+sem.pos),0) score
  from lex full join sem using(book_id,seq)
)
select c.book_id,b.title,c.page,c.content from ranked r join chunks c using(book_id,seq) join books b on b.id=c.book_id
order by score desc limit 6
$$;
