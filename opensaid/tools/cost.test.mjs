import test from 'node:test';
import assert from 'node:assert/strict';
import { quote } from '../src/data/cost.ts';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { hero, marks, talk, board, plans, freeCount, cost, faq, removed, shots, shotNote } from '../src/data/site.ts';

test('前 3 場免費', () => { assert.equal(quote(1).total, 0); assert.equal(quote(3).total, 0); });
test('一包 20 場', () => { const q = quote(23); assert.equal(q.total, 2490); assert.equal(q.left, 0); });
test('超過兩包 20 場時，改用 60 場比較便宜', () => {
  assert.equal(quote(43).total, 4980);
  const q = quote(44);
  assert.equal(q.total, 5990);
  assert.deepEqual(q.packs.map((p) => [p.count, p.qty]), [[60, 1]]);
  assert.equal(q.left, 19);
});
test('大小包混搭', () => { const q = quote(83); assert.equal(q.total, 8480); assert.equal(q.left, 0); });
test('任何場數都買得夠', () => { for (let n = 1; n <= 300; n++) { const q = quote(n); assert.ok(q.packs.reduce((a, p) => a + p.count * p.qty, 0) >= n - 3); } });
test('有分數的能力都有他說的話，沒有分數的沒有', () => {
  const quoted = new Set(talk.flatMap((l) => l.say.map((s) => s.m)).filter(Boolean));
  for (const m of marks) assert.equal(quoted.has(m.id), m.score !== null, m.name);
});
test('1 到 300 場都是最便宜的買法', () => {
  for (let n = 1; n <= 300; n++) {
    let low = Infinity;
    for (let a = 0; a <= 16; a++) for (let b = 0; b <= 6; b++) if (a * 20 + b * 60 >= n - 3) low = Math.min(low, a * 2490 + b * 5990);
    assert.equal(quote(n).total, low, `${n} 場`);
  }
});
test('針板：每項需要都有題目與回答，只有還差的那項要追問', () => {
  assert.equal(board.needs.length, 5);
  for (const n of board.needs) { assert.ok(n.q && n.a && n.note, n.name); assert.equal(n.got < 1, !!n.more, n.name); }
});

