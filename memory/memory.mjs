// A transparent starter schedule, not FSRS and not a guarantee of permanent memory.
export const INTERVALS=[1,3,7,14,30,60];
export function localDay(now=new Date()){return `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`;}
export function addDays(now,days){const d=new Date(now);d.setDate(d.getDate()+days);return d;}
const integer=(n,max=100000)=>Number.isSafeInteger(n)&&n>=0?Math.min(n,max):0;
const validDate=s=>typeof s==='string'&&Number.isFinite(Date.parse(s));
export function cleanMemory(v){v=v||{};return {level:integer(v.level,3),interval:integer(v.interval,INTERVALS.length-1),spacedPasses:integer(v.spacedPasses),streak:integer(v.streak),lastDay:/^\d{4}-\d{2}-\d{2}$/.test(v.lastDay)?v.lastDay:null,dueAt:validDate(v.dueAt)?v.dueAt:null,history:Array.isArray(v.history)?v.history.filter(h=>validDate(h.at)&&['again','hard','good'].includes(h.grade)).slice(-100):[],selfRecall:true};}
export function isDue(v,now=new Date()){return !!v?.dueAt&&Date.parse(v.dueAt)<=now.getTime();}
export function gradeMemory(value,grade,{now=new Date(),assisted=false,fullRecall=false,dayOffset=null}={}){const m=cleanMemory(value),today=dayOffset===null?localDay(now):new Date(now.getTime()+dayOffset*60000).toISOString().slice(0,10),nextDay=(date,days)=>dayOffset===null?addDays(date,days):new Date(date.getTime()+days*86400000);if(!['again','hard','good'].includes(grade))throw Error('Invalid grade');let kind='practice';
 if(grade==='again'){m.level=0;m.interval=0;m.streak=0;m.dueAt=new Date(now.getTime()+10*60000).toISOString();kind='relearn';}
 else if(grade==='hard'||assisted){const soon=nextDay(now,1);if(!m.dueAt||isDue(m,now)||Date.parse(m.dueAt)>soon.getTime())m.dueAt=soon.toISOString();kind='supported';}
 else if(fullRecall&&m.level<3){m.level=3;m.interval=0;m.lastDay=today;m.dueAt=nextDay(now,1).toISOString();kind='learned';}
 else if(m.level<3){m.level++;if(m.level===3){m.interval=0;m.lastDay=today;m.dueAt=nextDay(now,1).toISOString();kind='learned';}else{m.dueAt=new Date(now.getTime()+10*60000).toISOString();kind='step';}}
 else if(isDue(m,now)&&today!==m.lastDay){m.spacedPasses++;m.streak++;m.interval=Math.min(m.interval+1,INTERVALS.length-1);m.lastDay=today;m.dueAt=nextDay(now,INTERVALS[m.interval]).toISOString();kind='spaced';}
 else kind='early';
 m.history.push({at:now.toISOString(),grade,assisted,kind});m.history=m.history.slice(-100);return {memory:m,kind};}
