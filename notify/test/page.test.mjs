// 真瀏覽器：兩站的登記區、取消、每一種錯誤、關掉 JavaScript。Turnstile 的網頁程式用假的代替。
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { execFile } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { stack } from './stack.mjs';
const { chromium } = createRequire(new URL('../../openwhy/package.json', import.meta.url))('playwright');

let s, browser;
before(async () => { [s, browser] = await Promise.all([stack([4421, 4422], { limit: 100000 }), chromium.launch()]); });
after(async () => { await browser?.close(); await s?.stop(); });

const FAKE = `(() => { let n = 0; const w = {}; const go = (id) => setTimeout(() => window.__stall ? 0 : (window.__break || window.__fails-- > 0) ? w[id]['error-callback'](window.__code || '300030') : w[id].callback('real-' + Math.random()), 60);
  window.__resets = 0; window.turnstile = { render(el, o) { window.__size = o.size; el.style.cssText = 'height:65px;width:' + (o.size === 'compact' ? 150 : Math.max(300, el.clientWidth)) + 'px'; const id = 'w' + n++; w[id] = o; go(id); return id; }, reset(id) { window.__resets++; go(id); } }; window.notifyReady(); })()`;
const visit = async (site, path = '/', { js = true, script = FAKE, width = 1280 } = {}) => {
  const ctx = await browser.newContext({ viewport: { width, height: 800 }, javaScriptEnabled: js, reducedMotion: 'reduce' });
  const p = await ctx.newPage(), errors = [], asked = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await ctx.route('https://challenges.cloudflare.com/**', (r) => { asked.push(r.request().url()); return script ? r.fulfill({ contentType: 'text/javascript', body: script }) : r.abort(); });
  await p.goto(s.sites[site].url + path);
  return { p, asked, done: async () => { assert.deepEqual(errors, []); await ctx.close(); } };
};
const form = (p, place) => p.locator(`[data-notify][data-place=${place}]`);
const said = (f, want) => f.locator('[data-msg]').filter({ hasText: want }).waitFor({ timeout: 5000 });
const has = async (site, email) => (await s.own[site]`select place, notice from waitlist where email = ${email}`)[0];

for (const [site, place] of [['openwhy', 'price'], ['opensaid', 'cost']]) {
  test(`AC1：${site} 的 ${place} 可以登記；碰欄位之前不載入 Turnstile`, async () => {
    const { p, asked, done } = await visit(site), f = form(p, place), email = `${place}@example.com`;
    await p.waitForTimeout(300);
    assert.deepEqual(asked, [], 'AC11：一開頁不該載入');
    await f.locator('input').fill(email);
    await f.locator('input').press('Enter');
    await said(f, '登記好了');
    assert.ok(!(await f.locator('input').isVisible()));
    assert.equal(await p.evaluate(() => document.activeElement.hasAttribute('data-msg')), true, '焦點要停在結果上');
    assert.deepEqual({ ...(await has(site, email)) }, { place, notice: '2026-12-27' });
    assert.ok(!p.url().includes('email'));
    await done();
  });
}

test('AC5：在個資說明頁取消', async () => {
  await s.send('openwhy', 'notify', { email: 'bye@example.com' });
  const { p, done } = await visit('openwhy', '/privacy/'), f = p.locator('[data-notify=forget]');
  await f.locator('input').fill('Bye@example.com');
  await f.locator('button').click();
  await said(f, '已經刪掉了');
  assert.equal(await has('openwhy', 'bye@example.com'), undefined);
  await done();
});

