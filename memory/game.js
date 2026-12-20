import {SETS} from './catalog.mjs';
import {createSession,advanceSession,validSession} from './interleave.mjs';
import {MemoryCloud} from './cloud.mjs';
import {cloudMenu} from './cloud-ui.mjs';
import{KEY,NODES,fresh,clean}from './core.mjs';
import{cleanMemory,gradeMemory,isDue,dueLabel,studyQueue,previewReview,MASK_STAGES,makeMaskOrders,progressiveMask}from './memory.mjs';
const $=s=>document.querySelector(s),esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ACTIVE=KEY+'-memory-demo';let profile=KEY,demo=false,state,selected=null,session=null,epoch=0,activeMix=false,batch=null;
try{const key=sessionStorage.getItem(ACTIVE);if(key?.startsWith(KEY+'-memory-try-')){profile=key;demo=true;}}catch{}
try{state=clean(JSON.parse(localStorage.getItem(profile)));}catch{state=fresh();}
// Retain old course records for migration; the current journey has no levels.
const cache=new Map();
let setId='first';try{setId=localStorage.getItem(KEY+'-selected-set')||'first';}catch{}
const activeSet=()=>SETS.find(s=>s.id===setId)||SETS[0];
const batchKey=(set=activeSet())=>profile+'-mix-v4-'+set.id;
const allMemories=()=>NODES.map((_,i)=>memory(i));
function clearBatches(){for(const set of SETS){const key=KEY+'-mix-v4-'+set.id;localStorage.removeItem(key);sessionStorage.removeItem(key);}sessionStorage.removeItem(KEY+'-mix-batch');}

