-- Multimedia Journal | Latihan 1 dan 12 | Jalankan utuh satu kali pada proyek baru.
-- Jika ada nama yang bentrok, transaksi dibatalkan. Tidak menghapus data lama.
begin;
grant usage on schema public to authenticated;
create schema mj_private;
revoke all on schema mj_private from public, anon;
grant usage on schema mj_private to authenticated;

create table public.assets (
  id integer generated always as identity primary key,
  title varchar(255) not null check (length(btrim(title)) > 0),
  file_size bigint not null check (file_size between 1 and 5242880),
  file_name varchar(500) unique not null,
  file_type varchar(50) not null,
  upload_date timestamptz not null default now(),
  owner_id uuid not null default auth.uid() references auth.users(id),
  check (file_type in ('jpg','jpeg','png','webp','gif','wav','mp3','ogg')),
  check (file_name = owner_id::text || '/' || split_part(file_name,'/',2)
         and split_part(file_name,'/',2) ~ '^[a-f0-9-]{36}\.[a-z0-9]+$'
         and split_part(file_name,'.',2) = file_type)
);
create index assets_per_pemilik on public.assets(owner_id, upload_date desc);
alter table public.assets enable row level security;
revoke all on public.assets from public, anon, authenticated;
grant select, delete on public.assets to authenticated;
grant insert (title,file_size,file_name,file_type),
      update (title,file_size,file_name,file_type) on public.assets to authenticated;
create policy mj01_read on public.assets for select to authenticated
  using (owner_id = (select auth.uid()));
create policy mj01_create on public.assets for insert to authenticated
  with check (owner_id = (select auth.uid()) and exists (
    select 1 from storage.objects o where o.bucket_id='mj01-media'
      and o.name=assets.file_name and (o.metadata->>'size')::bigint=assets.file_size and o.owner_id=(select auth.uid())::text));
create policy mj01_change on public.assets for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()) and exists (
    select 1 from storage.objects o where o.bucket_id='mj01-media'
      and o.name=assets.file_name and (o.metadata->>'size')::bigint=assets.file_size and o.owner_id=(select auth.uid())::text));
create policy mj01_remove on public.assets for delete to authenticated
  using (owner_id = (select auth.uid()));

create table public.multimedia (
  id integer generated always as identity primary key,
  title varchar(255) not null check (length(btrim(title)) > 0),
  description text check (length(description) <= 5000),
  file_path varchar(500) unique not null,
  file_type varchar(50) not null,
  uploaded_at timestamptz not null default now(),
  owner_id uuid not null default auth.uid() references auth.users(id),
  check (file_type in ('jpg','jpeg','png','webp','gif','mp4','webm','wav','mp3','pdf')),
  check (file_path = owner_id::text || '/' || split_part(file_path,'/',2)
         and split_part(file_path,'/',2) ~ '^[a-f0-9-]{36}\.[a-z0-9]+$'
         and split_part(file_path,'.',2) = file_type)
);
create index multimedia_per_pemilik on public.multimedia(owner_id, uploaded_at desc);
alter table public.multimedia enable row level security;
revoke all on public.multimedia from public, anon, authenticated;
grant select, delete on public.multimedia to authenticated;
grant insert (title,description,file_path,file_type),
      update (title,description,file_path,file_type) on public.multimedia to authenticated;
create policy mj12_read on public.multimedia for select to authenticated
  using (owner_id = (select auth.uid()));
create policy mj12_create on public.multimedia for insert to authenticated
  with check (owner_id = (select auth.uid()) and exists (
    select 1 from storage.objects o where o.bucket_id='mj12-media'
      and o.name=multimedia.file_path and o.owner_id=(select auth.uid())::text));
create policy mj12_change on public.multimedia for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()) and exists (
    select 1 from storage.objects o where o.bucket_id='mj12-media'
      and o.name=multimedia.file_path and o.owner_id=(select auth.uid())::text));
create policy mj12_remove on public.multimedia for delete to authenticated
  using (owner_id = (select auth.uid()));


-- Kunci per pengunjung dan latihan agar unggahan paralel tidak melewati kuota.
create function mj_private.limit_rows() returns trigger
language plpgsql set search_path='' as $$
declare total bigint;
begin
  perform pg_advisory_xact_lock(hashtextextended(tg_table_name || new.owner_id::text, 0));
  if tg_table_name = 'assets' then
    select count(*) into total from public.assets where owner_id=new.owner_id;
  else
    select count(*) into total from public.multimedia where owner_id=new.owner_id;
  end if;
  if total >= 20 then raise exception 'Maksimal 20 file per latihan'; end if;
  return new;
end $$;
revoke all on function mj_private.limit_rows() from public, anon, authenticated;
create trigger assets_limit before insert on public.assets for each row execute function mj_private.limit_rows();
create trigger multimedia_limit before insert on public.multimedia for each row execute function mj_private.limit_rows();

-- Satu tempat sementara untuk penggantian file.
create function mj_private.has_space(bucket text) returns boolean
language plpgsql volatile security definer set search_path='' as $$
declare uid text := auth.uid()::text;
begin
  if uid is null or bucket not in ('mj01-media','mj12-media') then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended(bucket || uid, 0));
  return (select count(*) < 21 from storage.objects o
          where o.bucket_id=bucket and (storage.foldername(o.name))[1]=uid);
end $$;
revoke all on function mj_private.has_space(text) from public, anon;
grant execute on function mj_private.has_space(text) to authenticated;

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('mj01-media','mj01-media',false,5242880,
 array['image/jpeg','image/png','image/webp','image/gif','audio/mpeg','audio/wav','audio/ogg']);

create policy mj01_object_read on storage.objects for select to authenticated
 using (bucket_id='mj01-media' and owner_id=(select auth.uid())::text
   and (storage.foldername(name))[1]=(select auth.uid())::text);
create policy mj01_object_upload on storage.objects for insert to authenticated
 with check (bucket_id='mj01-media' and (storage.foldername(name))[1]=(select auth.uid())::text
   and name ~ '^[a-f0-9-]{36}/[a-f0-9-]{36}\.(jpg|jpeg|png|webp|gif|wav|mp3|ogg)$'
   and (select mj_private.has_space('mj01-media')));
create policy mj01_object_remove on storage.objects for delete to authenticated
 using (bucket_id='mj01-media' and owner_id=(select auth.uid())::text
   and (storage.foldername(name))[1]=(select auth.uid())::text
   and not exists (select 1 from public.assets m where m.file_name=objects.name));

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('mj12-media','mj12-media',false,5242880,
 array['image/jpeg','image/png','image/webp','image/gif','audio/mpeg','audio/wav','video/mp4','video/webm','application/pdf']);

create policy mj12_object_read on storage.objects for select to authenticated
 using (bucket_id='mj12-media' and owner_id=(select auth.uid())::text
   and (storage.foldername(name))[1]=(select auth.uid())::text);
create policy mj12_object_upload on storage.objects for insert to authenticated
 with check (bucket_id='mj12-media' and (storage.foldername(name))[1]=(select auth.uid())::text
   and name ~ '^[a-f0-9-]{36}/[a-f0-9-]{36}\.(jpg|jpeg|png|webp|gif|mp4|webm|wav|mp3|pdf)$'
   and (select mj_private.has_space('mj12-media')));
create policy mj12_object_remove on storage.objects for delete to authenticated
 using (bucket_id='mj12-media' and owner_id=(select auth.uid())::text
   and (storage.foldername(name))[1]=(select auth.uid())::text
   and not exists (select 1 from public.multimedia m where m.file_path=objects.name));
notify pgrst, 'reload schema';
commit;