test('AC3：每種錯誤都說得清楚，Email 不會不見，修好後可以再送', async () => {
  const { p, done } = await visit('openwhy'), f = form(p, 'price'), input = f.locator('input'), go = () => f.locator('button').click();
  await go(); await said(f, '先填 Email');
  await input.fill('mei@example'); await go(); await said(f, '好像不完整');
  assert.equal(await input.getAttribute('aria-invalid'), 'true');
  await input.fill('retry@example.com');
  assert.equal(await f.locator('[data-msg]').innerText(), '', '改了就收起錯誤');
  for (const [status, error, want] of [[503, 'down', '暫時收不到'], [429, 'busy', '太頻繁'], [403, 'human', '真人檢查'], [400, 'email', '好像不完整'], [500, null, '暫時收不到']]) {
    await p.route('**/api/notify', (r) => r.fulfill(error ? { status, json: { error } } : { status, body: '<h1>壞了</h1>' }), { times: 1 });
    await go(); await said(f, want);
    assert.equal(await input.inputValue(), 'retry@example.com');
  }
  await p.route('**/api/notify', (r) => r.abort('internetdisconnected'), { times: 1 });
  await go(); await said(f, '連不上');
  assert.equal(await input.inputValue(), 'retry@example.com');
  await go(); await said(f, '登記好了');
  assert.ok(await has('openwhy', 'retry@example.com'));
  await done();
});

test('AC3：真人檢查被擋或出錯時說明原因，恢復後不用重新整理', async () => {
  const a = await visit('opensaid', '/', { script: null }), f = form(a.p, 'cost');
  await f.locator('input').fill('block@example.com');
  await f.locator('button').click();
  await said(f, '載入不了');
  assert.equal(await f.locator('input').inputValue(), 'block@example.com');
  await a.p.context().unroute('https://challenges.cloudflare.com/**');
  await a.p.context().route('https://challenges.cloudflare.com/**', (r) => r.fulfill({ contentType: 'text/javascript', body: FAKE }));
  await f.locator('button').click();
  await said(f, '登記好了');
  await a.done();
  const b = await visit('opensaid', '/', { script: `window.__break = true; ${FAKE}` }), g = form(b.p, 'cost');
  await g.locator('input').fill('broken@example.com');
  await b.p.waitForTimeout(200); // 還沒按就先壞了
  await g.locator('button').click();
  await said(g, '（代碼 300030）');
  assert.doesNotMatch(await g.locator('[data-msg]').innerText(), /載入不了/, '檢查沒過和載入不了是兩回事');
  await b.p.evaluate(() => { window.__break = false; });
  await g.locator('button').click();
  await said(g, '登記好了');
  await b.done();
});

test('AC3：真人檢查偶爾失敗會自己重試；設定錯誤不重試', async () => {
  const a = await visit('openwhy', '/', { script: `window.__fails = 2; ${FAKE}` }), f = form(a.p, 'price');
  await f.locator('input').fill('flaky@example.com');
  await f.locator('button').click();
  await said(f, '登記好了');
  assert.equal(await a.p.evaluate(() => window.__resets), 2);
  await a.done();
  const b = await visit('openwhy', '/', { script: `window.__break = true; window.__code = '110200'; ${FAKE}` }), g = form(b.p, 'price');
  await g.locator('button').click(); // 還沒填：不該動到檢查
  await g.locator('input').fill('config@example.com');
  await b.p.waitForTimeout(1500);
  assert.equal(await b.p.evaluate(() => window.__resets), 0);
  await g.locator('button').click();
  await said(g, '（代碼 110200）');
  await b.done();
});

test('連按兩次只送一次', async () => {
  const { p, done } = await visit('openwhy'), f = form(p, 'price');
  let n = 0;
  await p.route('**/api/notify', async (r) => { n++; await new Promise((ok) => setTimeout(ok, 300)); await r.continue(); });
  await f.locator('input').fill('twice@example.com');
  await f.locator('button').dblclick();
  await f.locator('input').press('Enter');
  await said(f, '登記好了');
  assert.equal(n, 1);
  await done();
});

test('AC12：關掉 JavaScript 時沒有按了沒反應的表單，並說明怎麼做', async () => {
  for (const [site, path] of [['openwhy', '/'], ['opensaid', '/'], ['openwhy', '/privacy/']]) {
    const { p, done } = await visit(site, path, { js: false });
    assert.equal(await p.locator('[data-notify]:visible').count(), 0);
    assert.ok((await p.locator('.ring p:visible').allInnerTexts()).every((t) => t.includes('JavaScript')));
    await done();
  }
});