function save(){try{localStorage.setItem(profile,JSON.stringify(state));}catch{$('#save-status').textContent='기록을 저장하지 못했어요.';}}
function memory(id){return cleanMemory(id===3?state.nodes[id].groupMemory:state.nodes[id].memory);}
function resize(){document.documentElement.style.setProperty('--screen',(window.visualViewport?.height||innerHeight)+'px');}addEventListener('resize',resize);window.visualViewport?.addEventListener('resize',resize);resize();
function mission(text){$('#app').dataset.focus=selected===null?'false':'true';$('#mission-title').textContent=text;}
function sync(){$('#save-status').hidden=demo;$('#profile-badge').hidden=!demo;$('#set-context').hidden=selected===null;$('#set-context').textContent=activeSet().label;document.title='구원의 길 · 말씀 암송';}
function queue(){return activeSet().ids.filter(i=>isDue(memory(i))).sort((a,b)=>Date.parse(memory(a).dueAt)-Date.parse(memory(b).dueAt));}
function button(id,text,primary=true){return '<button class="'+(primary?'primary':'secondary')+'" id="'+id+'">'+text+'</button>';}
function readBatch(set=activeSet()){
 const key=batchKey(set);
 for(const storage of [localStorage,sessionStorage]){
  try{const b=JSON.parse(storage.getItem(key));if(!validSession(b,set))continue;
   if(storage===sessionStorage){localStorage.setItem(key,JSON.stringify(b));sessionStorage.removeItem(key);}
   return b;
  }catch{}
 }
 return null;
}
function saveBatch(){const key=batchKey();if(batch)localStorage.setItem(key,JSON.stringify(batch));else localStorage.removeItem(key);sessionStorage.removeItem(key);}
function startMix(includeFuture=false){batch=readBatch()||createSession(activeSet().ids,allMemories(),{setId:activeSet().id,includeFuture});saveBatch();activeMix=true;nextMix();}
function nextMix(){if(!batch?.queue.length){mixDone();return;}activeMix=true;openPlace(batch.queue[0].id,false,true);}
function mixDone(){const finished=batch,results=Array.isArray(finished?.results)?finished.results:[],total=finished?.ids.length||results.length,remembered=results.filter(r=>r.grade==='good').length;batch=null;saveBatch();activeMix=false;epoch++;selected=null;session=null;sync();mission('이번 암송을 마쳤어요.');$('#app').dataset.summary='true';$('#dock').innerHTML='<div class="set-summary"><h2>이번 암송 결과</h2><p class="summary-count">'+total+'묶음 확인 · 암기 완료 '+remembered+' · 다시 암기 '+(results.length-remembered)+'</p><div class="summary-schedule" aria-label="세트 복습 일정">'+results.map(r=>'<div class="summary-item"><strong>'+NODES[r.id].ref+'</strong><span>'+(r.grade==='good'?'암기 완료':'다시 암기')+'</span><time>'+dueLabel(memory(r.id))+'</time></div>').join('')+'</div><div class="actions">'+button('mix-home','목록으로')+(queue().length?button('due-now','복습할 말씀 보기',false):'')+'</div></div>';$('#mix-home').onclick=home;if($('#due-now'))$('#due-now').onclick=()=>startMix(false,true);resize();}
function home(){
 $('#app').dataset.summary='false';epoch++;selected=null;session=null;activeMix=false;batch=null;sync();
 const set=activeSet(),available=studyQueue(set.ids.map(memory),{limit:100}),resume=readBatch(),due=queue(),verseCount=set.ids.reduce((n,id)=>n+(NODES[id].v2||NODES[id].v)-NODES[id].v+1,0);
 mission('암송할 세트를 골라요.');
 $('#dock').innerHTML='<div class="memory-home"><div class="set-picker" aria-label="암송 세트">'+SETS.map(item=>'<button class="set-choice" data-set="'+item.id+'" aria-pressed="'+(item.id===set.id)+'"><strong>'+item.label+'</strong><span>'+esc(item.title)+'</span></button>').join('')+'</div><p class="eyebrow">'+set.label+' · '+set.ids.length+'묶음 · '+verseCount+'절</p><h1>'+esc(set.title)+'</h1><div class="actions">'+(resume?button('mix-start','이어서 암송'):available.length?button('mix-start',due.length?'복습 시작':'암송 시작'):button('mix-preview','섞어서 연습하기',false))+'</div>'+scheduledList()+'</div>';
 document.querySelectorAll('[data-set]').forEach(b=>b.onclick=()=>{setId=b.dataset.set;try{localStorage.setItem(KEY+'-selected-set',setId);}catch{}home();});
 if($('#mix-start'))$('#mix-start').onclick=()=>startMix();if($('#mix-preview'))$('#mix-preview').onclick=()=>startMix(true);resize();
}
function scheduledList(){const list=activeSet().ids.map(i=>({n:NODES[i],i,m:memory(i)})).filter(x=>x.m.dueAt).sort((a,b)=>Date.parse(a.m.dueAt)-Date.parse(b.m.dueAt));return list.length?'<details class="schedule"><summary>복습 일정 · '+list.length+'</summary><div class="review-list" aria-label="복습 일정">'+list.map(x=>'<button class="review-item" data-review="'+x.i+'"><strong>'+x.n.ref+'</strong><span>'+dueLabel(x.m)+'</span></button>').join('')+'</div></details>':'';}
$('#dock').addEventListener('click',e=>{const b=e.target.closest('[data-review]');if(b)openPlace(+b.dataset.review,true);});
async function load(id,guide=false){const key=id+':'+guide;if(cache.has(key))return cache.get(key);const n=NODES[id],params=new URLSearchParams({book:n.book,ch:n.ch,v1:guide?n.guide.v1:n.v,v2:guide?n.guide.v2:(n.v2||n.v)}),r=await fetch('/api/verses?'+params),data=await r.json();const count=guide?n.guide.v2-n.guide.v1+1:(n.v2||n.v)-n.v+1,start=guide?n.guide.v1:n.v;if(!r.ok||data.translation!=='개역개정'||data.verses?.length!==count||!data.verses.every((v,i)=>v.v===start+i&&typeof v.text==='string'&&v.text.trim()))throw Error();cache.set(key,data);return data;}
async function openPlace(id,review=false,fromMix=false){if(!fromMix){batch=createSession(activeSet().ids,allMemories(),{setId:activeSet().id,firstId:id,includeFuture:true});activeMix=true;saveBatch();}$('#app').dataset.summary='false';const token=++epoch;selected=id;session=null;sync();mission('말씀을 펼쳐요.');$('#dock').innerHTML='<p class="loading">말씀을 불러오는 중이에요.</p>';resize();try{const[data,guide]=await Promise.all([load(id),NODES[id].guide&&!NODES[id].v2?load(id,true):null]);if(token!==epoch)return;session={id,data,guide,parts:data.verses.map(v=>v.text),revealed:false,assisted:false,whole:false};save();drawCard();}catch{if(token!==epoch)return;mission('말씀을 불러오지 못했어요.');$('#dock').innerHTML='<p>인터넷 연결을 확인해요.</p><div class="actions">'+button('retry','다시 불러오기')+button('back','목록',false)+'</div>';$('#retry').onclick=()=>openPlace(id,review,fromMix);bindBack();}}
function head(ref=NODES[session.id].ref){const stage=session.stage===3?'전체 가림':Math.round(MASK_STAGES[session.stage||0]*100)+'% 가림';return '<div class="card-progress"><span class="batch-position">'+'완료 '+new Set(batch.results.map(r=>r.id)).size+' / '+batch.ids.length+'</span><span class="memory-meta">'+stage+'</span>'+button('back','목록',false)+'</div><div class="dock-head"><h2 class="reference-title">'+esc(ref)+'</h2>'+(session.data.verses.length>1?'<span class="passage-count">'+session.data.verses.length+'절 묶음</span>':'')+'</div>';}
function bindBack(){if($('#back'))$('#back').onclick=home;resize();}
function verseNumber(index){return session.data.verses.length>1?'<span class="verse-number">'+session.data.verses[index].v+'절</span> ':'';}
function drawCard(requestedStage){session.mode='memory';session.revealed=false;session.assisted=false;const m=memory(session.id),saved=batch?.queue[0]?.stage??null,stage=Number.isInteger(requestedStage)?Math.max(0,Math.min(3,requestedStage)):saved!==null?Math.max(0,Math.min(3,saved)):m.level>=3?3:0,whole=stage===3;session.stage=stage;session.whole=whole;if(!session.maskOrders)session.maskOrders=batch.orders[session.id]||makeMaskOrders(session.parts,state.nodes[session.id].mistakes,state.nodes[session.id].successes);batch.orders[session.id]=session.maskOrders;saveBatch();mission(whole?'말씀 전체와 장·절을 소리 내어 떠올려요.':'빈 부분을 떠올리며 말씀 전체를 읽어요.');const masked=progressiveMask(session.parts,stage,session.maskOrders);$('#dock').innerHTML=head('장·절을 떠올려요')+'<div class="memory-body" id="memory-body">'+(whole?'<div class="whole-memory"><p>'+esc(NODES[session.id].theme)+'</p><p class="recall-prompt">말씀과 장절을<br>떠올려요.</p></div>':masked.map((line,i)=>'<p class="memory-line">'+verseNumber(i)+line.map(w=>w.hidden?'<span class="memory-blank" data-word="'+i+'-'+line.indexOf(w)+'" aria-label="가린 부분"><span class="mask-measure" aria-hidden="true">'+esc(w.word)+'</span></span>':esc(w.word)).join(' ')+'</p>').join(''))+'</div><div class="memory-controls">'+button('reveal','정답 확인')+'</div>';$('#memory-body').classList.toggle('passage-body',session.data.verses.length>1);$('.reference-title').innerHTML='<span class="reference-mask" aria-label="성경 이름과 장절 전체 가림">장절</span>';$('#reveal').onclick=reveal;bindBack();}
function wholeChallenge(){if(!session?.revealed)return;advancePractice(true);}
function reveal(){
 session.revealed=true;$('.reference-title').textContent=NODES[session.id].ref;
 $('#memory-body').innerHTML=session.parts.map((p,i)=>'<p class="memory-line answer">'+verseNumber(i)+esc(p)+'</p>').join('');
 mission(session.whole?'본문 전체와 장·절을 기억했나요?':'기억한 정도를 고르면 다른 말씀이 나와요.');
 $('.memory-controls').innerHTML='<div class="rating-grid"><button class="rating again" data-grade="again"><strong>다시 암기</strong>'+(session.whole?'<span id="again-delay"></span>':'')+'</button>'+(session.whole?'<button class="rating good" data-grade="good"><strong>암기 완료</strong><span id="good-delay"></span></button>':'<button class="rating good" id="whole-challenge"><strong>기억했어요</strong><span>다음 말씀으로</span></button>')+'</div>';
 updateReviewLabels();document.querySelectorAll('[data-grade]').forEach(b=>b.onclick=()=>grade(b.dataset.grade));if($('#whole-challenge'))$('#whole-challenge').onclick=wholeChallenge;resize();
}
function advancePractice(passed){if(!session?.revealed||!batch)return;session.revealed=false;advanceSession(batch,{repeat:true,passed});saveBatch();nextMix();}

