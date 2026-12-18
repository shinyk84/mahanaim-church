import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {randomUUID,createHash} from 'node:crypto';
import {project} from '../memory/sync-core.mjs';
let db;
const legacyProfile=randomUUID(),legacyEvent=reviewLegacy();
function reviewLegacy(){return {id:randomUUID(),kind:"review",card:0,grade:"good",full:true,at:"2026-12-01T03:00:00Z"};}
const users=Array.from({length:8},()=>randomUUID());
const blank=Array.from({length:6},()=>({}));
const digest=s=>createHash('sha256').update(s).digest('hex');
before(async()=>{
 db=new PGlite();
 await db.exec(`create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;grant usage on schema auth to authenticated,anon;grant execute on function auth.uid() to authenticated,anon;`);
 for(const uid of users)await db.query('insert into auth.users values($1)',[uid]);
 for(const file of (await readdir(new URL('../supabase/migrations/',import.meta.url))).filter(f=>f.endsWith('.sql')).sort()){
  if(file!=='001_memory.sql'){
   const exists=await db.query('select id from memory_private.profiles where id=$1',[legacyProfile]);
   if(!exists.rows.length){const seed=blank.map((m,i)=>i===2?{level:3,spacedPasses:7,dueAt:'2027-01-01T00:00:00Z'}:m);await db.query('insert into memory_private.profiles(id,seed,revision) values($1,$2::jsonb,1)',[legacyProfile,JSON.stringify(seed)]);await db.query('insert into memory_private.events values($1,$2,1,$3::jsonb)',[legacyProfile,legacyEvent.id,JSON.stringify(legacyEvent)]);}
  }
  await db.exec(await readFile(new URL('../supabase/migrations/'+file,import.meta.url),'utf8'));
 }
});
after(async()=>{await db?.close();});
async function as(user,sql,params=[]){
 await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[user||'']);await db.exec('set role '+(user?'authenticated':'anon'));
 try{return (await db.query(sql,params)).rows;}finally{await db.exec('reset role');}
}
const rpc=async(u,name,args=[],casts=[])=>Object.values((await as(u,`select public.${name}(${args.map((_,i)=>'$'+(i+1)+(casts[i]?'::'+casts[i]:'')).join(',')})`,args))[0])[0];
const boot=u=>rpc(u,'memory_bootstrap',[JSON.stringify(blank),'기기'],['jsonb','text']);
const sync=(u,events=[],cursor=0,p=null)=>rpc(u,'memory_sync',[JSON.stringify(events),cursor,p],['jsonb','bigint','uuid']);
const review=(card=0,grade='good',at='2026-12-01T03:00:00Z')=>({id:randomUUID(),kind:'review',card,grade,full:true,at});
test('anonymous access denied; one identity bootstraps once; private tables inaccessible',async()=>{
 await assert.rejects(()=>rpc(null,'memory_bootstrap',[JSON.stringify(blank),'x'],['jsonb','text']),/permission denied/);
 const p=await boot(users[0]);assert.equal(await boot(users[0]),p);
 await assert.rejects(()=>as(users[0],'select * from memory_private.events'),/permission denied/);
});
test('separate learners, event deduplication, full-recall guard',async()=>{
 const a=users[0],b=users[1];await boot(b);const e=review();
 let r=await sync(a,[e]);assert.equal(r.events.length,1);r=await sync(a,[e]);assert.equal(r.events.length,1);assert.equal(r.revision,1);
 assert.equal((await sync(b)).events.length,0);
 await assert.rejects(()=>sync(a,[{...review(),full:false}]),/INVALID_REVIEW/);
 await assert.rejects(()=>sync(b,[e]),/EVENT_CONFLICT/);
});
test('phone -> PC pairing requires secret and confirmation; token cannot be reused',async()=>{
 const phone=users[0],pc=users[1],secret='a'.repeat(48),old=await boot(pc);
 const ticket=await rpc(pc,'memory_pair_create',['receive',digest(secret)]);
 await assert.rejects(()=>rpc(phone,'memory_pair_open',[ticket,'wrong',true]),/PAIR_EXPIRED/);
 const preview=await rpc(phone,'memory_pair_open',[ticket,secret,false]);assert.equal(preview.direction,'receive');assert.equal((await sync(pc)).profile,old);
 await rpc(phone,'memory_pair_open',[ticket,secret,true]);assert.equal((await sync(pc)).profile,(await sync(phone)).profile);
 await assert.rejects(()=>rpc(phone,'memory_pair_open',[ticket,secret,true]),/PAIR_EXPIRED/);
});
test('PC -> phone requires approval by original PC; another user cannot approve',async()=>{
 const pc=users[2],phone=users[3],intruder=users[4];await boot(pc);await boot(phone);await boot(intruder);
 const p=(await sync(pc)).profile,secret='b'.repeat(48),ticket=await rpc(pc,'memory_pair_create',['share',digest(secret)]);
 await rpc(phone,'memory_pair_open',[ticket,secret,true]);assert.notEqual((await sync(phone)).profile,p);
 await assert.rejects(()=>rpc(intruder,'memory_pair_status',[ticket,true,false]),/PAIR_FORBIDDEN/);
 await assert.rejects(()=>rpc(phone,'memory_pair_status',[ticket,true,false]),/PAIR_FORBIDDEN/);
 await rpc(pc,'memory_pair_status',[ticket,true,false]);assert.equal((await sync(phone)).profile,p);
});
test('two devices retain both reviews and reject stale-profile uploads',async()=>{
 const a=users[0],b=users[1],p=(await sync(a)).profile;
 const e1=review(1),e2=review(2);await sync(a,[e1]);await sync(b,[e2]);const r=await sync(a);
 assert(r.events.some(x=>x.event.id===e1.id));assert(r.events.some(x=>x.event.id===e2.id));
 const stray=review(5),reply=await sync(b,[stray],999,randomUUID());assert.deepEqual(reply.acked,[]);assert(!reply.events.some(x=>x.event.id===stray.id));assert.equal(reply.profile,p);
});
test('expired QR denied; revoked device cannot read, write, or bootstrap again',async()=>{
 const pc=users[2],phone=users[3],secret='c'.repeat(48),ticket=await rpc(pc,'memory_pair_create',['share',digest(secret)]);
 await db.query("update memory_private.pairs set expires_at=now()-interval '1 second' where id=$1",[ticket]);
 await assert.rejects(()=>rpc(phone,'memory_pair_open',[ticket,secret,true]),/PAIR_EXPIRED/);
 await rpc(pc,'memory_revoke',[phone]);await assert.rejects(()=>sync(phone),/DEVICE_UNAVAILABLE/);await assert.rejects(()=>boot(phone),/DEVICE_UNAVAILABLE/);
});
test('recovery code links exact learner; rotation invalidates previous code',async()=>{
 const owner=users[0],newDevice=users[5];await boot(newDevice);const secret='d'.repeat(48);
 await rpc(owner,'memory_recovery_set',[digest(secret)]);await assert.rejects(()=>rpc(newDevice,'memory_recover',['wrong']),/RECOVERY_INVALID/);
 await rpc(newDevice,'memory_recover',[secret]);assert.equal((await sync(owner)).profile,(await sync(newDevice)).profile);
 await rpc(owner,'memory_recovery_set',[digest('e'.repeat(48))]);await assert.rejects(()=>rpc(newDevice,'memory_recover',[secret]),/RECOVERY_INVALID/);
});
test('offline reviews replay chronologically, duplicates do not inflate count, reset survives older upload',()=>{
 const first=review(0,'good','2026-12-01T03:00:00Z'),later=review(0,'good','2026-12-02T04:00:00Z');
 const r=project(blank,[later,first,first]);assert.equal(r[0].spacedPasses,1);assert.equal(r[0].dueAt,'2026-12-05T04:00:00.000Z');
 const reset={id:randomUUID(),kind:'reset',at:'2026-12-03T00:00:00Z'};assert.equal(project(blank,[reset,later,first])[0].dueAt,null);
});
test('event pagination preserves all 503 records without duplicate submissions',async()=>{
 const u=users[6];await boot(u);for(let n=0;n<503;n+=100)await sync(u,Array.from({length:Math.min(100,503-n)},()=>review()));
 const first=await sync(u),second=await sync(u,[],first.events.at(-1).seq);assert.equal(first.events.length,500);assert.equal(second.events.length,3);assert.equal(second.revision,503);
});

