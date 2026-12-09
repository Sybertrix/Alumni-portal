-- Standalone PostgreSQL assertions. Run after postgres-bootstrap.sql and the migration.
begin;
insert into auth.users(id,raw_user_meta_data,email_confirmed_at) values
 ('10000000-0000-0000-0000-000000000001','{"role":"admin","full_name":"Member A"}',now()),
 ('10000000-0000-0000-0000-000000000002','{"full_name":"Member B"}',now()),
 ('10000000-0000-0000-0000-000000000003','{"full_name":"Administrator"}',now()),
 ('10000000-0000-0000-0000-000000000004','{"full_name":"Unverified"}',null),
 ('10000000-0000-0000-0000-000000000005','{"full_name":"Outsider"}',now());
update public.members set status='approved' where substring(id::text,36)<>'4';
update public.members set role='admin' where substring(id::text,36)='3';

set local role anon;
do $$
begin
  begin
    perform * from public.profiles;
    raise exception 'Anonymous profile access';
  exception when insufficient_privilege then null;
  end;
end $$;

set local role authenticated;
set local request.jwt.claim.sub='10000000-0000-0000-0000-000000000001';
do $$
declare thread uuid;
begin
  assert (select role from public.members)='alumnus','Metadata changed member role';
  assert (select count(*) from public.profiles)=4,'Member directory leaked an unapproved profile';
  begin
    update public.members set role='admin' where id=auth.uid();
    raise exception 'Role escalation';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.review_member('10000000-0000-0000-0000-000000000004','approved');
    raise exception 'Non-admin approval';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.profiles set linkedin='javascript:alert(1)' where id=auth.uid();
    raise exception 'Unsafe profile link';
  exception when check_violation then null;
  end;
  begin
    insert into public.posts(author_id,body) values('10000000-0000-0000-0000-000000000002','spoofed');
    raise exception 'Author spoofing';
  exception when insufficient_privilege then null;
  end;
  insert into public.connections(recipient_id) values('10000000-0000-0000-0000-000000000002') returning id into thread;
  perform set_config('pkagi.test_thread',thread::text,true);
  begin
    insert into public.messages(connection_id,body) values(thread,'Too early');
    raise exception 'Unaccepted connection allowed a message';
  exception when insufficient_privilege then null;
  end;
  insert into storage.objects(bucket_id,name) values('avatars',auth.uid()::text||'/avatar');
  begin
    insert into storage.objects(bucket_id,name) values('avatars','10000000-0000-0000-0000-000000000002/avatar');
    raise exception 'Cross-account avatar upload';
  exception when insufficient_privilege then null;
  end;
end $$;

set local request.jwt.claim.sub='10000000-0000-0000-0000-000000000002';
select public.accept_connection(current_setting('pkagi.test_thread')::uuid);

set local request.jwt.claim.sub='10000000-0000-0000-0000-000000000001';
insert into public.messages(connection_id,body) values(current_setting('pkagi.test_thread')::uuid,'Private test message');
insert into public.reports(target_id,reason) values('10000000-0000-0000-0000-000000000002','Moderation test report');
insert into public.posts(body) select 'Post '||n from generate_series(1,6) n;
do $$
begin
  begin
    insert into public.posts(body) values('Quota exceeded');
    raise exception 'Post quota allowed a seventh insert';
  exception when sqlstate '42901' then null;
  end;
  assert (select count(*) from public.audit_log)=0,'Alumnus read audit log';
end $$;

set local request.jwt.claim.sub='10000000-0000-0000-0000-000000000003';
do $$
begin
  assert (select count(*) from public.messages)=0,'Admin read private message';
  assert (select count(*) from public.audit_log where action='report.filed')=1,'Report audit missing';
  begin
    perform public.review_member('10000000-0000-0000-0000-000000000004','approved');
    raise exception 'Unverified approval succeeded';
  exception when others then
    if sqlerrm <> 'The member must verify their email first' then raise; end if;
  end;
  perform public.resolve_report((select id from public.reports));
  assert (select count(*) from public.audit_log where action='report.resolved')=1,'Report resolution audit missing';
end $$;
insert into public.announcements(title,body) values('Test announcement','Approved alumni should receive this.');
insert into public.events(title,details,location,kind,starts_at)
values('Test reunion','Campus gathering','PKAGI','Reunion',now()+interval '1 day');
update public.events set location='Main hall' where title='Test reunion';
do $$
begin
  assert (select count(*) from public.audit_log where action in ('events.insert','events.update'))=2,'Event audit missing';
  assert (public.admin_counts()->>'Approved members')::integer=4,'Admin analytics count mismatch';
end $$;

set local request.jwt.claim.sub='10000000-0000-0000-0000-000000000005';
do $$
begin
  assert (select count(*) from public.messages)=0,'Outsider read private message';
  assert (select count(*) from public.notifications where kind='announcement')=1,'Missing announcement notification';
  update public.notifications set read_at=now() where read_at is null;
  assert (select count(*) from public.notifications where read_at is not null)=1,'Notification read state did not persist';
  insert into public.rsvps(event_id) select id from public.events where title='Test reunion';
  assert (select count(*) from public.rsvps)=1,'Member RSVP unavailable';
  insert into public.comments(post_id,body) select id,'Community reply' from public.posts where body='Post 1';
  insert into public.likes(post_id) select id from public.posts where body='Post 1';
  assert (select count(*) from public.comments)=1,'Comment unavailable';
  assert (select count(*) from public.likes)=1,'Like unavailable';
  update public.profiles set discoverable=false where id=auth.uid();
end $$;

set local request.jwt.claim.sub='10000000-0000-0000-0000-000000000004';
do $$
begin
  assert (select count(*) from public.profiles)=1,'Pending member read another member profile';
  assert (select count(*) from public.announcements)=0,'Pending member read announcement';
end $$;

set local request.jwt.claim.sub='10000000-0000-0000-0000-000000000002';
do $$
begin
  assert (select count(*) from public.profiles where id='10000000-0000-0000-0000-000000000005')=0,'Opted-out directory profile readable';
  assert (select count(*) from public.rsvps)=0,'Another member RSVP leaked';
  assert (select count(*) from public.messages where body='Private test message')=1,'Recipient could not read message';
  assert (select count(*) from public.notifications where kind='message')=1,'Message notification missing';
  insert into public.blocks(target_id) values('10000000-0000-0000-0000-000000000001');
  assert (select count(*) from public.messages)=0,'Blocked conversation readable';
  assert (select count(*) from storage.objects)=0,'Blocked member avatar readable';
  assert (select count(*) from public.posts)=0,'Blocked member feed readable';
end $$;
rollback;
