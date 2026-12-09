-- Minimal Supabase primitives for the standalone PostgreSQL policy test.
-- Run only in a disposable PostgreSQL 17 database.
create role anon;
create role authenticated;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid;
$$;
grant usage on schema auth to authenticated,anon;
create table auth.users(id uuid primary key,raw_user_meta_data jsonb,email_confirmed_at timestamptz);
create schema storage;
grant usage on schema storage to authenticated;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text references storage.buckets,name text);
grant select,insert,update,delete on storage.objects to authenticated;
alter table storage.objects enable row level security;
create publication supabase_realtime;
