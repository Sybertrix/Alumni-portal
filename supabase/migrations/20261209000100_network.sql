create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create type public.member_status as enum ('pending','approved','rejected','suspended');
create type public.member_role as enum ('alumnus','admin');
create table public.members (
  id uuid primary key references auth.users on delete cascade,
  status public.member_status not null default 'pending',
  role public.member_role not null default 'alumnus',
  created_at timestamptz not null default now()
);
create table public.profiles (
  id uuid primary key references public.members on delete cascade,
  full_name text not null default '' check (char_length(full_name) <= 100),
  program text not null default '' check (char_length(program) <= 100),
  graduation_year integer check (graduation_year between 1950 and 2100),
  city text not null default '' check (char_length(city) <= 100),
  employer text not null default '' check (char_length(employer) <= 120),
  job_title text not null default '' check (char_length(job_title) <= 120),
  bio text not null default '' check (char_length(bio) <= 1000),
  linkedin text not null default '' check (linkedin = '' or (char_length(linkedin) <= 250 and linkedin ~ '^https://(www\.)?linkedin\.com/in/[A-Za-z0-9_%.-]+/?$')),
  discoverable boolean not null default true,
  avatar_type text check (avatar_type in ('jpeg','png','webp'))
);
create table public.blocks (
  owner_id uuid not null default auth.uid() references public.members on delete cascade,
  target_id uuid not null references public.members on delete cascade,
  primary key(owner_id,target_id), check(owner_id <> target_id)
);
create table public.connections (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null default auth.uid() references public.members on delete cascade,
  recipient_id uuid not null references public.members on delete cascade,
  status text not null default 'pending' check (status in ('pending','accepted')),
  created_at timestamptz not null default now(), check(sender_id <> recipient_id)
);
create unique index one_connection on public.connections(least(sender_id,recipient_id),greatest(sender_id,recipient_id));
create index connections_recipient on public.connections(recipient_id);
create index connections_sender on public.connections(sender_id);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  connection_id uuid not null references public.connections on delete cascade,
  author_id uuid not null default auth.uid() references public.members on delete cascade,
  body text not null check (char_length(trim(body)) between 1 and 3000),
  created_at timestamptz not null default now()
);
create index messages_thread on public.messages(connection_id,created_at desc);
create table public.posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null default auth.uid() references public.members on delete cascade,
  body text not null check (char_length(trim(body)) between 1 and 3000),
  created_at timestamptz not null default now()
);
create index posts_recent on public.posts(created_at desc,id desc);
create table public.comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts on delete cascade,
  author_id uuid not null default auth.uid() references public.members on delete cascade,
  body text not null check (char_length(trim(body)) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index comments_post on public.comments(post_id,created_at);
create table public.likes (
  post_id uuid not null references public.posts on delete cascade,
  author_id uuid not null default auth.uid() references public.members on delete cascade,
  primary key(post_id,author_id)
);
create table public.events (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(trim(title)) between 1 and 140),
  details text not null check (char_length(trim(details)) between 1 and 3000),
  location text not null check (char_length(trim(location)) between 1 and 180),
  kind text not null check (kind in ('Event','Reunion')),
  starts_at timestamptz not null
);
create index upcoming_events on public.events(starts_at,id);
create table public.rsvps (
  event_id uuid not null references public.events on delete cascade,
  member_id uuid not null default auth.uid() references public.members on delete cascade,
  primary key(event_id,member_id)
);
create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(trim(title)) between 1 and 140),
  body text not null check (char_length(trim(body)) between 1 and 3000),
  created_at timestamptz not null default now()
);
create table public.notifications (
  id bigint generated always as identity primary key,
  owner_id uuid not null references public.members on delete cascade,
  kind text not null,
  link_id uuid,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_owner on public.notifications(owner_id,created_at desc);
create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null default auth.uid() references public.members on delete cascade,
  target_id uuid not null references public.members on delete cascade,
  reason text not null check (char_length(trim(reason)) between 10 and 1000),
  resolved boolean not null default false,
  created_at timestamptz not null default now(),
  check(reporter_id <> target_id)
);
create table public.audit_log (
  id bigint generated always as identity primary key,
  actor_id uuid,
  action text not null,
  subject uuid,
  created_at timestamptz not null default now()
);
create table private.rate_windows (
  actor_id uuid references public.members on delete cascade,
  action text not null,
  started_at timestamptz not null,
  hits integer not null,
  primary key(actor_id,action)
);

create function private.on_signup() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.members(id) values(new.id);
  insert into public.profiles(id,full_name)
  values(new.id,left(coalesce(new.raw_user_meta_data ->> 'full_name',''),100));
  return new;
