from playwright.sync_api import sync_playwright
from tempfile import TemporaryDirectory,gettempdir
from pathlib import Path
import json

URL='http://127.0.0.1:8777/memory/index.html'
KEY='scripture-garden-quest-v1'
BATCH=KEY+'-mix-v4-first'
CHROME=r'C:\Program Files\Google\Chrome\Application\chrome.exe'

def ready(page):page.wait_for_function("document.querySelector('#save-status').textContent==='동기화됨'")
def read(page,key):return page.evaluate('k=>JSON.parse(localStorage.getItem(k))',key)
def open_profile(pw,directory):
 context=pw.chromium.launch_persistent_context(directory,executable_path=CHROME,headless=True,viewport={'width':390,'height':844})
 page=context.pages[0] if context.pages else context.new_page();page.goto(URL);ready(page);return context,page

with sync_playwright() as pw,TemporaryDirectory(prefix='mahanaim-reopen-') as directory:
 context,page=open_profile(pw,directory)
 page.locator('#mix-start').click()
 for _ in range(5):page.locator('#reveal').click();page.locator('#whole-challenge').click()
 page.locator('#reveal').wait_for();before=read(page,BATCH);mask=page.locator('#memory-body').inner_html();learner=read(page,KEY+'-cloud-v1')['profile']
 # A truly new tab has no sessionStorage from the tab that was closed.
 page.close();page=context.new_page();page.goto(URL);ready(page);assert page.locator('#mix-start').inner_text()=='이어서 암송'
 assert read(page,BATCH)==before;page.locator('#mix-start').click();page.locator('#reveal').wait_for();assert page.locator('#memory-body').inner_html()==mask
 # Stop Chrome entirely and start again with the same normal browser profile.
 context.close();context,page=open_profile(pw,directory);assert page.locator('#mix-start').inner_text()=='이어서 암송';assert read(page,BATCH)==before;assert read(page,KEY+'-cloud-v1')['profile']==learner
 page.locator('#mix-start').click();page.locator('#reveal').wait_for();assert page.locator('#memory-body').inner_html()==mask
 # Finish one full recall and ensure its schedule and learner identity also survive.
 finished=None
 for _ in range(100):
  page.locator('#reveal').click()
  if page.locator('[data-grade=good]').count():
   finished=read(page,BATCH)['queue'][0]['id'];page.locator('[data-grade=good]').click();ready(page);break
  page.locator('#whole-challenge').click()
 assert finished is not None
 state=read(page,KEY);expected=state['nodes'][finished]['groupMemory' if finished==3 else 'memory'];assert expected['level']==3 and expected['dueAt']
 after=read(page,BATCH);context.close();context,page=open_profile(pw,directory)
 actual=read(page,KEY)['nodes'][finished]['groupMemory' if finished==3 else 'memory'];assert actual==expected;assert read(page,BATCH)==after;assert read(page,KEY+'-cloud-v1')['profile']==learner
 # Existing open tabs' legacy sessionStorage progress is moved automatically.
 legacy=read(page,BATCH);page.evaluate('(x)=>{sessionStorage.setItem(x.key,JSON.stringify(x.value));localStorage.removeItem(x.key)}',{'key':BATCH,'value':legacy});page.reload();ready(page)
 assert read(page,BATCH)==legacy;assert page.evaluate('k=>sessionStorage.getItem(k)',BATCH) is None
 page.evaluate('''async()=>{const {SETS}=await import('/memory/catalog.mjs');const {fresh}=await import('/memory/core.mjs');const {createSession}=await import('/memory/interleave.mjs');const set=SETS.find(s=>s.id==='blessings'),key='scripture-garden-quest-v1-mix-v4-blessings';sessionStorage.setItem(key,JSON.stringify(createSession(set.ids,fresh().nodes.map(n=>n.memory),{setId:set.id})));localStorage.removeItem(key);}''')
 page.reload();ready(page);assert read(page,KEY+'-mix-v4-blessings') is not None;assert page.evaluate('k=>sessionStorage.getItem(k)',KEY+'-mix-v4-blessings') is None

 # Removing a completed queue must not resurrect a leftover legacy queue.
 page.evaluate('''async k=>{const {SETS}=await import('/memory/catalog.mjs');const {createSession}=await import('/memory/interleave.mjs');const {fresh}=await import('/memory/core.mjs');const b=createSession(SETS[0].ids,fresh().nodes.map(n=>n.memory));b.ids=b.ids.slice(0,3);b.queue=b.ids.map(id=>({id,stage:3}));b.results=[];localStorage.setItem(k,JSON.stringify(b));sessionStorage.setItem(k,JSON.stringify(b));}''',BATCH)
 page.reload();ready(page);page.locator('#mix-start').click()
 for _ in range(3):page.locator('#reveal').click();page.locator('[data-grade=good]').click()
 page.locator('.set-summary').wait_for();assert read(page,BATCH) is None;assert page.evaluate('k=>sessionStorage.getItem(k)',BATCH) is None
 context.close()
 assert Path(directory).resolve().is_relative_to(Path(gettempdir()).resolve())
 print(json.dumps({'new_tab_resume':True,'browser_restart_same_stage_and_mask':True,'completed_schedule_retained':True,'same_learner_retained':True,'legacy_progress_all_sets_migrated':True,'finished_queue_not_resurrected':True}))
