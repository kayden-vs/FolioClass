create extension if not exists vector with schema extensions;
set search_path = public, extensions;

-- One invite-only classroom per deployment. Only admins can set app_metadata.
create table profiles (
  id uuid primary key references auth.users on delete cascade,
  name text not null,
  role text not null check (role in ('student','teacher'))
);
create function public.sync_member() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.raw_app_meta_data->>'role' in ('teacher','student') then
    insert into public.profiles values(new.id, coalesce(nullif(new.raw_user_meta_data->>'name',''),split_part(new.email,'@',1)),new.raw_app_meta_data->>'role')
    on conflict (id) do update set role=excluded.role, name=excluded.name;
  else
    delete from public.profiles where id=new.id;
  end if;
  return new;
end $$;
create trigger member_change after insert or update of raw_app_meta_data,raw_user_meta_data on auth.users
  for each row execute function public.sync_member();
create function public.class_role() returns text language sql stable security definer set search_path='' as $$
  select role from public.profiles where id=(select auth.uid())
$$;

create table books (
  id uuid primary key,
  title text not null check (length(title) between 1 and 180),
  author text not null check (length(author) between 1 and 120),
  pages int not null check (pages between 1 and 2000),
  classic int unique check(classic in (164,1342,11)),
  ready boolean default false not null,
  created_at timestamptz default now() not null
);
create table chunks (
  book_id uuid references books on delete cascade,
  seq int not null,
  page int not null,
  content text not null,
  embedding vector(384) not null,
  words tsvector generated always as (to_tsvector('english',content)) stored,
  primary key(book_id,seq)
);
create index chunks_words on chunks using gin(words);
create index chunks_semantic on chunks using hnsw(embedding vector_cosine_ops);
create table questions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles on delete cascade,
  book_id uuid references books on delete set null,
  question text not null,
  answer text not null,
  sources jsonb not null,
  created_at timestamptz not null default now()
);
create index recent_questions on questions(user_id,created_at desc);
create table visits (
  user_id uuid references profiles on delete cascade,
  book_id uuid references books on delete cascade,
  page int check(page > 0),
  created_at timestamptz not null default now(),
  primary key(user_id,book_id,page)
);
create index recent_visits on visits(user_id,created_at desc);
create table bookmarks (
  user_id uuid references profiles on delete cascade,
  book_id uuid references books on delete cascade,
  page int check(page > 0),
  created_at timestamptz not null default now(),
  primary key(user_id,book_id,page)
);

alter table profiles enable row level security;
alter table books enable row level security;
alter table chunks enable row level security;
alter table questions enable row level security;
alter table visits enable row level security;
alter table bookmarks enable row level security;
revoke all on profiles,books,chunks,questions,visits,bookmarks from public,anon,authenticated;
grant select on profiles,books,questions,visits,bookmarks to authenticated;
grant insert(id,title,author,pages,classic),delete on books to authenticated;
grant insert,update on visits to authenticated;
grant insert,delete on bookmarks to authenticated;
grant all on profiles,books,chunks,questions,visits,bookmarks to service_role;
create policy profiles_view on profiles for select to authenticated using (id=auth.uid() or class_role()='teacher');
create policy books_view on books for select to authenticated using ((ready and class_role()='student') or class_role()='teacher');
create policy books_add on books for insert to authenticated with check (class_role()='teacher' and not ready);
create policy books_cancel on books for delete to authenticated using (class_role()='teacher' and not ready);
create policy question_view on questions for select to authenticated using (user_id=auth.uid() or class_role()='teacher');
create policy visit_view on visits for select to authenticated using (user_id=auth.uid() or class_role()='teacher');
create policy visit_add on visits for insert to authenticated with check (user_id=auth.uid() and exists(select from books b where b.id=book_id and ready and page<=b.pages));
create policy visit_edit on visits for update to authenticated using (user_id=auth.uid()) with check (user_id=auth.uid() and exists(select from books b where b.id=book_id and ready and page<=b.pages));
create policy saved on bookmarks for all to authenticated using (user_id=auth.uid())
  with check (user_id=auth.uid() and exists(select from books b where b.id=book_id and ready and page<=b.pages));

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('library','library',false,52428800,array['application/pdf']);
create policy pdf_read on storage.objects for select to authenticated using
 (bucket_id='library' and exists (select from public.books b where b.id::text||'.pdf'=name));
create policy pdf_add on storage.objects for insert to authenticated with check
 (bucket_id='library' and public.class_role()='teacher' and exists(select from public.books b where not b.ready and b.id::text||'.pdf'=name));
create policy pdf_cancel on storage.objects for delete to authenticated using
 (bucket_id='library' and public.class_role()='teacher' and exists(select from public.books b where not b.ready and b.id::text||'.pdf'=name));

-- Reciprocal rank fusion. Scope both candidate lists before ranking.
create function public.retrieve(q text, v vector(384), scope uuid default null)
returns table(book_id uuid,title text,page int,content text)
language sql stable set search_path=public,extensions as $$
with lex as (
  select c.book_id,c.seq,row_number() over(order by ts_rank_cd(c.words,plainto_tsquery('english',q)) desc) as pos
  from chunks c join books b on b.id=c.book_id
  where b.ready and (scope is null or c.book_id=scope) and c.words @@ plainto_tsquery('english',q)
  order by pos limit 30
), sem as (
  select c.book_id,c.seq,row_number() over(order by c.embedding <=> v) as pos
  from chunks c join books b on b.id=c.book_id
  where b.ready and (scope is null or c.book_id=scope)
  order by c.embedding <=> v limit 30
), ranked as (
  select book_id,seq,coalesce(1.0/(20+lex.pos),0)+coalesce(1.0/(20+sem.pos),0) score
  from lex full join sem using(book_id,seq)
)
select c.book_id,b.title,c.page,c.content from ranked r join chunks c using(book_id,seq) join books b on b.id=c.book_id
order by score desc limit 6
$$;
revoke execute on function public.retrieve(text,vector,uuid) from public,anon,authenticated;
grant execute on function public.retrieve(text,vector,uuid) to service_role;