end $$;
create trigger member_signup after insert on auth.users for each row execute function private.on_signup();
insert into public.members(id) select id from auth.users on conflict do nothing;
insert into public.profiles(id,full_name)
select id,left(coalesce(raw_user_meta_data ->> 'full_name',''),100) from auth.users on conflict do nothing;

create function private.active() returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.members where id=auth.uid() and status='approved');
$$;
create function private.admin() returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.members where id=auth.uid() and status='approved' and role='admin');
$$;
create function private.visible(person uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select (select private.active()) and exists(select 1 from public.members where id=person and status='approved')
    and not exists(select 1 from public.blocks where (owner_id=auth.uid() and target_id=person) or (target_id=auth.uid() and owner_id=person));
$$;
create function private.related(person uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.connections where
    (sender_id=auth.uid() and recipient_id=person) or (recipient_id=auth.uid() and sender_id=person));
$$;
create function private.discoverable(person uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.profiles where id=person and discoverable);
$$;
create function private.thread_allowed(thread uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.connections c where c.id=thread and c.status='accepted' and
    ((c.sender_id=auth.uid() and private.visible(c.recipient_id)) or (c.recipient_id=auth.uid() and private.visible(c.sender_id))));
$$;
create function private.quota() returns trigger language plpgsql security definer set search_path = '' as $$
declare count_now integer;
begin
  if auth.uid() is null then return new; end if;
  insert into private.rate_windows as w(actor_id,action,started_at,hits) values(auth.uid(),tg_table_name,now(),1)
  on conflict(actor_id,action) do update set
    hits=case when w.started_at <= now()-interval '1 minute' then 1 else w.hits+1 end,
    started_at=case when w.started_at <= now()-interval '1 minute' then now() else w.started_at end
  returning hits into count_now;
  if count_now > tg_argv[0]::integer then raise exception 'Rate limit reached. Please try again in a minute.' using errcode='42901'; end if;
  return new;
end $$;
create trigger limit_posts before insert on public.posts for each row execute function private.quota('6');
create trigger limit_comments before insert on public.comments for each row execute function private.quota('20');
create trigger limit_likes before insert on public.likes for each row execute function private.quota('60');
create trigger limit_messages before insert on public.messages for each row execute function private.quota('30');
create trigger limit_connections before insert on public.connections for each row execute function private.quota('10');
create trigger limit_reports before insert on public.reports for each row execute function private.quota('3');

create function private.on_block() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.connections where (sender_id=new.owner_id and recipient_id=new.target_id)
    or (recipient_id=new.owner_id and sender_id=new.target_id);
  insert into public.audit_log(actor_id,action,subject) values(new.owner_id,'member.blocked',new.target_id);
  return new;
end $$;
create trigger block_member after insert on public.blocks for each row execute function private.on_block();
create trigger limit_blocks before insert on public.blocks for each row execute function private.quota('10');
create trigger limit_rsvps before insert on public.rsvps for each row execute function private.quota('20');

create function private.notify() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name='connections' and tg_op='INSERT' then
    insert into public.notifications(owner_id,kind,link_id) values(new.recipient_id,'connection_request',new.id);
  elsif tg_table_name='connections' then
    insert into public.notifications(owner_id,kind,link_id) values(new.sender_id,'connection_accepted',new.id);
  elsif tg_table_name='messages' then
    insert into public.notifications(owner_id,kind,link_id)
    select case when sender_id=new.author_id then recipient_id else sender_id end,'message',new.connection_id
    from public.connections where id=new.connection_id;
  elsif tg_table_name='comments' then
    insert into public.notifications(owner_id,kind,link_id)
    select author_id,'comment',new.post_id from public.posts where id=new.post_id and author_id<>new.author_id;
  end if;
  return new;
end $$;
create trigger notify_connection after insert or update on public.connections for each row execute function private.notify();
create trigger notify_message after insert on public.messages for each row execute function private.notify();
create trigger notify_comment after insert on public.comments for each row execute function private.notify();

create function public.review_member(person uuid, decision public.member_status) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.admin() or decision='pending' then raise exception 'Forbidden' using errcode='42501'; end if;
  if decision='approved' and not exists(select 1 from auth.users where id=person and email_confirmed_at is not null) then
    raise exception 'The member must verify their email first';
  end if;
  update public.members set status=decision where id=person and role='alumnus' and status<>decision;
  if not found then raise exception 'No matching member or status change'; end if;
  insert into public.audit_log(actor_id,action,subject) values(auth.uid(),'member.'||decision::text,person);
end $$;
create function public.resolve_report(report uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.admin() then raise exception 'Forbidden' using errcode='42501'; end if;
  update public.reports set resolved=true where id=report and not resolved;
  if not found then raise exception 'No open report found'; end if;
  insert into public.audit_log(actor_id,action,subject) values(auth.uid(),'report.resolved',report);
end $$;
create function public.accept_connection(request uuid) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  update public.connections set status='accepted' where id=request and status='pending' and recipient_id=auth.uid();
  if not found then raise exception 'No pending connection found'; end if;
end $$;
create function public.admin_counts() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.admin() then raise exception 'Forbidden' using errcode='42501'; end if;
  return jsonb_build_object(
    'Approved members',(select count(*) from public.members where status='approved'),
    'Pending reviews',(select count(*) from public.members where status='pending'),
    'Open reports',(select count(*) from public.reports where not resolved),
    'Community posts',(select count(*) from public.posts),
    'Upcoming events',(select count(*) from public.events where starts_at>now()));
end $$;

create function private.audit_content() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.audit_log(actor_id,action,subject)
  values(auth.uid(),tg_table_name||'.'||lower(tg_op),coalesce(new.id,old.id));
  return coalesce(new,old);
end $$;
create trigger audit_events after insert or update or delete on public.events for each row execute function private.audit_content();
create trigger audit_announcements after insert or update or delete on public.announcements for each row execute function private.audit_content();

do $$
declare t text;
begin
  foreach t in array array['members','profiles','blocks','connections','messages','posts','comments','likes','events','rsvps','announcements','notifications','reports','audit_log'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from public,anon,authenticated',t);
    execute format('grant select on public.%I to authenticated',t);
  end loop;
end $$;
grant update(full_name,program,graduation_year,city,employer,job_title,bio,linkedin,discoverable,avatar_type) on public.profiles to authenticated;
grant insert(target_id),delete on public.blocks to authenticated;
grant insert(recipient_id),update(status),delete on public.connections to authenticated;
grant insert(connection_id,body) on public.messages to authenticated;
grant insert(body),delete on public.posts to authenticated;
grant insert(post_id,body),delete on public.comments to authenticated;
grant insert(post_id),delete on public.likes to authenticated;
grant insert(title,details,location,kind,starts_at),update(title,details,location,kind,starts_at),delete on public.events to authenticated;
grant insert(event_id),delete on public.rsvps to authenticated;
grant insert(title,body),update(title,body),delete on public.announcements to authenticated;
grant update(read_at) on public.notifications to authenticated;
grant insert(target_id,reason) on public.reports to authenticated;

create policy member_read on public.members for select to authenticated using(id=(select auth.uid()) or (select private.admin()));
create policy profile_read on public.profiles for select to authenticated using(id=(select auth.uid()) or (select private.admin()) or (private.visible(id) and (discoverable or private.related(id))));
create policy profile_write on public.profiles for update to authenticated using(id=(select auth.uid())) with check(id=(select auth.uid()));
create policy read_blocks on public.blocks for select to authenticated using(owner_id=(select auth.uid()));
create policy add_block on public.blocks for insert to authenticated with check(owner_id=(select auth.uid()) and private.visible(target_id));
create policy remove_block on public.blocks for delete to authenticated using(owner_id=(select auth.uid()));
create policy connection_read on public.connections for select to authenticated using(
  (sender_id=(select auth.uid()) and private.visible(recipient_id)) or (recipient_id=(select auth.uid()) and private.visible(sender_id)));
create policy connection_add on public.connections for insert to authenticated with check(sender_id=(select auth.uid()) and status='pending' and private.visible(recipient_id) and private.discoverable(recipient_id));
create policy connection_accept on public.connections for update to authenticated using(recipient_id=(select auth.uid()) and status='pending' and private.visible(sender_id)) with check(recipient_id=(select auth.uid()) and status='accepted' and private.visible(sender_id));
create policy connection_remove on public.connections for delete to authenticated using((select private.active()) and (sender_id=(select auth.uid()) or recipient_id=(select auth.uid())));
create policy message_read on public.messages for select to authenticated using(private.thread_allowed(connection_id));
create policy message_send on public.messages for insert to authenticated with check(author_id=(select auth.uid()) and private.thread_allowed(connection_id));
create policy post_read on public.posts for select to authenticated using(private.visible(author_id));
create policy post_create on public.posts for insert to authenticated with check(author_id=(select auth.uid()) and (select private.active()));
create policy post_remove on public.posts for delete to authenticated using(author_id=(select auth.uid()) or (select private.admin()));
create policy comment_read on public.comments for select to authenticated using(private.visible(author_id) and exists(select 1 from public.posts p where p.id=post_id));
create policy comment_create on public.comments for insert to authenticated with check(author_id=(select auth.uid()) and exists(select 1 from public.posts p where p.id=post_id));
create policy comment_remove on public.comments for delete to authenticated using(author_id=(select auth.uid()) or (select private.admin()));
create policy like_read on public.likes for select to authenticated using(private.visible(author_id) and exists(select 1 from public.posts p where p.id=post_id));
create policy like_create on public.likes for insert to authenticated with check(author_id=(select auth.uid()) and exists(select 1 from public.posts p where p.id=post_id));
create policy like_remove on public.likes for delete to authenticated using(author_id=(select auth.uid()));
create policy event_read on public.events for select to authenticated using((select private.active()));
create policy event_manage on public.events for all to authenticated using((select private.admin())) with check((select private.admin()));
create policy rsvp_read on public.rsvps for select to authenticated using((select private.admin()) or ((select private.active()) and member_id=(select auth.uid())));
create policy rsvp_create on public.rsvps for insert to authenticated with check(member_id=(select auth.uid()) and exists(select 1 from public.events e where e.id=event_id and e.starts_at>now()));
create policy rsvp_remove on public.rsvps for delete to authenticated using(member_id=(select auth.uid()));
create policy announcement_read on public.announcements for select to authenticated using((select private.active()));
create policy announcement_manage on public.announcements for all to authenticated using((select private.admin())) with check((select private.admin()));
create policy notification_read on public.notifications for select to authenticated using(owner_id=(select auth.uid()) and (select private.active()));
create policy notification_update on public.notifications for update to authenticated using(owner_id=(select auth.uid()) and (select private.active())) with check(owner_id=(select auth.uid()) and (select private.active()));
create policy report_read on public.reports for select to authenticated using(reporter_id=(select auth.uid()) or (select private.admin()));
create policy report_create on public.reports for insert to authenticated with check(reporter_id=(select auth.uid()) and private.visible(target_id));
create policy audit_read on public.audit_log for select to authenticated using((select private.admin()));

revoke execute on all functions in schema private from public,anon,authenticated;
grant execute on function private.active(),private.admin(),private.visible(uuid),private.related(uuid),private.discoverable(uuid),private.thread_allowed(uuid) to authenticated;
revoke execute on function public.review_member(uuid,public.member_status),public.resolve_report(uuid),public.accept_connection(uuid),public.admin_counts() from public,anon;
grant execute on function public.review_member(uuid,public.member_status),public.resolve_report(uuid),public.accept_connection(uuid),public.admin_counts() to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('avatars','avatars',false,2097152,array['image/jpeg','image/png','image/webp']);
create policy avatar_read on storage.objects for select to authenticated using(
  bucket_id='avatars' and exists(select 1 from public.profiles p where p.id::text=split_part(name,'/',1)));
create policy avatar_upload on storage.objects for insert to authenticated with check(
  bucket_id='avatars' and (select private.active()) and name=(select auth.uid())::text||'/avatar');
create policy avatar_replace on storage.objects for update to authenticated using(
  bucket_id='avatars' and (select private.active()) and name=(select auth.uid())::text||'/avatar')
with check(bucket_id='avatars' and (select private.active()) and name=(select auth.uid())::text||'/avatar');
create policy avatar_remove on storage.objects for delete to authenticated using(
  bucket_id='avatars' and name=(select auth.uid())::text||'/avatar');

alter publication supabase_realtime add table public.messages,public.notifications;

create function private.announce() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.notifications(owner_id,kind,link_id)
  select id,'announcement',new.id from public.members where status='approved' and id<>auth.uid();
  return new;
end $$;
revoke execute on function private.announce() from public,anon,authenticated;
create trigger notify_announcement after insert on public.announcements for each row execute function private.announce();

create function private.audit_moderation() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name='reports' then
    insert into public.audit_log(actor_id,action,subject) values(new.reporter_id,'report.filed',new.id);
    return new;
  end if;
  if private.admin() and auth.uid()<>old.author_id then
    insert into public.audit_log(actor_id,action,subject) values(auth.uid(),tg_table_name||'.moderated',old.id);
  end if;
  return old;
end $$;
revoke execute on function private.audit_moderation() from public,anon,authenticated;
create trigger audit_reports after insert on public.reports for each row execute function private.audit_moderation();
create trigger audit_post_moderation after delete on public.posts for each row execute function private.audit_moderation();
create trigger audit_comment_moderation after delete on public.comments for each row execute function private.audit_moderation();