function updateReviewLabels(){if(!session?.revealed)return;const now=new Date(),options={now,assisted:false,fullRecall:true,dayOffset:540};if($('#again-delay'))$('#again-delay').textContent=previewReview(memory(session.id),'again',options).label;if($('#good-delay'))$('#good-delay').textContent=previewReview(memory(session.id),'good',options).label;}
setInterval(updateReviewLabels,30000);

function grade(value){
 if(!session?.revealed||!batch)return;if(!session.whole){advancePractice(value!=='again');return;}
 session.revealed=false;const id=session.id,n=state.nodes[id];
 if(!demo){try{cloud.record({kind:'review',card:id,grade:value,full:true});}catch{$('#save-status').textContent='저장 공간이 부족해요. 기록을 보관한 뒤 공간을 확보해 주세요.';session.revealed=true;return;}}
 const result=gradeMemory(memory(id),value,{fullRecall:true,assisted:false,dayOffset:540});
 if(id===3)n.groupMemory=result.memory;else n.memory=result.memory;
 if(result.memory.level===3){n.recalled=true;n.lastRecall??=result.memory.lastDay;}
 batch.results=batch.results.filter(r=>r.id!==id);batch.results.push({id,grade:value,at:new Date().toISOString()});
 advanceSession(batch);save();saveBatch();sync();nextMix();
}
function showDialog(html){$('#dialog-content').innerHTML=html;$('#close-dialog').textContent='닫기';$('#dialog').showModal();}$('#close-dialog').onclick=()=>$('#dialog').close();
function prepare(){activeMix=false;batch=null;epoch++;session=null;selected=null;if($('#dialog').open)$('#dialog').close();}
function startDemo(){save();prepare();if(demo)localStorage.removeItem(profile);profile=KEY+'-memory-try-'+Date.now();demo=true;sessionStorage.setItem(ACTIVE,profile);state=fresh();save();home();}
function endDemo(){prepare();const previous=profile;profile=KEY;demo=false;sessionStorage.removeItem(ACTIVE);try{state=clean(JSON.parse(localStorage.getItem(KEY)));}catch{state=fresh();}if(previous.startsWith(KEY+'-memory-try-'))localStorage.removeItem(previous);home();void (cloud.initialized?cloud.sync():cloud.init());}
function reset(broadcast=true){if(broadcast)cloud.record({kind:'reset'});prepare();clearBatches();if(demo)localStorage.removeItem(profile);profile=KEY;demo=false;sessionStorage.removeItem(ACTIVE);state=fresh();save();home();if(broadcast)localStorage.setItem(KEY+'-reset-event',Date.now()+'-'+Math.random());}
function refreshDue(){if(selected===null&&$('#app').dataset.summary!=='true')home();}
addEventListener('storage',e=>{if(e.key?.startsWith(KEY+'-cloud-v1')&&!demo)void cloud.sync();});document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshDue();});setInterval(refreshDue,60000);


