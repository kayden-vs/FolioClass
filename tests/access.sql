-- Run in a disposable test database after the migration.
begin;
set search_path=public,extensions;
insert into auth.users(id,email,raw_app_meta_data,raw_user_meta_data)
select ('00000000-0000-0000-0000-00000000000'||n)::uuid,'test'||n||'@example.test',
jsonb_build_object('role',case n when 1 then 'teacher' when 4 then 'unknown' else 'student' end),
'{"role":"teacher"}'::jsonb from generate_series(1,4) n;
insert into books(id,title,author,pages,ready) values('10000000-0000-0000-0000-000000000000','Test','Tester',200,true);
insert into chunks(book_id,seq,page,content,embedding) values
('10000000-0000-0000-0000-000000000000',0,25,'Alice followed a rabbit',array_fill(1,array[384])::vector);
do $$ begin
assert (select page from retrieve('rabbit',array_fill(1,array[384])::vector))=25;
assert (select count(*) from retrieve('rabbit',array_fill(1,array[384])::vector,gen_random_uuid()))=0;
end $$;
insert into questions(user_id,question,answer,sources) values('00000000-0000-0000-0000-000000000002','Where?','Here','[]');
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
insert into visits(user_id,book_id,page) select auth.uid(),id,25 from books;
insert into bookmarks(user_id,book_id,page) select auth.uid(),id,25 from books;
do $$ begin
assert class_role()='student';
assert (select count(*) from profiles)=1;
assert (select count(*) from questions)=1;
assert (select count(*) from visits)=1;
assert not has_table_privilege('chunks','select');
assert not has_function_privilege('retrieve(text,vector,uuid)','execute');
update books set removed=true;
assert not found, 'Students cannot remove books';
begin insert into books(id,title,author,pages) values(gen_random_uuid(),'X','Y',1);
raise exception 'Unexpected teacher permissions'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000003',true);
do $$ begin
assert (select count(*) from questions)=0;
assert (select count(*) from visits)=0;
assert (select count(*) from bookmarks)=0;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
do $$ begin
assert class_role()='teacher';
assert (select count(*) from questions)=1;
assert (select count(*) from visits)=1;
assert (select count(*) from bookmarks)=0;
assert not has_column_privilege('books','ready','update');
update books set removed=true where id='10000000-0000-0000-0000-000000000000';
assert found, 'Teachers can remove a published book';
end $$;
reset role;
do $$ begin
assert not exists (select from retrieve('rabbit',array_fill(1,array[384])::vector));
assert not exists (select from retrieve('rabbit',array_fill(1,array[384])::vector,'10000000-0000-0000-0000-000000000000'));
end $$;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
do $$ begin
assert not exists (select from books);
update books set removed=false;
assert not found, 'Students cannot restore books';
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
do $$ begin
update books set removed=false where removed;
assert found, 'Teachers can restore books';
end $$;
reset role;
do $$ begin
assert (select page from retrieve('rabbit',array_fill(1,array[384])::vector))=25;
end $$;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000004',true);
do $$ begin
assert (select count(*) from books)=0;
assert (select count(*) from profiles)=0;
end $$;
rollback;