test('AC4：按鈕旁與說明頁寫齊該寫的事，沒有預先勾選', async () => {
  for (const site of ['openwhy', 'opensaid']) {
    const { p, done } = await visit(site), near = await p.locator('.ring__w').allInnerTexts();
    assert.equal(near.length, 1);
    for (const t of near) for (const w of ['收下', '寄一封', '30 天', '12 個月', '取消']) assert.ok(t.includes(w), w);
    assert.equal(await p.locator('[data-notify] [type=checkbox]').count(), 0);
    await p.goto(`${s.sites[site].url}/privacy/`);
    const all = await p.locator('main').innerText();
    for (const w of ['誰收的', '收什麼', '拿來做什麼', '放多久', '新加坡', 'Neon', 'Cloudflare', '查詢', '複本', '更正', '停止使用', '刪除', '不填會怎樣', '外洩', 'IP']) assert.ok(all.includes(w), w);
    await done();
  }
});

test('AC10：只用鍵盤也能登記，欄位字級至少 16px', async () => {
  const { p, done } = await visit('opensaid', '/', { width: 375 }), f = form(p, 'cost');
  await f.locator('input').focus();
  assert.ok(await f.locator('input').evaluate((e) => parseFloat(getComputedStyle(e).fontSize)) >= 16);
  await p.keyboard.type('keys@example.com');
  await p.keyboard.press('Tab');
  assert.equal(await p.evaluate(() => document.activeElement.type), 'submit');
  await p.keyboard.press('Space');
  await said(f, '登記好了');
  await done();
});

/** 捲過登記區的每一段，找出和它疊在一起的字、欄位、按鈕。頁首會蓋在內容上，另外在下一個測試看。 */
const covers = (p, sel) => p.evaluate(async (sel) => {
  const ring = document.querySelector(sel), hit = new Set(), top = ring.getBoundingClientRect().top + scrollY;
  const own = (e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim()) || e.matches('input, button, img, svg:not([aria-hidden])');
  const others = [...document.querySelectorAll('main *, footer *')].filter((e) => !ring.contains(e) && !e.contains(ring) && !e.closest('.sr, details:not([open]) > :not(summary)') && own(e));
  for (let y = top - innerHeight; y < top + ring.offsetHeight + 100; y += 120) {
    scrollTo({ top: y, behavior: 'instant' }); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const a = ring.getBoundingClientRect();
    for (const e of others) for (const b of e.getClientRects()) if (b.width && b.height && b.left < a.right - 1 && b.right > a.left + 1 && b.top < a.bottom - 1 && b.bottom > a.top + 1) hit.add(e.className || e.tagName);
  }
  return [...hit];
}, sel);
test('畫面：費用、方案和問答捲到哪裡都不壓到登記區；真的壓到時抓得出來', async () => {
  for (const [site, place] of [['openwhy', 'price'], ['opensaid', 'cost']]) for (const width of [375, 1440]) {
    const { p, done } = await visit(site, '/', { width }), sel = `#notify-${place}`;
    assert.deepEqual(await covers(p, sel), [], `${site} ${width}`);
    // 反過來試：登記區往上擠，或後面的標題蓋上來，都要抓到
    const undo = await p.addStyleTag({ content: `${sel} { margin-top: -9rem !important; }` });
    assert.notDeepEqual(await covers(p, sel), [], `${site} ${width} 往上擠要抓到`);
    await undo.evaluate((e, sel) => { // 問答的標題是會黏住的，把它移到登記區中間
      e.textContent = '';
      const h = document.querySelector('.faq > h2'), a = document.querySelector(sel).getBoundingClientRect();
      h.style.position = 'relative'; h.style.top = `${a.top + a.height / 2 - h.getBoundingClientRect().top}px`;
    }, sel);
    assert.notDeepEqual(await covers(p, sel), [], `${site} ${width} 標題蓋上來要抓到`);
    await done();
  }
});

test('畫面：用鍵盤走到登記區，欄位和按鈕不會躲在頁首下面', async () => {
  for (const [site, place] of [['openwhy', 'price'], ['opensaid', 'cost']]) for (const width of [375, 1440]) {
    const { p, done } = await visit(site, '/', { width }), f = form(p, place);
    await p.evaluate(() => scrollTo({ top: document.body.scrollHeight, behavior: 'instant' })); await p.waitForTimeout(200);
    await f.locator('a').focus();
    for (const s of ['button', 'input']) { // 往回走時頁首會出來
      await p.keyboard.press('Shift+Tab'); await p.waitForTimeout(500);
      const got = await f.locator(s).evaluate((e) => { const b = e.getBoundingClientRect(), at = document.elementFromPoint(b.x + b.width / 2, b.y + 4); return { on: document.activeElement === e, seen: e === at || e.contains(at) }; });
      assert.deepEqual(got, { on: true, seen: true }, `${site} ${width} ${s}`);
    }
    await done();
  }
});

