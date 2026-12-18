import {test} from 'node:test';
import assert from 'node:assert/strict';
import {SETS,CARD_COUNT} from '../memory/catalog.mjs';
import {NODES,clean,fresh} from '../memory/core.mjs';
import {MASK_STAGES,cleanMemory} from '../memory/memory.mjs';
import {project} from '../memory/sync-core.mjs';
import {createSession,advanceSession,validSession} from '../memory/interleave.mjs';
const rng=()=>{let n=123456;return()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296);};
const blank=()=>Array.from({length:CARD_COUNT},()=>cleanMemory());
test('five sets match the supplied sections and keep all existing reference IDs',()=>{
 assert.equal(CARD_COUNT,55);assert.equal(NODES.length,55);
 assert.deepEqual(SETS.map(s=>s.ids.length),[6,13,20,14,10]);
 assert.deepEqual(NODES.slice(0,6).map(n=>n.ref),['창세기 1:27','창세기 1:28','창세기 2:7','창세기 3:1–6','로마서 3:23','요한복음 8:44']);
 assert.equal(new Set(SETS.flatMap(s=>s.ids)).size,55);
 assert.equal(new Set(NODES.map(n=>`${n.book}:${n.ch}:${n.v}:${n.v2||n.v}`)).size,55);
 assert(SETS[1].ids.some(id=>NODES[id].ref==='누가복음 16:19–31'));
 assert(SETS[3].ids.some(id=>NODES[id].ref==='요한복음 14:26–27'));
 assert(SETS[4].ids.some(id=>NODES[id].ref==='누가복음 24:25–27'));
 assert.deepEqual(MASK_STAGES,[.3,.5,.8,1]);
});
test('old local and cloud memories retain their original values while new references start empty',()=>{
 const value=fresh();value.nodes=value.nodes.slice(0,10);value.nodes[3].groupMemory={...cleanMemory(),level:3,spacedPasses:4,dueAt:'2027-01-01T00:00:00Z'};
 const upgraded=clean(value);assert.equal(upgraded.nodes.length,55);assert.equal(upgraded.nodes[3].groupMemory.spacedPasses,4);
 const seed=blank().slice(0,6);seed[3]=value.nodes[3].groupMemory;const cards=project(seed,[]);assert.equal(cards.length,55);assert.equal(cards[3].spacedPasses,4);assert.equal(cards[54].dueAt,null);
});
test('fresh cards advance through all mask stages with at least two other references in between',()=>{
 const random=rng(),batch=createSession(SETS[0].ids,blank(),{rng:random}),seen=new Map(),stages=new Map();let count=0;
 while(batch.queue.length&&count<200){
  const t={...batch.queue[0]};if(seen.has(t.id))assert(count-seen.get(t.id)>=3,JSON.stringify({t,count,previous:seen.get(t.id)}));seen.set(t.id,count++);
  if(!batch.results.some(r=>r.id===t.id)){const values=stages.get(t.id)||[];values.push(t.stage);stages.set(t.id,values);}
  if(t.stage===3){batch.results=batch.results.filter(r=>r.id!==t.id);batch.results.push({id:t.id,grade:'good'});}
  advanceSession(batch,{repeat:t.stage<3,rng:random});
 }
 assert(count<200);assert.equal(batch.results.length,6);for(const stagesForCard of stages.values())assert.deepEqual(stagesForCard,[0,1,2,3]);
});
test('one unfinished card uses other references instead of back-to-back escalation',()=>{
 const memories=blank();for(const id of SETS[0].ids)if(id!==0)memories[id].level=3;
 const random=rng(),batch=createSession(SETS[0].ids,memories,{rng:random});let last=-1,steps=0,seen=new Map();
 while(batch.queue.length&&steps<100){const t=batch.queue[0];assert.notEqual(t.id,last);if(seen.has(t.id))assert(steps-seen.get(t.id)>=3);seen.set(t.id,steps++);last=t.id;if(t.stage===3){batch.results=batch.results.filter(r=>r.id!==t.id);batch.results.push({id:t.id,grade:'good'});}advanceSession(batch,{repeat:t.stage<3,rng:random});}
 assert(steps<100);assert.equal(batch.results.length,6);
});
test('a forgotten partial card returns later with more hints and survives reload',()=>{
 const random=rng(),batch=createSession(SETS[1].ids,blank(),{setId:SETS[1].id,rng:random});batch.queue[0].stage=2;const id=batch.queue[0].id;
 advanceSession(batch,{repeat:true,passed:false,rng:random});const next=batch.queue.findIndex(t=>t.id===id);assert(next>=2);assert.equal(batch.queue[next].stage,1);
 const resumed=JSON.parse(JSON.stringify(batch));assert(validSession(resumed,SETS[1]));assert(!validSession(resumed,SETS[2]));assert.equal(batch.results.length,0);
});
test('interleaving completes all five sets without losing or duplicating references',()=>{
 for(const set of SETS){const random=rng(),batch=createSession(set.ids,blank(),{setId:set.id,rng:random});let i=0;
  while(batch.queue.length&&i++<1000){const t=batch.queue[0];if(t.stage===3){batch.results=batch.results.filter(r=>r.id!==t.id);batch.results.push({id:t.id,grade:'good'});}advanceSession(batch,{repeat:t.stage<3,rng:random});}
  assert(i<1000);assert.equal(new Set(batch.results.map(r=>r.id)).size,Math.min(10,set.ids.length));
 }
});

test('large sets draw at most ten cards, favor due and new cards, and honor a selected reference',()=>{
 const set=SETS[2],memories=blank();for(const id of set.ids){memories[id].level=3;memories[id].dueAt='2099-01-01T00:00:00Z';}const due=set.ids[5];memories[due].dueAt='2020-01-01T00:00:00Z';
 const batch=createSession(set.ids,memories,{setId:set.id,rng:rng()});assert(batch.ids.includes(due));assert(batch.ids.length>=3&&batch.ids.length<=10);assert(validSession(batch,set));
 const target=set.ids.at(-1),direct=createSession(set.ids,memories,{setId:set.id,firstId:target,includeFuture:true});assert.equal(direct.queue[0].id,target);
});
