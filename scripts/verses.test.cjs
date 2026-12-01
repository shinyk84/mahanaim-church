const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const handler = require('../api/verses.js');
const fixture = `<div id="tdBible1" class="bible_read"><b>개역개정</b>
<span><span class="number">1&nbsp;</span>첫 번째 <font class="name">본문</font>입니다.<font><a class=comment href="#"><font>1)</font></a></font><div class=D2>숨은 각주</div></font></span><br>
<font class="smallTitle">두 번째 소제목</font><span style="color:blue"><span class="number"><a name=focus></a>2&nbsp;&nbsp;</span>두 번째 &quot;본문&quot;입니다.</font></span>
</div><div class="rightCont">메뉴와 검색</div>`;
const originalFetch = global.fetch;
afterEach(() => { global.fetch = originalFetch; });
function response() {
  return { code: 0, headers: {}, setHeader(k,v) { this.headers[k] = v; }, status(n) { this.code=n; return this; }, json(data) { this.data=data; return this; } };
}
test('extracts requested verses without notes, headings or page menus', () => {
  assert.deepEqual(handler.parseVerses(fixture,1,2), [{v:1,text:'첫 번째 본문입니다.'},{v:2,text:'두 번째 "본문"입니다.'}]);
  assert.deepEqual(handler.parseVerses(fixture,2,2), [{v:2,text:'두 번째 "본문"입니다.'}]);
});
test('fails closed for a different translation or missing verses', () => {
  assert.throws(() => handler.parseVerses(fixture.replace('개역개정','개역한글'),1,1));
  assert.throws(() => handler.parseVerses(fixture,1,3));
  assert.throws(() => handler.parseVerses('<html>error</html>',1,1));
});
test('validates requests before fetching', async () => {
  global.fetch = () => { throw new Error('must not fetch'); };
  for (const query of [{book:'BAD',ch:'1',v1:'1'}, {book:'JOH',ch:'3',v1:'2',v2:'1'}, {book:'JOH',ch:['3'],v1:'1'}, {book:'JOH',ch:'1x',v1:'1'}]) {
    const res=response(); await handler({method:'GET',query},res); assert.equal(res.code,400);
  }
  const res=response(); await handler({method:'POST',query:{}},res); assert.equal(res.code,405);
});
test('fetches GAE with the official book code and exposes attribution', async () => {
  global.fetch = async (url) => {
    assert.match(url,/version=GAE&book=jhn&chap=3&sec=1/);
    return {ok:true,text:async()=>fixture};
  };
  const res=response(); await handler({method:'GET',query:{book:'JOH',ch:'3',v1:'1',v2:'2'}},res);
  assert.equal(res.code,200); assert.equal(res.data.translation,'개역개정'); assert.equal(res.data.verses.length,2);
  assert.equal(res.data.copyright,'© 대한성서공회');
});
test('upstream failure never returns the old translation or cacheable errors', async () => {
  global.fetch=async()=>({ok:false});
  const res=response(); await handler({method:'GET',query:{book:'GEN',ch:'1',v1:'1'}},res);
  assert.equal(res.code,502); assert.equal(res.headers['Cache-Control'],'no-store'); assert.equal(res.data.verses,undefined);
});
