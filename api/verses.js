// Vercel Function: requested Korean verses from the Korean Bible Society (GAE).
// Do not fall back to the old Korean translation when the source is unavailable.
const BOOK_CODES = 'GEN EXO LEV NUM DEU JOS JDG RUT 1SA 2SA 1KI 2KI 1CH 2CH EZR NEH EST JOB PSA PRO ECC SOL ISA JER LAM EZE DAN HOS JOE AMO OBA JON MIC NAH HAB ZEP HAG ZEC MAL MAT MAR LUK JOH ACT ROM 1CO 2CO GAL EPH PHI COL 1TH 2TH 1TI 2TI TIT PHM HEB JAM 1PE 2PE 1JO 2JO 3JO JUD REV'.split(' ');
const SOURCE_CODES = 'gen exo lev num deu jos jdg rut 1sa 2sa 1ki 2ki 1ch 2ch ezr neh est job psa pro ecc sng isa jer lam ezk dan hos jol amo oba jnh mic nam hab zep hag zec mal mat mrk luk jhn act rom 1co 2co gal eph php col 1th 2th 1ti 2ti tit phm heb jas 1pe 2pe 1jn 2jn 3jn jud rev'.split(' ');
const books = Object.fromEntries(BOOK_CODES.map((b, i) => [b, SOURCE_CODES[i]]));

function decode(text) {
  const entities = { nbsp: ' ', amp: '&', quot: '"', apos: "'", lt: '<', gt: '>' };
  return text.replace(/&(#x[\da-f]+|#\d+|nbsp|amp|quot|apos|lt|gt);/gi, (_, key) => {
    if (key[0] !== '#') return entities[key.toLowerCase()];
    const n = key[1].toLowerCase() === 'x' ? parseInt(key.slice(2), 16) : Number(key.slice(1));
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
  });
}

function parseVerses(html, v1, v2) {
  const start = html.search(/<div\b[^>]*\bid=["']tdBible1["']/i);
  if (start < 0) throw new Error('Bible source structure changed');
  const body = html.slice(start).split(/<div\b[^>]*class=["']rightCont["']/i)[0];
  if (!/<b>\s*개역개정\s*<\/b>/.test(body)) throw new Error('Unexpected Bible translation');
  const verses = [];
  const pattern = /<span\b[^>]*class=["']number["'][^>]*>(?:<a\b[^>]*><\/a>)?\s*(\d+)(?:&nbsp;|\s)*<\/span>([\s\S]*?)<\/span>/gi;
  for (const match of body.matchAll(pattern)) {
    const v = Number(match[1]);
    if (v < v1 || v > v2) continue;
    const text = decode(match[2]
      .replace(/<div\b[^>]*>[\s\S]*?<\/div>/gi, '')
      .replace(/<a\b[^>]*class=["']?comment\b[^>]*>[\s\S]*?<\/a>/gi, '')
      .replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim();
    if (text) verses.push({ v, text });
  }
  if (verses.length !== v2 - v1 + 1 || verses.some((v, i) => v.v !== v1 + i)) {
    throw new Error('Requested verses missing from source');
  }
  return verses;
}

async function handler(req, res) {
  if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); return res.status(405).json({ error: 'Method not allowed' }); }
  const { book, ch, v1, v2 = v1 } = req.query;
  const nums = [ch, v1, v2];
  if (typeof book !== 'string' || !books[book] || nums.some(n => typeof n !== 'string' || !/^[1-9]\d{0,2}$/.test(n)) || +ch > 150 || +v2 > 176 || +v1 > +v2) {
    return res.status(400).json({ error: 'Invalid scripture reference' });
  }
  const source = `https://www.bskorea.or.kr/bible/korbibReadpage.php?version=GAE&book=${books[book]}&chap=${ch}&sec=${v1}`;
  try {
    const response = await fetch(source, { signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error('Bible source unavailable');
    const verses = parseVerses(await response.text(), +v1, +v2);
    res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400');
    return res.status(200).json({ translation: '개역개정', copyright: '© 대한성서공회', source, verses });
  } catch {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(502).json({ error: 'Korean Revised Version temporarily unavailable', source });
  }
}

module.exports = handler;
module.exports.parseVerses = parseVerses;
