-- Run once in Supabase SQL editor. Anonymous Sign-ins must also be enabled.
begin;
create schema if not exists memory_private;
revoke all on schema memory_private from public,anon,authenticated;
create table memory_private.profiles(
 id uuid primary key default gen_random_uuid(), seed jsonb not null,
 revision bigint not null default 0, created_at timestamptz not null default now()
);
create table memory_private.devices(
 user_id uuid primary key references auth.users(id) on delete cascade,
 profile_id uuid not null references memory_private.profiles,
 label text not null, revoked boolean not null default false,
 created_at timestamptz not null default now()
);
create table memory_private.events(
 profile_id uuid not null references memory_private.profiles,
 id uuid primary key, seq bigint not null, payload jsonb not null,
 unique(profile_id,seq)
);
create table memory_private.pairs(
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users,
 owner_profile uuid not null references memory_private.profiles,
 secret_hash text not null, direction text not null check(direction in ('receive','share')),
 claimant uuid references auth.users, status text not null default 'waiting',
 created_at timestamptz not null default now(),expires_at timestamptz not null default now()+interval '5 minutes'
);
create table memory_private.recovery(
 profile_id uuid primary key references memory_private.profiles,
 secret_hash text not null unique
);
alter table memory_private.profiles enable row level security;
alter table memory_private.devices enable row level security;
alter table memory_private.events enable row level security;
alter table memory_private.pairs enable row level security;
alter table memory_private.recovery enable row level security;

create function memory_private.profile() returns uuid language plpgsql security definer set search_path='' as $$
declare p uuid;
begin
 if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
 select profile_id into p from memory_private.devices where user_id=auth.uid() and not revoked;
 if p is null then raise exception 'DEVICE_UNAVAILABLE'; end if;
 return p;
end $$;

create function memory_private.memory_bootstrap(seed jsonb, label text) returns uuid language plpgsql security definer set search_path='' as $$
declare p uuid;
begin
 if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
 -- Serialize simultaneous first opens of the same anonymous identity.
 perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,0));
 if exists(select 1 from memory_private.devices where user_id=auth.uid()) then return memory_private.profile(); end if;
 if jsonb_typeof(seed)<>'array' or jsonb_array_length(seed)<>6 or octet_length(seed::text)>150000 then raise exception 'INVALID_SEED'; end if;
 insert into memory_private.profiles(seed) values(seed) returning id into p;
 insert into memory_private.devices(user_id,profile_id,label) values(auth.uid(),p,left(coalesce(nullif(label,''),'내 기기'),60));
 return p;
end $$;

