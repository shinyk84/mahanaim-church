-- Preserve the original six card IDs and append the supplied sets.
begin;
update memory_private.profiles p
set seed=(select jsonb_agg(coalesce(p.seed->i,'{}'::jsonb) order by i) from generate_series(0,54) i)
where jsonb_array_length(p.seed)<55;
create or replace function memory_private.memory_bootstrap(seed jsonb, label text) returns uuid language plpgsql security definer set search_path='' as $$
declare p uuid;
begin
 if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
 -- Serialize simultaneous first opens of the same anonymous identity.
 perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,0));
 if exists(select 1 from memory_private.devices where user_id=auth.uid()) then return memory_private.profile(); end if;
 if jsonb_typeof(seed)<>'array' or (jsonb_array_length(seed)<6 or jsonb_array_length(seed)>55) or octet_length(seed::text)>2000000 then raise exception 'INVALID_SEED'; end if;
 seed:=(select jsonb_agg(coalesce(seed->i,'{}'::jsonb) order by i) from generate_series(0,54) i);
 insert into memory_private.profiles(seed) values(seed) returning id into p;
 insert into memory_private.devices(user_id,profile_id,label) values(auth.uid(),p,left(coalesce(nullif(label,''),'내 기기'),60));
 return p;
end $$;

create or replace function memory_private.memory_sync(events jsonb default '[]', after_seq bigint default 0,expected_profile uuid default null) returns jsonb language plpgsql security definer set search_path='' as $$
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
  if e->>'kind'='review' and (coalesce((e->>'card')::int,-1) not between 0 and 54 or coalesce(e->>'grade','') not in ('again','good') or (e->>'grade'='good' and coalesce((e->>'full')::boolean,false)=false)) then raise exception 'INVALID_REVIEW'; end if;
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

commit;
