import {shuffle,studyQueue} from './memory.mjs';
// Keep each pending card once. A harder attempt follows at least two other
// references. If only one unfinished card remains, completed references provide
// real retrieval practice between its stages instead of immediate repetition.
export function createSession(ids,memories,{rng=Math.random,setId='first',includeFuture=false,firstId=null}={}){
 const chosen=studyQueue(ids.map(id=>memories[id]),{rng,limit:10,includeFuture}).map(i=>ids[i]);
 if(firstId!==null&&ids.includes(firstId)&&!chosen.includes(firstId)){if(chosen.length>=10)chosen.pop();chosen.unshift(firstId);}
 const fill=shuffle(ids.filter(id=>!chosen.includes(id)),rng).slice(0,Math.max(0,Math.min(3,ids.length)-chosen.length));
 const pool=[...chosen,...fill],tickets=shuffle(pool,rng).map(id=>({id,stage:memories[id]?.level>=3?3:0}));
 if(firstId!==null){const i=tickets.findIndex(t=>t.id===firstId);if(i>=0)tickets.unshift(...tickets.splice(i,1));}
 return {version:4,setId,ids:pool,queue:tickets,position:0,results:[],orders:{},recent:[]};
}
export function advanceSession(batch,{repeat=false,passed=true,rng=Math.random}={}){
 const current=batch.queue.shift();batch.position++;batch.recent=[...(batch.recent||[]),current.id].slice(-2);
 if(repeat){
  const next={id:current.id,stage:passed?Math.min(3,current.stage+1):Math.max(0,current.stage-1)};
  const present=new Set(batch.queue.map(t=>t.id));
  const fill=shuffle(batch.ids.filter(id=>id!==current.id&&!present.has(id)&&!batch.recent.includes(id)),rng).slice(0,Math.max(0,2-batch.queue.length));
  batch.queue.push(...fill.map(id=>({id,stage:3})));
  const gap=Math.min(2,batch.queue.length),index=gap+Math.floor(rng()*(batch.queue.length-gap+1));
  batch.queue.splice(index,0,next);
 }
 return batch;
}
export function validSession(batch,set){
 return batch?.version===4&&batch.setId===set.id&&Array.isArray(batch.ids)&&batch.ids.length>=Math.min(3,set.ids.length)&&batch.ids.length<=Math.min(10,set.ids.length)&&new Set(batch.ids).size===batch.ids.length&&batch.ids.every(id=>set.ids.includes(id))&&Array.isArray(batch.queue)&&batch.queue.length>0&&batch.queue.length<=batch.ids.length&&new Set(batch.queue.map(t=>t.id)).size===batch.queue.length&&batch.queue.every(t=>batch.ids.includes(t.id)&&Number.isInteger(t.stage)&&t.stage>=0&&t.stage<=3)&&Array.isArray(batch.results)&&batch.results.every(r=>batch.ids.includes(r.id)&&['good','again'].includes(r.grade))&&batch.orders&&typeof batch.orders==='object'&&Number.isSafeInteger(batch.position)&&batch.position>=0;
}