function showMenu(){showDialog('<h2>메뉴</h2><div class="menu-list">'+(demo?button('end-demo','체험 종료',false):'')+(!demo?button('device-link','기기 연결 · 기록 보관',false):'')+button('restart','처음부터 체험',false)+button('help','이용 안내',false)+button('source','본문 출처',false)+'</div>');if($('#device-link'))$('#device-link').onclick=deviceMenu.menu;if($('#end-demo'))$('#end-demo').onclick=endDemo;$('#restart').onclick=()=>{showDialog('<h2>처음부터 체험</h2><p>기존 기록을 보존하고 새로 체험해요.</p>'+button('fresh-demo','새로 체험하기')+'<button class="reset-link" id="erase">실제 기록 초기화</button>');$('#fresh-demo').onclick=startDemo;$('#erase').onclick=()=>{showDialog('<h2>기록을 초기화할까요?</h2><p>연결된 모든 기기의 암송 기록과 복습 일정이 초기화돼요.</p><button class="danger" id="confirm-reset">전체 기록 삭제</button>');$('#close-dialog').textContent='취소';$('#confirm-reset').onclick=()=>reset();};};$('#help').onclick=()=>showDialog('<h2>암송 방법</h2><p>가린 부분과 장절을 떠올리고 정답을 확인해요.</p><p>여러 성구를 섞어서 30%, 50%, 80%, 전체 가림으로 연습해요. 기억했어요를 누르면 다른 말씀이 나온 뒤 더 가려진 상태로 돌아와요.</p><p>기억나지 않으면 다시 암기를 눌러요. 세트를 마치면 복습 일정을 볼 수 있어요.</p>');$('#source').onclick=()=>showDialog('<h2>본문 출처</h2><p>개역개정 · © 대한성서공회</p><p><a href="https://mahanaim-church.vercel.app/#/ko/gospel" target="_blank" rel="noopener">교회 원본 자료</a></p>');}
$('#menu').onclick=showMenu;$('#home-link').onclick=()=>{prepare();home();};

