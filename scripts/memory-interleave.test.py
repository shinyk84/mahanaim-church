from playwright.sync_api import sync_playwright
from pathlib import Path
import json,tempfile
URL='http://127.0.0.1:8777/memory/index.html'
KEY='scripture-garden-quest-v1'
def current(page,set_id='first'):
 return page.evaluate('(k)=>JSON.parse(sessionStorage.getItem(k)).queue[0]',KEY+'-mix-v4-'+set_id)
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=r'C:\Program Files\Google\Chrome\Application\chrome.exe',headless=True)
 page=browser.new_page(viewport={'width':390,'height':844});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.route('**/api/memory-config',lambda route:route.fulfill(json={'enabled':False}))
 page.goto(URL);page.locator('#mix-start').wait_for();assert page.locator('[data-set]').count()==5
 page.locator('#mix-start').click();page.locator('#reveal').wait_for()
 seen={};steps=0;passed_stages={}
 while not page.locator('.set-summary').count() and steps<100:
  page.locator('#reveal').wait_for();ticket=current(page);card=ticket['id'];stage=ticket['stage']
  if card in seen:assert steps-seen[card]>=3,(steps,seen,card)
  seen[card]=steps;steps+=1;passed_stages.setdefault(card,set()).add(stage)
  if steps==5:
   before=page.locator('#memory-body').inner_html();page.reload();page.locator('#mix-start').click();page.locator('#reveal').wait_for();assert current(page)==ticket;assert page.locator('#memory-body').inner_html()==before
  assert page.locator('.reference-mask').inner_text()=='장절'
  page.locator('#reveal').click()
  if stage<3:
   assert page.locator('[data-grade=good]').count()==0
   if all(max(stages)<3 for stages in passed_stages.values()):assert page.evaluate("Object.keys(localStorage).filter(k=>k.includes('-cloud-v1-event-')).length")==0
   page.locator('#whole-challenge').click()
  else:page.locator('[data-grade=good]').click()
 assert steps<100;assert all(stages=={0,1,2,3} for stages in passed_stages.values());assert page.locator('.summary-item').count()==6
 # Each of the remaining sets starts its own session, with at most ten references.
 page.locator('#mix-home').click()
 for set_id in ['problems','christ','blessings','assurance']:
  page.locator('[data-set='+set_id+']').click();page.locator('#mix-start').click();page.locator('#reveal').wait_for();ticket=current(page,set_id)
  data=page.evaluate('(k)=>JSON.parse(sessionStorage.getItem(k))',KEY+'-mix-v4-'+set_id);assert 3<=len(data['ids'])<=10
  page.locator('#back').click()
 # Restore a deliberately selected long grouped passage to test verse-per-line rendering.
 page.locator('[data-set=problems]').click()
 page.evaluate('''async()=>{const {SETS}=await import('/memory/catalog.mjs');const {NODES,fresh}=await import('/memory/core.mjs');const {createSession}=await import('/memory/interleave.mjs');const set=SETS[1],id=NODES.findIndex(n=>n.ref==='누가복음 16:19–31'),memories=fresh().nodes.map(n=>n.memory);const b=createSession(set.ids,memories,{setId:set.id,firstId:id});sessionStorage.setItem('scripture-garden-quest-v1-mix-v4-problems',JSON.stringify(b));}''')
 page.reload();page.locator('#mix-start').click();page.locator('#reveal').wait_for();assert page.locator('.memory-line').count()==13;assert page.locator('.passage-count').inner_text()=='13절 묶음'
 assert page.evaluate('document.documentElement.scrollWidth<=innerWidth');assert not errors,errors
 page.locator('#back').click();page.screenshot(path=str(Path(tempfile.gettempdir())/'mahanaim-memory-five-sets.png'),full_page=True)
 print(json.dumps({'interleaved_prompts':steps,'five_sets':True,'partial_not_completed':True,'resume_same_masks':True,'long_passage_13_lines':True,'page_errors':errors}))
 browser.close()