create function memory_private.memory_sync(events jsonb default '[]', after_seq bigint default 0,expected_profile uuid default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare p uuid:=memory_private.profile(); r bigint; e jsonb; eid uuid; atime timestamptz; result jsonb; ack jsonb:='[]';
begin
 if jsonb_typeof(events)<>'array' or jsonb_array_length(events)>100 or octet_length(events::text)>100000 then raise exception 'INVALID_EVENTS'; end if;
 select revision into r from memory_private.profiles where id=p for update;
 if expected_profile is not null and expected_profile<>p then events:='[]';after_seq:=0;end if;
 for e in select value from jsonb_array_elements(events) loop
  eid:=(e->>'id')::uuid;
  if e->>'kind' not in ('review','reset') or e->>'kind' is null then raise exception 'INVALID_EVENT'; end if;
  atime:=(e->>'at')::timestamptz;
  if atime is null or atime>now()+interval '5 minutes' or atime<'2020-01-01'::timestamptz then raise exception 'INVALID_TIME'; end if;
  if e->>'kind'='review' and (coalesce((e->>'card')::int,-1) not between 0 and 5 or coalesce(e->>'grade','') not in ('again','good') or (e->>'grade'='good' and coalesce((e->>'full')::boolean,false)=false)) then raise exception 'INVALID_REVIEW'; end if;
  if exists(select 1 from memory_private.events where id=eid and profile_id<>p) then raise exception 'EVENT_CONFLICT'; end if;
  if not exists(select 1 from memory_private.events where id=eid) then
   r:=r+1;
   -- Only the documented event fields are persisted.
   insert into memory_private.events values(p,eid,r,jsonb_build_object('id',eid,'at',atime,'kind',e->>'kind','card',e->'card','grade',e->>'grade','full',e->'full'));
  end if;
  ack:=ack||jsonb_build_array(eid);
 end loop;
 update memory_private.profiles set revision=r where id=p and revision<>r;
 select jsonb_build_object('profile',p,'seed',seed,'revision',r,'acked',ack,'events',coalesce((select jsonb_agg(jsonb_build_object('seq',x.seq,'event',x.payload) order by x.seq) from (select seq,payload from memory_private.events where profile_id=p and seq>greatest(after_seq,0) order by seq limit 500) x),'[]'::jsonb)) into result from memory_private.profiles where id=p;
 return result;
end $$;

create function memory_private.memory_pair_create(direction text,secret_hash text) returns uuid language plpgsql security definer set search_path='' as $$
declare p uuid:=memory_private.profile(); ticket uuid;
begin
 if direction not in ('receive','share') or secret_hash !~ '^[a-f0-9]{64}$' then raise exception 'INVALID_PAIR'; end if;
 if (select count(*) from memory_private.pairs where owner_id=auth.uid() and created_at>now()-interval '15 minutes')>=10 then raise exception 'PAIR_LIMIT'; end if;
 delete from memory_private.pairs where expires_at<now()-interval '1 day';
 update memory_private.pairs set status='cancelled' where owner_id=auth.uid() and status in ('waiting','claimed');
 insert into memory_private.pairs(owner_id,owner_profile,secret_hash,direction) values(auth.uid(),p,secret_hash,direction) returning id into ticket;
 return ticket;
end $$;

create function memory_private.memory_pair_open(ticket uuid,secret text,confirm boolean default false) returns jsonb language plpgsql security definer set search_path='' as $$
declare p uuid:=memory_private.profile(); t memory_private.pairs; owner_label text;
begin
 select * into t from memory_private.pairs where id=ticket for update;
 if not found or t.secret_hash<>encode(sha256(convert_to(secret,'UTF8')),'hex') or t.expires_at<now() or t.status not in ('waiting','claimed') then raise exception 'PAIR_EXPIRED'; end if;
 if t.owner_id=auth.uid() then raise exception 'SAME_DEVICE'; end if;
 if not exists(select 1 from memory_private.devices where user_id=t.owner_id and profile_id=t.owner_profile and not revoked) then raise exception 'PAIR_EXPIRED'; end if;
 select label into owner_label from memory_private.devices where user_id=t.owner_id;
 if confirm then
  if t.direction='receive' then
   update memory_private.devices set profile_id=p where user_id=t.owner_id;
   update memory_private.pairs set status='approved',claimant=auth.uid() where id=ticket;
  else
   if t.claimant is not null and t.claimant<>auth.uid() then raise exception 'PAIR_CLAIMED'; end if;
   update memory_private.pairs set status='claimed',claimant=auth.uid() where id=ticket;
  end if;
 end if;
 return jsonb_build_object('direction',t.direction,'label',owner_label,'code',upper(left(ticket::text,6)));
end $$;

create function memory_private.memory_pair_status(ticket uuid,approve boolean default false,cancel boolean default false) returns jsonb language plpgsql security definer set search_path='' as $$
declare p uuid:=memory_private.profile(); t memory_private.pairs; d text;
begin
 select * into t from memory_private.pairs where id=ticket for update;
 if not found or (t.owner_id<>auth.uid() and t.claimant is distinct from auth.uid()) then raise exception 'PAIR_FORBIDDEN'; end if;
 if t.expires_at<now() and t.status<>'approved' then return jsonb_build_object('status','expired'); end if;
 if cancel and t.owner_id=auth.uid() and t.status in ('waiting','claimed') then update memory_private.pairs set status='cancelled' where id=ticket; return jsonb_build_object('status','cancelled'); end if;
 if approve then
  if t.owner_id<>auth.uid() or t.direction<>'share' or t.status<>'claimed' or p<>t.owner_profile then raise exception 'PAIR_FORBIDDEN'; end if;
  if not exists(select 1 from memory_private.devices where user_id=t.claimant and not revoked) then raise exception 'PAIR_FORBIDDEN'; end if;
  update memory_private.devices set profile_id=p where user_id=t.claimant;
  update memory_private.pairs set status='approved' where id=ticket;
  t.status:='approved';
 end if;
 select label into d from memory_private.devices where user_id=t.claimant;
 return jsonb_build_object('status',t.status,'label',d,'code',upper(left(ticket::text,6)));
end $$;

create function memory_private.memory_devices() returns jsonb language sql security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',user_id,'label',label,'current',user_id=auth.uid()) order by created_at),'[]') from memory_private.devices where profile_id=memory_private.profile() and not revoked
$$;
create function memory_private.memory_revoke(device uuid) returns void language plpgsql security definer set search_path='' as $$
declare p uuid:=memory_private.profile();
begin
 if device=auth.uid() then raise exception 'CURRENT_DEVICE'; end if;
 update memory_private.devices set revoked=true where user_id=device and profile_id=p;
 update memory_private.pairs set status='cancelled' where owner_id=device or claimant=device;
end $$;
create function memory_private.memory_recovery_set(secret_hash text) returns void language plpgsql security definer set search_path='' as $$
begin
 if secret_hash !~ '^[a-f0-9]{64}$' then raise exception 'INVALID_CODE'; end if;
 insert into memory_private.recovery values(memory_private.profile(),secret_hash) on conflict(profile_id) do update set secret_hash=excluded.secret_hash;
end $$;
create function memory_private.memory_recover(secret text) returns void language plpgsql security definer set search_path='' as $$
declare p uuid; current_profile uuid:=memory_private.profile();
begin
 select profile_id into p from memory_private.recovery where secret_hash=encode(sha256(convert_to(secret,'UTF8')),'hex');
 if p is null then raise exception 'RECOVERY_INVALID'; end if;
 update memory_private.devices set profile_id=p where user_id=auth.uid() and not revoked;
end $$;


-- Expose only invoker wrappers. Privileged implementations remain outside the Data API.
create function public.memory_bootstrap(seed jsonb,label text) returns uuid language sql security invoker set search_path='' as $$select memory_private.memory_bootstrap(seed,label)$$;
create function public.memory_sync(events jsonb default '[]',after_seq bigint default 0,expected_profile uuid default null) returns jsonb language sql security invoker set search_path='' as $$select memory_private.memory_sync(events,after_seq,expected_profile)$$;
create function public.memory_pair_create(direction text,secret_hash text) returns uuid language sql security invoker set search_path='' as $$select memory_private.memory_pair_create(direction,secret_hash)$$;
create function public.memory_pair_open(ticket uuid,secret text,confirm boolean default false) returns jsonb language sql security invoker set search_path='' as $$select memory_private.memory_pair_open(ticket,secret,confirm)$$;
create function public.memory_pair_status(ticket uuid,approve boolean default false,cancel boolean default false) returns jsonb language sql security invoker set search_path='' as $$select memory_private.memory_pair_status(ticket,approve,cancel)$$;
create function public.memory_devices() returns jsonb language sql security invoker set search_path='' as $$select memory_private.memory_devices()$$;
create function public.memory_revoke(device uuid) returns void language sql security invoker set search_path='' as $$select memory_private.memory_revoke(device)$$;
create function public.memory_recovery_set(secret_hash text) returns void language sql security invoker set search_path='' as $$select memory_private.memory_recovery_set(secret_hash)$$;
create function public.memory_recover(secret text) returns void language sql security invoker set search_path='' as $$select memory_private.memory_recover(secret)$$;
revoke all on all functions in schema memory_private from public,anon,authenticated;
grant usage on schema memory_private to authenticated;
revoke all on function public.memory_bootstrap(jsonb,text) from public,anon;
grant execute on function public.memory_bootstrap(jsonb,text),memory_private.memory_bootstrap(jsonb,text) to authenticated;
revoke all on function public.memory_sync(jsonb,bigint,uuid) from public,anon;
grant execute on function public.memory_sync(jsonb,bigint,uuid),memory_private.memory_sync(jsonb,bigint,uuid) to authenticated;
revoke all on function public.memory_pair_create(text,text) from public,anon;
grant execute on function public.memory_pair_create(text,text),memory_private.memory_pair_create(text,text) to authenticated;
revoke all on function public.memory_pair_open(uuid,text,boolean) from public,anon;
grant execute on function public.memory_pair_open(uuid,text,boolean),memory_private.memory_pair_open(uuid,text,boolean) to authenticated;
revoke all on function public.memory_pair_status(uuid,boolean,boolean) from public,anon;
grant execute on function public.memory_pair_status(uuid,boolean,boolean),memory_private.memory_pair_status(uuid,boolean,boolean) to authenticated;
revoke all on function public.memory_devices() from public,anon;
grant execute on function public.memory_devices(),memory_private.memory_devices() to authenticated;
revoke all on function public.memory_revoke(uuid) from public,anon;
grant execute on function public.memory_revoke(uuid),memory_private.memory_revoke(uuid) to authenticated;
revoke all on function public.memory_recovery_set(text) from public,anon;
grant execute on function public.memory_recovery_set(text),memory_private.memory_recovery_set(text) to authenticated;
revoke all on function public.memory_recover(text) from public,anon;
grant execute on function public.memory_recover(text),memory_private.memory_recover(text) to authenticated;

create index memory_devices_profile_idx on memory_private.devices(profile_id);
create index memory_pairs_owner_created_idx on memory_private.pairs(owner_id,created_at);
create index memory_pairs_owner_profile_idx on memory_private.pairs(owner_profile);
create index memory_pairs_claimant_idx on memory_private.pairs(claimant);
create index memory_pairs_expiry_idx on memory_private.pairs(expires_at);
-- A non-personal, read-only schema probe for external health monitoring.
create table public.memory_service_status(id int primary key check(id=1),schema_version int not null);
insert into public.memory_service_status values(1,1);
alter table public.memory_service_status enable row level security;
create policy memory_status_read on public.memory_service_status for select to anon,authenticated using(id=1);
revoke all on public.memory_service_status from anon,authenticated;
grant select on public.memory_service_status to anon,authenticated;
create function public.memory_health() returns jsonb language sql security invoker set search_path='' as $$select jsonb_build_object('ok',true,'schema',schema_version) from public.memory_service_status where id=1$$;
revoke all on function public.memory_health() from public;
grant execute on function public.memory_health() to anon,authenticated;
commit;