test('configuration returns only public credentials and refuses server secrets',async()=>{
 const {default:handler}=await import('../api/memory-config.js');
 const oldURL=process.env.MEMORY_SUPABASE_URL,oldKey=process.env.MEMORY_SUPABASE_PUBLISHABLE_KEY;
 const call=()=>{let out;handler({}, {setHeader(k,v){assert.equal(v,'no-store');},status(){return this;},json(x){out=x;}});return out;};
 try{process.env.MEMORY_SUPABASE_URL='https://example.supabase.co';
 for(const key of ['sb_secret_do-not-expose',Buffer.from('x').toString('base64url')+'.'+Buffer.from(JSON.stringify({role:'service_role'})).toString('base64url')+'.x']){process.env.MEMORY_SUPABASE_PUBLISHABLE_KEY=key;assert.deepEqual(call(),{enabled:false});}
 process.env.MEMORY_SUPABASE_PUBLISHABLE_KEY='sb_publishable_test';assert.equal(call().enabled,true);
 }finally{if(oldURL===undefined)delete process.env.MEMORY_SUPABASE_URL;else process.env.MEMORY_SUPABASE_URL=oldURL;if(oldKey===undefined)delete process.env.MEMORY_SUPABASE_PUBLISHABLE_KEY;else process.env.MEMORY_SUPABASE_PUBLISHABLE_KEY=oldKey;}
});

test('health query exposes only the schema probe, with no anonymous write permission',async()=>{
 assert.deepEqual(await rpc(null,'memory_health'),{ok:true,schema:1});
 await assert.rejects(()=>as(null,'update public.memory_service_status set schema_version=99'),/permission denied/);
 const rows=await db.query("select count(*)::int as n from pg_proc p join pg_namespace s on s.oid=p.pronamespace where s.nspname='public' and p.proname like 'memory_%' and prosecdef");
 assert.equal(rows.rows[0].n,0);
});

test('live-schema upgrade preserves the first six baselines and existing events',async()=>{
 const row=(await db.query('select seed,revision from memory_private.profiles where id=$1',[legacyProfile])).rows[0];
 assert.equal(row.seed.length,55);assert.equal(row.seed[2].spacedPasses,7);assert.equal(row.revision,1);
 const event=(await db.query('select payload from memory_private.events where id=$1',[legacyEvent.id])).rows[0];assert.equal(event.payload.id,legacyEvent.id);
});
test('new-set references synchronize through the same isolated learner history',async()=>{
 const u=users[7];await boot(u);const e=review(54);const reply=await sync(u,[e]);assert.equal(reply.seed.length,55);assert.equal(project(reply.seed,reply.events.map(r=>r.event))[54].level,3);
 await assert.rejects(()=>sync(u,[review(55)]),/INVALID_REVIEW/);
});