let actualState;try{actualState=clean(JSON.parse(localStorage.getItem(KEY)));}catch{actualState=fresh();}
const cloud=new MemoryCloud({key:KEY,seed:NODES.map((_,i)=>cleanMemory(i===3?actualState.nodes[i].groupMemory:actualState.nodes[i].memory)),
 status:text=>{if(!demo)$('#save-status').textContent=text;},
 apply:(cards,{changed})=>{if(demo)return;cards.forEach((m,i)=>{state.nodes[i][i===3?'groupMemory':'memory']=m;});save();if(changed){clearBatches();prepare();home();}else if(selected===null&&$('#app').dataset.summary!=='true')home();}
});
const deviceMenu=cloudMenu({cloud,showDialog,dialog:$('#dialog')});
const pairToken=new URLSearchParams(location.hash.slice(1)).get('pair');
if(pairToken)history.replaceState(null,'',location.pathname+location.search);
for(const set of SETS)readBatch(set);
state.visits++;save();home();
if(!demo)void cloud.init().then(()=>{if(pairToken)void deviceMenu.openToken(pairToken);});
addEventListener('online',()=>{if(!demo)void (cloud.initialized?cloud.sync():cloud.init());});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!demo)void (cloud.initialized?cloud.sync():cloud.init());});
setInterval(()=>{if(!document.hidden&&!demo)void (cloud.initialized?cloud.sync():cloud.init());},60000);


addEventListener("hashchange",()=>{const token=new URLSearchParams(location.hash.slice(1)).get("pair");if(token){history.replaceState(null,"",location.pathname+location.search);void deviceMenu.openToken(token);}});