export function memoryLabel(m){m=cleanMemory(m);return m.level===3?(m.spacedPasses?`간격 복습 ${m.spacedPasses}회`:'첫 암송 연습 완료'):`가림 연습 ${m.level} / 3`;}
export function dueLabel(m,now=new Date()){if(!m?.dueAt)return '아직 복습 일정이 없어요';if(isDue(m,now))return '지금 복습해요';const d=new Date(m.dueAt);return `${d.getMonth()+1}월 ${d.getDate()}일 ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')} 복습`;}
export function shuffle(values,rng=Math.random){const out=[...values];for(let i=out.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[out[i],out[j]]=[out[j],out[i]];}return out;}
export function studyQueue(memories,{now=new Date(),includeFuture=false,onlyDue=false,limit=10,rng=Math.random}={}){const ids=memories.map((_,i)=>i),due=shuffle(ids.filter(i=>isDue(memories[i],now)),rng),newCards=shuffle(ids.filter(i=>!memories[i]?.dueAt),rng),future=includeFuture?shuffle(ids.filter(i=>memories[i]?.dueAt&&!isDue(memories[i],now)),rng):[];return [...due,...(onlyDue?[]:newCards),...(onlyDue?[]:future)].slice(0,limit);}
export function maskReference(reference,level=0,rng=Math.random){const m=reference.match(/^(.*?)\s+(\d+):(\d+(?:[–-]\d+)?)$/);if(!m)return[{word:reference,hidden:true}];const hidden=level>=2?[0,1,2]:shuffle([0,1,2],rng).slice(0,level===1?2:1);return m.slice(1).map((word,i)=>({word,hidden:hidden.includes(i)}));}
export function maskParts(parts,level,mistakes={},successes={},rng=Math.random){const hiddenLines=new Set(shuffle(parts.map((_,i)=>i),rng).slice(0,Math.ceil(parts.length/2)));let offset=0;return parts.map((part,line)=>{const words=part.split(/\s+/),ranked=words.map((_,i)=>({i,score:(mistakes[offset+i]||0)/(1+(successes[offset+i]||0))})).sort((a,b)=>b.score-a.score||a.i-b.i),target=ranked[0]?.score?ranked[0].i:Math.floor(rng()*words.length);offset+=words.length;const partialWords=new Set(shuffle(words.map((_,i)=>i),rng).slice(0,Math.ceil(words.length/2)));return words.map((word,i)=>({word,hidden:level>=2||(level===1&&(parts.length===1?partialWords.has(i):hiddenLines.has(line)))||i===target}));});}

export const FIRST_SET_IDS=[0,1,2,3,4,5];
export const PASSAGE_GROUPS={1:[9,4,3,7],2:[3,3,4],3:[5,2,5,4],4:[3,4],5:[4,3,3,5],6:[4,4,6,4,5,2]};
export function passageParts(verse){const words=verse.text.trim().split(/\s+/),groups=PASSAGE_GROUPS[verse.v];if(!groups||groups.reduce((a,b)=>a+b,0)!==words.length)return [verse.text];let at=0;return groups.map(count=>words.slice(at,at+=count).join(' '));}

export function reviewDelayLabel(dueAt,now=new Date()){
 if(!dueAt)return '일정을 확인해요';
 const minutes=Math.max(0,Math.ceil((Date.parse(dueAt)-now.getTime())/60000));
 if(minutes===0)return '지금 다시 나와요';
 if(minutes>=1440)return Math.ceil(minutes/1440)+'일 후 다시 나와요';
 if(minutes>=60)return Math.ceil(minutes/60)+'시간 후 다시 나와요';
 return minutes+'분 후 다시 나와요';
}
export function previewReview(value,grade,options={}){const now=options.now||new Date();const result=gradeMemory(value,grade,{...options,now});return {label:reviewDelayLabel(result.memory.dueAt,now),dueAt:result.memory.dueAt,kind:result.kind};}

export const MASK_STAGES=[.3,.5,.8,1];
export function makeMaskOrders(parts,mistakes={},successes={},rng=Math.random){let offset=0;return parts.map(p=>{const words=p.split(/\s+/),order=shuffle(words.map((_,i)=>i),rng);order.sort((a,b)=>(mistakes[offset+b]||0)/(1+(successes[offset+b]||0))-(mistakes[offset+a]||0)/(1+(successes[offset+a]||0)));offset+=words.length;return order;});}
export function progressiveMask(parts,stage,orders){const ratio=MASK_STAGES[Math.max(0,Math.min(3,stage))];return parts.map((p,line)=>{const words=p.split(/\s+/),o=orders?.[line],valid=Array.isArray(o)&&o.length===words.length&&new Set(o).size===words.length&&o.every(i=>Number.isInteger(i)&&i>=0&&i<words.length),order=valid?o:words.map((_,i)=>i),count=ratio===1?words.length:Math.min(words.length-1,Math.max(1,Math.ceil(words.length*ratio))),hidden=new Set(order.slice(0,count));return words.map((word,i)=>({word,hidden:hidden.has(i)}));});}
