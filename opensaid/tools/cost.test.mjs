import test from 'node:test';
import assert from 'node:assert/strict';
import { quote } from '../src/data/cost.ts';
import { marks, talk } from '../src/data/site.ts';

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
test('有分數的能力都有原話，沒有分數的沒有', () => {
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
