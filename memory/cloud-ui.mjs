import {toCanvas} from './vendor.js';
import {randomSecret,hash} from './sync-core.mjs';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function cloudMenu({cloud,showDialog,dialog}){
 let poll,expires=0,activeTicket;
 const stop=()=>{clearTimeout(poll);poll=null;};dialog.addEventListener('close',stop);
 const html=s=>{stop();showDialog(s);};
 const error=e=>html('<h2>연결을 확인해요</h2><p>'+esc(e.message==='NOT_CONFIGURED'?'아직 서버 연결 전이에요. 암송 기록은 이 기기에 저장돼요.':e.message?.includes('RECOVERY_INVALID')?'복구 코드를 다시 확인해 주세요.':e.message?.includes('SAME_DEVICE')?'같은 브라우저예요. 다른 기기에서 열어 주세요.':e.message?.includes('PAIR_')?'연결 시간이 지났거나 이미 사용한 QR이에요. 새 QR을 만들어 주세요.':'연결하지 못했어요. 인터넷 연결을 확인한 뒤 다시 시도해요.')+'</p>');
 const action=(id,fn)=>document.getElementById(id).onclick=async()=>{try{await fn();}catch(e){error(e);}};
 async function create(direction){
  await cloud.ready();const secret=randomSecret(),ticket=await cloud.rpc('memory_pair_create',{direction,secret_hash:await hash(secret)});activeTicket=ticket;
  const url=new URL('/memory/index.html',location.origin);url.hash='pair='+ticket+'.'+secret;
  html('<h2>'+(direction==='receive'?'스마트폰 기록을 이 기기로':'이 기기 기록을 스마트폰으로')+'</h2><p>스마트폰 카메라로 QR을 스캔해요.</p><canvas id="pair-qr" aria-label="기기 연결 QR"></canvas><p>확인 번호 <strong>'+esc(ticket.slice(0,6).toUpperCase())+'</strong> · 5분 안에 연결해요.</p><p id="pair-status" role="status">상대 기기의 확인을 기다려요.</p><div id="pair-approve"></div><details><summary>QR이 열리지 않나요?</summary><p>아래 주소를 다른 기기의 브라우저에 붙여 넣어요. 이 주소는 다른 사람에게 보내지 마세요.</p><textarea readonly class="pair-link" aria-label="기기 연결 주소">'+esc(url.href)+'</textarea></details>');
  await toCanvas(document.getElementById('pair-qr'),url.href,{width:240,margin:2,errorCorrectionLevel:'M'});
  expires=Date.now()+300000;watch(ticket,true);
 }
 function watch(ticket,owner){
  const tick=async()=>{
   if(!dialog.open||activeTicket!==ticket)return;
   try{
    if(Date.now()>expires){document.getElementById('pair-status').textContent='연결 시간이 지났어요. 새 QR을 만들어 주세요.';return;}
    const s=await cloud.rpc('memory_pair_status',{ticket});
    if(s.status==='approved'){
     await cloud.sync();html('<h2>기기가 연결됐어요</h2><p>이제 같은 암송 기록을 이어서 볼 수 있어요.</p>');return;
    }
    if(['expired','cancelled'].includes(s.status)){document.getElementById('pair-status').textContent='QR이 만료됐어요. 새로 연결해요.';return;}
    if(owner&&s.status==='claimed'&&!document.getElementById('approve-device')){
     document.getElementById('pair-status').textContent=s.label+'에서 연결을 요청했어요. 두 화면의 확인 번호가 같은지 확인해요.';
     document.getElementById('pair-approve').innerHTML='<button class="primary" id="approve-device">내 기기가 맞아요 · 연결 허용</button>';
     action('approve-device',async()=>{await cloud.rpc('memory_pair_status',{ticket,approve:true});await cloud.sync();html('<h2>기기가 연결됐어요</h2><p>스마트폰에서도 같은 기록을 이어서 볼 수 있어요.</p>');});
    }
   }catch(e){if(document.getElementById('pair-status'))document.getElementById('pair-status').textContent='연결 확인을 다시 시도해요.';}
   poll=setTimeout(tick,4000);
  };void tick();
 }
 async function openToken(token){
  try{
   if(!/^[a-f0-9-]{36}\.[a-f0-9]{48}$/.test(token))throw Error('PAIR_INVALID');
   await cloud.ready();const[ticket,secret]=token.split('.'),p=await cloud.rpc('memory_pair_open',{ticket,secret});activeTicket=ticket;
   html('<h2>기기를 연결할까요?</h2><p>확인 번호 <strong>'+esc(p.code)+'</strong></p><p>'+esc(p.direction==='receive'?'이 스마트폰의 암송 기록을 '+p.label+'에서도 이어서 봐요.':p.label+'의 암송 기록을 이 기기에서 이어서 봐요. 이 기기의 기존 기록과 자동으로 합치지는 않아요.')+'</p><p>본인 기기인지 확인하고 연결해요.</p><button class="primary" id="confirm-pair">내 기기예요 · 연결 요청</button>');
   action('confirm-pair',async()=>{
    await cloud.ready();await cloud.rpc('memory_pair_open',{ticket,secret,confirm:true});
    if(p.direction==='receive'){html('<h2>기기가 연결됐어요</h2><p>PC에서도 같은 기록을 이어서 볼 수 있어요.</p>');}
    else{html('<h2>원래 기기에서 허용해요</h2><p id="pair-status" role="status">확인 번호 '+esc(p.code)+'을 확인하고 연결을 허용해요.</p>');expires=Date.now()+300000;watch(ticket,false);}
   });
  }catch(e){error(e);}
 }
 async function devices(){await cloud.ready();const rows=await cloud.rpc('memory_devices');html('<h2>연결된 기기</h2>'+rows.map((d,i)=>'<div class="device-row"><span>'+esc(d.label)+(d.current?' · 지금 사용 중':'')+'</span>'+(!d.current?'<button class="secondary" id="revoke-'+i+'">연결 해제</button>':'')+'</div>').join(''));rows.forEach((d,i)=>{if(!d.current)action('revoke-'+i,async()=>{if(!confirm('이 기기의 연결을 해제할까요? 이미 기기에 저장된 기록까지 지우지는 못해요.'))return;await cloud.rpc('memory_revoke',{device:d.id});await devices();});});}
 function backup(){const blob=new Blob([JSON.stringify(cloud.backup(),null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='성경암송-기록-'+new Date().toISOString().slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 function menu(){html('<h2>기기 연결</h2><div class="menu-list"><button class="primary" id="receive">스마트폰 → 이 PC</button><button class="primary" id="share">이 PC → 스마트폰</button><button class="secondary" id="devices">연결된 기기</button><button class="secondary" id="recovery">복구 코드 만들기</button><button class="secondary" id="recover">복구 코드로 이어하기</button><button class="secondary" id="backup">기록 파일로 보관</button></div><p class="memory-meta">공용 기기에서는 연결하지 마세요. 브라우저 기록을 지우기 전에 다른 기기를 연결하거나 복구 코드를 보관해요.</p>');
  action('receive',()=>create('receive'));action('share',()=>create('share'));action('devices',devices);action('backup',backup);
  action('recovery',async()=>{await cloud.ready();if(!confirm('새 복구 코드를 만들까요? 기존 복구 코드는 사용할 수 없게 돼요.'))return;const secret=randomSecret();await cloud.rpc('memory_recovery_set',{secret_hash:await hash(secret)});html('<h2>복구 코드를 보관해요</h2><p>코드가 있으면 내 기록에 접근할 수 있어요. 비밀번호처럼 보관하고 다른 사람에게 보내지 마세요.</p><textarea readonly class="pair-link" aria-label="복구 코드">'+secret+'</textarea><p>이 화면을 닫으면 코드를 다시 볼 수 없어요.</p>');});
  action('recover',async()=>{html('<h2>복구 코드로 이어하기</h2><p>해당 기록으로 연결해요. 지금 기기의 기록과 합치지 않아요.</p><input id="recovery-code" autocomplete="off" aria-label="복구 코드"><button class="primary" id="restore">기록 연결하기</button>');action('restore',async()=>{const secret=document.getElementById('recovery-code').value.trim();if(!/^[a-f0-9]{48}$/.test(secret))throw Error('RECOVERY_INVALID');await cloud.ready();await cloud.rpc('memory_recover',{secret});await cloud.sync();html('<h2>기록을 불러왔어요</h2>');});});
 }
 return {menu,openToken};
}
