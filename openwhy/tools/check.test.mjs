import test from 'node:test';
import assert from 'node:assert/strict';
import { check } from '../src/data/check.ts';
import { readFileSync, readdirSync } from 'node:fs';
import { hero, practice, practiceADay, steps, jobs, past, same, price, faq } from '../src/data/site.ts';

const on = (t) => Object.entries(check(t)).filter(([, v]) => v).map(([k]) => k);

test('範例四塊都轉正', () => assert.deepEqual(on(practice.sample), ['event', 'self', 'number', 'result']));
test('空白與形容詞都轉不正', () => {
  assert.deepEqual(on(''), []);
  assert.deepEqual(on('我是一個很認真又有熱情的人'), []);
});
test('年份、月份和「第一」不算數字', () => {
  assert.equal(check('2024 年十月，我第一次整理倉庫').number, false);
  assert.equal(check('去年我整理倉庫，省下三天').number, true);
});
test('只說「我們」不算自己做的', () => assert.equal(check('那次我們一起整理了倉庫').self, false));
test('一開始的半段範例只轉正兩塊，留兩塊給人補', () => assert.deepEqual(on(practice.start), ['event', 'self']));
test('金額和一天都算數字，年份和泛稱不算', () => {
  assert.ok(check('那次我們賠了2000元給客人').number);
  assert.ok(check('我只花一天就把表整理完').number);
  assert.ok(!check('2024年我在店裡整理貨架').number);
  assert.ok(!check('有一天我整理了一個櫃子').number);
});
test('每個職缺都接得上同樣三件事，拼的字不重複', () => {
  for (const j of jobs) assert.equal(j.link.length, past.length, j.name);
  const words = [...jobs, ...same.list].map((x) => x.word);
  assert.equal(new Set(words).size, words.length);
});

/* 網站說的要和產品一致 */
const root = new URL('../src/', import.meta.url);
const source = readdirSync(root, { recursive: true }).filter((f) => /\.(astro|ts)$/.test(f)).map((f) => [f, readFileSync(new URL(f, root), 'utf8')]);
test('價格只有一個，全站只寫在一個地方', () => {
  assert.equal(price.amount, 129);
  assert.deepEqual(Object.values(price).filter((v) => typeof v === 'number'), [129]);
  assert.match(price.note, /測試價，含稅/);
  assert.equal(source.map(([, t]) => t.match(/129/g)?.length ?? 0).reduce((a, b) => a + b), 1, '129 只能出現在 site.ts 一次');
  for (const [f, t] of source) assert.doesNotMatch(t, /\b99\b|\b149\b|price\.(low|high)/, f);
});
test('退款寫的和服務做的一樣', () => {
  const a = faq.find((x) => x.q.includes('退')).a;
  for (const w of ['7 天內', '還沒用過', '全額退', '刪除帳號']) assert.ok(a.includes(w), w);
});
test('說過頭的話不能再出現', () => {
  const never = [/每一題說了什麼都留著/, /建議只用你給過的經歷/, /[^不]保證(錄取|上榜)/, /(點此|立即|馬上)下載/, /不會被發現|對方看不到/, /完全不(上傳|外傳)/];
  for (const [f, t] of source) for (const n of never) assert.doesNotMatch(t, n, f);
});
test('面試當下只有線上能用：三個地方都說，也不寫得像坐在同一個房間', () => {
  assert.match(hero.only, /只有線上面試能用/);
  assert.match(steps.only, /只有線上面試能用/);
  assert.match(price.note, /只有線上面試會用到場次/);
  assert.match(faq.find((x) => x.q.includes('現場')).a, /面試當下不行/);
  for (const [f, t] of source) assert.doesNotMatch(t, /坐下來之後|走出來以後|走出那扇門|走進會議室/, f);
});
test('練習一天幾次只寫在一個地方，和服務的上限一樣', () => {
  assert.equal(practiceADay, 3);
  assert.ok(price.note.includes(`每天可以練 ${practiceADay} 次`));
  for (const [f, t] of source) assert.doesNotMatch(t, /(每天|一天)[^。]{0,8}[0-9三] ?次/, f);
});
test('說得出文字送給誰、伺服器存什麼', () => {
  assert.match(faq.find((x) => x.q.includes('傳到哪裡')).a, /Anthropic.*Claude/);
  const a = faq.find((x) => x.q.includes('放在哪裡')).a;
  for (const w of ['帳號', '用量', '付款紀錄', '只經過我們的伺服器']) assert.ok(a.includes(w), w);
});
