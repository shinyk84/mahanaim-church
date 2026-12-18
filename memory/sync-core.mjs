import {CARD_COUNT} from './catalog.mjs';
import {cleanMemory,gradeMemory} from './memory.mjs';
export function project(seed,events){
 let cards=Array.from({length:CARD_COUNT},(_,i)=>cleanMemory(seed?.[i]));
 const unique=new Map(events.map(e=>[e.id,e]));
 for(const e of [...unique.values()].sort((a,b)=>Date.parse(a.at)-Date.parse(b.at)||a.id.localeCompare(b.id))){
  if(e.kind==='reset') cards=cards.map(()=>cleanMemory());
  else if(Number.isInteger(e.card)&&e.card>=0&&e.card<CARD_COUNT&&['again','good'].includes(e.grade))
   cards[e.card]=gradeMemory(cards[e.card],e.grade,{now:new Date(e.at),fullRecall:!!e.full,dayOffset:540}).memory;
 }
 return cards;
}
export const randomSecret=()=>Array.from(crypto.getRandomValues(new Uint8Array(24)),n=>n.toString(16).padStart(2,'0')).join('');
export async function hash(secret){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(secret))),n=>n.toString(16).padStart(2,'0')).join('');}
