// 兩站的互動：正常、減少動態、沒有 JavaScript。用法：node tools/interact.mjs
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const { chromium } = createRequire(new URL('../openwhy/package.json', import.meta.url))('playwright');
const Y = 'http://127.0.0.1:4401/', H = 'http://127.0.0.1:4402/';
const browser = await chromium.launch();
const run = async (name, url, opts, fn) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, ...opts });
  const p = await ctx.newPage();
  try {
    await p.goto(url); await p.waitForTimeout(500); await fn(p); console.log('通過', name); return true;
  } catch (e) { console.log('沒過', name, e.message.slice(0, 300)); return false; } finally { await ctx.close(); }
};
const text = (p, s) => p.locator(s).first().innerText();
const blind = async (p) => {
  await p.focus('input[name=score]');
  await p.keyboard.press('Space');
  await p.keyboard.press('ArrowRight');
  assert.equal(await p.locator('.is-open').count(), 0, '移動選項時不能揭曉');
  assert.ok((await text(p, '[data-sum]')).includes('2 分'));
  await p.click('[data-hand]', { force: true }); // 還不能交，但按了要說缺什麼
  assert.equal(await p.locator('.is-open').count(), 0, '沒有指出依據不能交');
  assert.ok((await text(p, '[data-sum]')).includes('哪一句'));
  await p.locator('.why').nth(1).click();
  await p.click('[data-hand]');
  assert.ok((await text(p, '.rule li')).includes('5 分'));
  assert.ok((await text(p, '[data-sum]')).includes('差 3 分'));
  await p.keyboard.press('ArrowRight');
  assert.ok((await text(p, '[data-sum]')).includes('差 2 分'), '交出後改分要重算');
};
const ok = await Promise.all([
  run('問底：連按五次上鍵就拉到底', Y, {}, async (p) => {
    await p.focus('[data-handle]');
    await p.waitForTimeout(1500);
    for (let i = 0; i < 5; i++) await p.keyboard.press('ArrowUp');
    await p.waitForTimeout(700);
    assert.equal(await p.getAttribute('[data-handle]', 'aria-valuenow'), '100');
  }),
  run('問底：用滑鼠拖地面，換題會放回去', Y, {}, async (p) => {
    const h = p.locator('[data-handle]');
    await h.scrollIntoViewIfNeeded(); await p.waitForTimeout(1500);
    const b = await h.boundingBox();
    await p.mouse.move(b.x + 40, b.y + 40); await p.mouse.down(); await p.mouse.move(b.x + 40, b.y - 260, { steps: 8 }); await p.mouse.up();
    await p.waitForTimeout(1100);
    assert.equal(await h.getAttribute('aria-valuenow'), '100');
    await p.locator('[data-q=pay]').dispatchEvent('click');
    await p.waitForTimeout(1200);
    assert.equal(await h.getAttribute('aria-valuenow'), '0');
    assert.ok((await text(p, '[data-ask]')).includes('薪水'));
  }),
  run('問底：柱子數跟文字走，文字不送出', Y, {}, async (p) => {
    const sent = []; p.on('request', (r) => sent.push(r.url()));
    assert.equal(await text(p, '[data-count]'), '2');
    await p.click('[data-sample]'); assert.equal(await text(p, '[data-count]'), '4');
    await p.click('[data-clear]'); assert.equal(await text(p, '[data-count]'), '0');
    await p.fill('#answer', '我只花一天就把退貨單整理完'); assert.equal(await text(p, '[data-count]'), '2');
    assert.deepEqual(sent, []);
  }),
  run('問底：減少動態時內容全部看得到', Y, { reducedMotion: 'reduce' }, async (p) => {
    assert.ok(await p.locator('[data-say]').isVisible()); assert.ok(!(await p.locator('[data-handle]').isVisible()));
    await p.click('[data-q=weak]'); assert.ok((await text(p, '[data-real]')).includes('出錯'));
  }),
  run('問底：沒有 JS 時不留沒反應的按鈕', Y, { javaScriptEnabled: false }, async (p) => {
    assert.ok(await p.locator('[data-say]').isVisible());
    for (const s of ['.dig__tabs', '.prac__act', '.scene']) assert.ok(!(await p.locator(s).isVisible()), s);
  }),
  run('原話：分數連到原話，報讀也聽得到', H, {}, async (p) => {
    assert.ok((await p.textContent('[data-note]')).includes('退貨單'));
    await p.click('[data-score=judge]');
    assert.ok((await p.textContent('[data-note]')).includes('尺寸'));
    await p.click('[data-score=team]'); assert.ok(await p.locator('[data-none]').isVisible());
  }),
  run('原話：交出去才看得到別人的分數', H, {}, blind),
  run('原話：減少動態時一樣可以交分', H, { reducedMotion: 'reduce' }, blind),
  run('原話：拖場次時總價與報讀一致', H, {}, async (p) => {
    await p.fill('#n', '83'); await p.waitForTimeout(700);
    assert.equal(await text(p, '[data-total]'), '8,480'); assert.equal(await p.getAttribute('#n', 'aria-valuetext'), '83 場，NT$8,480');
  }),
  run('原話：沒有 JS 時不留沒反應的控制項', H, { javaScriptEnabled: false }, async (p) => {
    for (const s of ['.cost__in', '.rule__go']) assert.ok(!(await p.locator(s).isVisible()), s);
    assert.ok((await text(p, '.cost')).includes('例如一季面試 35 場'));
  }),
]);
await browser.close();
process.exit(ok.every(Boolean) ? 0 : 1);