test('畫面：按鈕滑過時仍和底色分得開；說明頁標題不斷字', async () => {
  const { p, done } = await visit('opensaid', '/', { width: 1440 }), ring = p.locator('#notify-cost');
  await ring.evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await ring.locator('button').hover();
  const [over, base] = await ring.evaluate((e) => [getComputedStyle(e.querySelector('button')).backgroundImage, getComputedStyle(e).backgroundColor]);
  assert.ok(!over.includes(base), `${over} 和底色 ${base} 相同`);
  await done();
  for (const site of ['openwhy', 'opensaid']) for (const width of [320, 1440]) {
    const v = await visit(site, '/privacy/', { width });
    assert.ok(await v.p.locator('h1 .ph').evaluateAll((l) => l.every((e) => e.offsetHeight < parseFloat(getComputedStyle(e).fontSize) * 1.6)), `${site} ${width} 標題斷字`);
    assert.ok(await v.p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${site} ${width} 超出右邊`);
    await v.done();
  }
});

test('手機：需要動手做的真人檢查框，320 與 375 都不超出右邊', async () => {
  for (const [site, path] of [['openwhy', '/'], ['opensaid', '/'], ['openwhy', '/privacy/']]) for (const width of [320, 375]) {
    const { p, done } = await visit(site, path, { width });
    for (const f of await p.locator('[data-notify]').all()) await f.locator('input').focus();
    await p.waitForFunction(() => window.__size);
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${site}${path} ${width}`);
    await done();
  }
});

test('測試網站：真的 Email 不離開瀏覽器；成品和正式版不會弄混', async () => {
  const at = (f) => fileURLToPath(new URL(f, import.meta.url)), out = path.join(s.tmp, 'dist-test'), run = promisify(execFile);
  await run('npx', ['astro', 'build', '--outDir', out], { cwd: at('../../openwhy'), env: { ...process.env, PUBLIC_TEST: '1', PUBLIC_TURNSTILE_KEY: '0x4TEST' } });
  const ready = (...a) => run('node', [at('../ready.mjs'), 'openwhy', ...a]).then(() => 'ok', (e) => e.stderr);
  assert.equal(await ready('test', out), 'ok');
  assert.match(await ready('live', out), /這是測試版的成品/);
  const live = path.join(s.tmp, 'dist-live');
  await run('npx', ['astro', 'build', '--outDir', live], { cwd: at('../../openwhy'), env: { ...process.env, PUBLIC_TEST: '', PUBLIC_TURNSTILE_KEY: '0x4LIVE' } });
  assert.doesNotMatch(await ready('live', live), /測試版的成品|測試金鑰/, '正式版不能被誤認成測試版');
  const { p, done } = await visit('openwhy'), sent = [];
  await p.route(`${s.sites.openwhy.url}/**`, async (r) => {
    const { pathname } = new URL(r.request().url());
    if (pathname.startsWith('/api/')) { sent.push(r.request().postData()); return r.fulfill({ json: { ok: true } }); }
    return r.fulfill({ path: path.join(out, pathname.endsWith('/') ? `${pathname}index.html` : pathname) });
  });
  await p.goto(s.sites.openwhy.url);
  const f = form(p, 'price');
  await f.locator('input').fill('real.person@gmail.com');
  await f.locator('button').click();
  await said(f, '這是測試版');
  assert.deepEqual(sent, []);
  await f.locator('input').fill('me@example.com');
  await f.locator('button').click();
  await said(f, '登記好了');
  assert.equal(sent.length, 1);
  await done();
  const page = path.join(out, 'index.html');
  await writeFile(page, (await readFile(page, 'utf8')).replace('content="noindex"', ''));
  assert.match(await ready('test', out), /沒有測試標示或不收錄標記/);
});
