import test from 'node:test';
import assert from 'node:assert/strict';
import { check } from '../src/data/check.ts';
import { practice, jobs, past, same } from '../src/data/site.ts';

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
