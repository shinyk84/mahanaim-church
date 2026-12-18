from playwright.sync_api import sync_playwright
from pathlib import Path
import json,tempfile
URL='http://127.0.0.1:8777/memory/index.html'
KEY='scripture-garden-quest-v1'
def ready(p):p.wait_for_function("document.querySelector('#save-status').textContent==='동기화됨'")
def menu(p):
 p.locator('#menu').click();p.locator('#device-link').click()
def close(p):p.locator('#close-dialog').click()
def qr(p,direction):
 menu(p);p.locator('#'+direction).click();p.locator('.pair-link').wait_for(state='attached');return p.locator('.pair-link').input_value()
def record(p,wait=True,disconnect=None):
 before=mastered(p)
 p.locator('#mix-start').click()
 for attempt in range(100):
  p.locator('#reveal').wait_for();p.locator('#reveal').click()
  if p.locator('[data-grade=good]').count():
   is_new=p.evaluate("""()=>{const b=JSON.parse(sessionStorage.getItem('scripture-garden-quest-v1-mix-v4-first'));const id=b.queue[0].id,s=JSON.parse(localStorage.getItem('scripture-garden-quest-v1'));return (id===3?s.nodes[id].groupMemory:s.nodes[id].memory).level<3;}""")
   if disconnect and is_new:disconnect.set_offline(True)
   p.locator('[data-grade=good]').click()
   if mastered(p)>before:
    if wait:ready(p)
    return
  else:p.locator('#whole-challenge').click()
 raise AssertionError('No full recall completed')
def mastered(p):return p.evaluate("""key=>{const s=JSON.parse(localStorage.getItem(key));return s.nodes.slice(0,6).filter((n,i)=>(i===3?n.groupMemory:n.memory)?.level===3).length;}""",KEY)
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=r'C:\Program Files\Google\Chrome\Application\chrome.exe',headless=True)
 contexts=[browser.new_context(viewport={'width':390,'height':844}),browser.new_context(viewport={'width':1440,'height':900}),browser.new_context(viewport={'width':390,'height':844})]
 phone,pc,other=[c.new_page() for c in contexts];errors=[]
 for p in [phone,pc,other]:p.on('pageerror',lambda e:errors.append(str(e)));p.goto(URL);ready(p)
 # Phone studies first. New PC receives the learner using a PC-displayed QR.
 record(phone);assert mastered(phone)==1
 phone.locator('#home-link').click();link=qr(pc,'receive')
 phone.goto(link);phone.locator('#confirm-pair').click()
 pc.get_by_role('heading',name='기기가 연결됐어요').wait_for(timeout=15000);assert mastered(pc)==1;assert mastered(other)==0
 close(pc);close(phone)
 # Offline PC studies, its queue survives reload, then uploads on reconnect.
 record(pc,False,contexts[1]);assert mastered(pc)==2
 assert pc.evaluate("Object.keys(localStorage).some(k=>k.includes('-event-'))")
 contexts[1].set_offline(False);pc.reload();ready(pc);assert mastered(pc)==2
 phone.reload();ready(phone);assert mastered(phone)==2
 # PC shares its history with a third browser. Claim alone does not grant access.
 link=qr(pc,'share');other.goto(link);other.locator('#confirm-pair').click()
 pc.locator('#approve-device').wait_for(timeout=15000);assert mastered(other)==0
 pc.locator('#approve-device').click();other.get_by_role('heading',name='기기가 연결됐어요').wait_for(timeout=15000);assert mastered(other)==2
 # QR is rendered locally and fits the mobile viewport.
 close(other);menu(other);other.screenshot(path=str(Path(tempfile.gettempdir())/'mahanaim-memory-cloud-mobile.png'),full_page=True)
 assert other.evaluate('document.documentElement.scrollWidth<=innerWidth')
 assert not errors,errors
 print(json.dumps({'paired_phone_to_pc':True,'paired_pc_to_phone':True,'offline_reload_and_sync':True,'unrelated_learner_isolated':True,'page_errors':errors}))
 browser.close()

