import {createClient} from './vendor.js';
import {project} from './sync-core.mjs';
export class MemoryCloud {
 constructor({key,seed,apply,status}){
  this.key=key+'-cloud-v1';this.apply=apply;this.status=status;
  let old;try{old=JSON.parse(localStorage.getItem(this.key));}catch{}
  if(!old)this.write({seed,events:[],pending:[],cursor:0,profile:null});
  this.status('기기에 저장됨');
 }
 read(){const data=JSON.parse(localStorage.getItem(this.key));data.pending=[];for(let i=0;i<localStorage.length;i++){const key=localStorage.key(i);if(key?.startsWith(this.key+'-event-')){try{data.pending.push(JSON.parse(localStorage.getItem(key)));}catch{}}}return data;}
 write(data){const {pending,...stored}=data;const json=JSON.stringify(stored);if(localStorage.getItem(this.key)!==json)localStorage.setItem(this.key,json);}
 async init(){
  try{
   const r=await fetch('/api/memory-config',{cache:'no-store'}),config=await r.json();
   if(!r.ok||!config.enabled){this.disabled=true;return false;}
   this.client??=createClient(config.url,config.key,{auth:{storageKey:this.key+'-auth',persistSession:true,autoRefreshToken:true,detectSessionInUrl:false}});
   const initialize=async()=>{
   const {data,error}=await this.client.auth.getSession();if(error)throw error;
   if(!data.session){const result=await this.client.auth.signInAnonymously();if(result.error)throw result.error;}
   await this.rpc('memory_bootstrap',{seed:this.read().seed,label:/Mobile|Android|iPhone/i.test(navigator.userAgent)?'스마트폰':'PC'});
   this.initialized=true;
   };
   if(navigator.locks)await navigator.locks.request(this.key+'-init',initialize);else await initialize();
   await this.sync();return true;
  }catch(error){this.failed(error);return false;}
 }
 async rpc(name,args={}){const {data,error}=await this.client.rpc(name,args);if(error)throw error;return data;}
 record(event){
  const item={id:crypto.randomUUID(),at:new Date().toISOString(),...event};localStorage.setItem(this.key+'-event-'+item.id,JSON.stringify(item));
  this.status('기기에 저장됨 · 연결되면 동기화해요');
  void this.sync();
 }
 failed(error){this.lastError=error;this.status(error?.message?.includes('DEVICE_UNAVAILABLE')?'기기 연결이 해제됐어요':'기기에 저장됨 · 동기화 대기');}
 async sync(){
  if(!this.client||!this.initialized)return false;
  if(this.running)return this.running;
  const run=async()=>{
   try{
    this.status('동기화 중…');
    let more=true,changed=false;
    while(more){
     const before=this.read(),reply=await this.rpc('memory_sync',{events:before.pending.slice(0,100),after_seq:before.cursor,expected_profile:before.profile});
     // A paired device changes learner. Its former queue must never be imported.
     let data=this.read();
     if(data.profile&&data.profile!==reply.profile){
      localStorage.setItem(this.key+'-backup-'+Date.now(),JSON.stringify(data));
      for(const e of before.pending)localStorage.removeItem(this.key+'-event-'+e.id);
      data={seed:reply.seed,events:[],pending:[],cursor:0,profile:reply.profile};
      this.write(data);changed=true;continue;
     }
     data.profile=reply.profile;data.seed=reply.seed;
     const acknowledged=new Set(reply.acked);for(const id of acknowledged)localStorage.removeItem(this.key+'-event-'+id);data.pending=data.pending.filter(e=>!acknowledged.has(e.id));
     const known=new Set(data.events.map(e=>e.id));
     for(const row of reply.events){if(!known.has(row.event.id)){data.events.push(row.event);known.add(row.event.id);}data.cursor=Math.max(data.cursor,row.seq);}
     this.write(data);
     more=data.pending.length>0||data.cursor<reply.revision;
    }
    const data=this.read();this.apply(project(data.seed,[...data.events,...data.pending]),{changed});
    this.lastError=null;this.status('동기화됨');return true;
   }catch(error){this.failed(error);return false;}
  };
  this.running=(navigator.locks?navigator.locks.request(this.key,run):run()).finally(()=>{this.running=null;});return this.running;
 }
 async ready(){if(this.disabled)throw Error('NOT_CONFIGURED');if(!this.initialized&&!await this.init())throw this.lastError||Error('OFFLINE');if(!await this.sync())throw this.lastError||Error('OFFLINE');}
 backup(){return {version:1,exportedAt:new Date().toISOString(),cards:project(this.read().seed,[...this.read().events,...this.read().pending])};}
}