/* 網站說的要和產品一致 */
const root = new URL('../src/', import.meta.url);
const source = readdirSync(root, { recursive: true }).filter((f) => /\.(astro|ts)$/.test(f)).map((f) => [f, readFileSync(new URL(f, root), 'utf8')]);
test('方案、免費場次與退款和收款程式一致，金額只寫一次', () => {
  assert.deepEqual(plans, [{ count: 20, price: 2490 }, { count: 60, price: 5990 }]);
  assert.equal(freeCount, 3);
  for (const w of ['測試價，含稅', '7 天內', '全額退']) assert.ok(cost.note.includes(w), w);
  for (const n of [/2,?490/g, /5,?990/g]) assert.equal(source.map(([, t]) => t.match(n)?.length ?? 0).reduce((a, b) => a + b), 1, String(n));
});
test('線上會議還沒開放，不能說可以用', () => {
  const a = faq.find((x) => x.q.includes('線上')).a;
  assert.match(a, /線上會議還沒開放/);
  for (const [f, t] of source) assert.doesNotMatch(t, /兩種都支援|線上面試(可以|能)用|支援線上|收電腦的聲音/, f);
});
test('說過頭的話不能再出現', () => {
  const never = [/改過的分數也會留著|舊的分數也留著|談完可以改分/, /每個(分數|判斷)都(連回|附)/, /下一題追問|提醒面試官追問/, /保留到職缺結案/, /書面同意/, /就先訂好/, /評分前先拿掉/, /保證(符合|合法)/];
  for (const [f, t] of source) for (const n of never) assert.doesNotMatch(t, n, f);
});
test('產品畫面：每張都有四個檔，大小和頁面寫的一樣，標明虛構', async () => {
  const sharp = createRequire(import.meta.url)('sharp');
  assert.match(shotNote, /虛構/);
  for (const s of Object.values(shots)) for (const size of ['wide', 'phone']) for (const type of ['avif', 'webp']) {
    const file = readFileSync(new URL(`../public/shots/${s.file}-${size}.${type}`, import.meta.url));
    const m = await sharp(file).metadata();
    assert.deepEqual([m.width, m.height], s[size], `${s.file}-${size}.${type}`);
    assert.ok(file.length < 45000, `${s.file}-${size}.${type} 太大：${file.length}`);
    assert.ok(!m.exif && !m.xmp, '圖檔不能帶拍攝資訊');
  }
});
test('產品畫面：六張都放上頁面，說明不能說成手機收音或已經開放', () => {
  const page = source.find(([f]) => f.endsWith('pages/index.astro'))[1];
  assert.deepEqual([...page.matchAll(/<Shot name="(\w+)"/g)].map((m) => m[1]).sort(), Object.keys(shots).sort());
  assert.match(shotNote, /人、公司和內容/);
  assert.match(shots.live.text, /Mac/);
  for (const s of Object.values(shots)) assert.doesNotMatch(s.page + (s.title ?? '') + s.text + s.alt, /手機|線上會議|現在就能用|立即|已開放|已經開放|馬上|試用/, s.file);
});
test('產品畫面的說法照產品：草稿不改也能定案，不同意時面試官照樣記', () => {
  for (const [f, s] of source) assert.doesNotMatch(s, /改過(才|再)?定案|要不要留紀錄/, f);
  assert.match(shots.score.text, /沒說後來有沒有再發生.*人資只給 3 分/);
  assert.match(source.map(([, s]) => s).join(''), /對方同意才轉逐字稿，不存錄音、不錄影/);
});
test('什麼會用掉一場、誰標說話的人、要什麼電腦，都說清楚', () => {
  assert.match(cost.text, /存下第一句逐字稿，才算用掉一場/);
  assert.match(cost.text, /手動記錄，都不扣/);
  assert.match(faq.find((x) => x.q.includes('誰在說話')).a, /^分不出來。.*面試官按一個鍵/);
  assert.match(faq.find((x) => x.q.includes('電腦')).a, /Apple 晶片，macOS 26 以上/);
});
test('送給 AI 前拿掉的東西只有一份；說得出送給誰，逐字稿的地點沒決定就說沒決定', () => {
  const sent = faq.find((x) => x.q.includes('送給 AI')).a, method = source.find(([f]) => f.endsWith('method.astro'))[1];
  assert.ok(sent.includes(removed)); assert.ok(method.includes('${removed}'));
  assert.match(sent, /Anthropic.*Claude/);
  assert.doesNotMatch(method, /說過的話或履歷/);
  assert.match(faq.find((x) => x.q.includes('逐字稿存在')).a, /還沒決定/);
});
test('只能面對面：首屏和費用都看得到，不用打開問答', () => {
  assert.match(hero.only, /面對面.*線上會議還沒開放/);
  assert.equal(source.find(([f]) => f.endsWith('pages/index.astro'))[1].match(/\{hero\.only\}/g).length, 2);
});
test('首屏、示範和產品畫面是同一場面試：能力、分數、原話對得上', () => {
  const by = Object.fromEntries(marks.map((m) => [m.name, m]));
  assert.deepEqual(marks.map((m) => [m.name, m.score]), [['找原因', 5], ['排班', 4], ['帶新人', null]]); // 產品畫面上的樣子
  const words = (t) => t.replace(/[|，。]/g, '');
  const said = talk.flatMap((l) => l.say).filter((x) => x.m).map((x) => words(x.t));
  assert.deepEqual(said, ['我把兩個月的退貨單全部攤開來對', '有一半是尺寸買錯所以先改尺寸說明', '我平常就先問好兩個可以備班的人']);
  for (const n of board.needs) if (by[n.name]) assert.ok(said.some((x) => words((n.more ?? n).a).includes(x)), n.name);
  assert.ok(!board.needs.some((n) => by[n.name]?.score === null), '證據不足的那項，首屏不能已經問到了');
});
