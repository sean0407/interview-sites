// 兩站的互動：正常、減少動態、沒有 JavaScript。用法：node tools/interact.mjs
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const { chromium } = createRequire(new URL('../openwhy/package.json', import.meta.url))('playwright');
const Y = 'http://127.0.0.1:4401/', H = 'http://127.0.0.1:4402/';
const browser = await chromium.launch({ args: ['--use-angle=metal'] });
// 一次最多開 6 頁：全部一起開，立體繪圖會把電腦占滿，量到的是電腦多忙，不是頁面對不對
let busy = 0; const line = [];
const run = async (...test) => {
  if (busy >= 6) await new Promise((go) => line.push(go)); else busy++;
  try { return await one(...test); } finally { if (line.length) line.shift()(); else busy--; }
};
const one = async (name, url, { noGL, still, ...opts }, fn) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, ...opts });
  const p = await ctx.newPage();
  const errors = []; p.on('pageerror', (e) => errors.push(e.message));
  if (noGL) await p.addInitScript(() => { const f = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { return t === 'webgl2' ? null : f.call(this, t, ...a); }; });
  if (still) await p.route(url, async (r) => { const x = await r.fetch(); await r.fulfill({ response: x, body: (await x.text()).replace('data-stage', 'data-stage data-sway="0"') }); });
  try {
    await p.goto(url); await p.waitForTimeout(500); await fn(p); assert.deepEqual(errors, []); console.log('通過', name); return true;
  } catch (e) { console.log('沒過', name, e.message.slice(0, 300)); return false; } finally { await ctx.close(); }
};
const text = (p, s) => p.locator(s).first().innerText();
/** 等到出現這幾個字。畫面卡頓時動畫會自己放慢，所以不能只等固定的時間。 */
const shows = (p, s, want) => p.waitForFunction(([s, want]) => document.querySelector(s).textContent.includes(want), [s, want], { timeout: 15000 });
/** 等頁面捲完：一秒沒動才算停。電腦忙的時候平滑捲動要很久，不能只等固定的時間。 */
const stopped = (p) => p.evaluate(() => new Promise((ok) => { let y = scrollY, n = 0; const id = setInterval(() => { n = scrollY === y ? n + 1 : 0; y = scrollY; if (n >= 5) { clearInterval(id); ok(); } }, 200); }));
/** 兩張截圖有多少比例的點明顯不同。 */
const differ = (p, a, b) => p.evaluate(async (l) => {
  const [x, y] = await Promise.all(l.map(async (d) => { const i = await createImageBitmap(await (await fetch(`data:image/png;base64,${d}`)).blob()); const c = new OffscreenCanvas(i.width, i.height).getContext('2d'); c.drawImage(i, 0, 0); return c.getImageData(0, 0, i.width, i.height).data; }));
  let n = 0; for (let i = 0; i < x.length; i += 4) if (Math.abs(x[i] - y[i]) + Math.abs(x[i + 1] - y[i + 1]) + Math.abs(x[i + 2] - y[i + 2]) > 90) n++;
  return n / (x.length / 4);
}, [a, b].map((s) => s.toString('base64')));
const blind = async (p) => {
  await p.focus('input[name=score]');
  await p.keyboard.press('Space');
  await p.keyboard.press('ArrowRight');
  assert.equal(await p.locator('.is-open').count(), 0, '移動選項時不能揭曉');
  assert.ok((await text(p, '[data-sum]')).includes('2 分'));
  await p.click('[data-hand]', { force: true }); // 還不能交，但按了要說缺什麼
  assert.equal(await p.locator('.is-open').count(), 0, '沒有指出依據不能交');
  assert.ok((await text(p, '[data-sum]')).includes('哪一句'));
  // 頁面會捲過去請人點一句：停下來之後，每一句都要露出來，不能被跑出來的頁首蓋住
  await stopped(p);
  const hidden = await p.locator('.why').evaluateAll((l) => l.flatMap((e, i) => { const b = e.getBoundingClientRect(), top = document.elementFromPoint(b.x + b.width / 2, b.y + 4); return e.contains(top) ? [] : [`第 ${i + 1} 句在 ${Math.round(b.y)}，上面是 ${top?.tagName}.${top?.className}，捲到 ${Math.round(scrollY)}`]; }));
  assert.equal(hidden.join('；'), '', '要點的句子被蓋住');
  // 用滑鼠點的，游標還停在上面時，選到的那句要整句劃滿、字是深色，不能深底深字看不見
  for (const i of [0, 2, 3, 1]) {
    await p.locator('.why').nth(i).click(); await stopped(p); await p.locator('.why mark').nth(i).hover(); await p.waitForTimeout(500); // 停了再移到那句上面
    const m = await p.locator('.why mark').nth(i).evaluate(async (e) => { await Promise.allSettled(e.getAnimations().map((x) => x.finished)); const s = getComputedStyle(e); return { hover: e.matches(':hover'), size: s.backgroundSize, ink: s.color }; });
    assert.deepEqual(m, { hover: true, size: '100% 100%', ink: 'rgb(16, 36, 31)' }, `第 ${i + 1} 句選了要看得見`);
  }
  await p.click('[data-hand]');
  assert.ok((await text(p, '.rule li')).includes('5 分'));
  assert.ok((await text(p, '[data-sum]')).includes('差 3 分'));
  // 產品交了就不能改，示範也一樣：滑鼠、鍵盤都改不動，焦點留在結果上
  assert.equal(await p.evaluate(() => document.activeElement.hasAttribute('data-sum')), true, '交出後焦點要在結果上');
  await p.keyboard.press('ArrowRight');
  await p.locator('.scale label').nth(4).click({ force: true });
  assert.equal(await p.locator('input[name=score]:checked').getAttribute('value'), '2', '交出後不能改分');
  assert.equal(await p.locator('[data-blind] input:not(:disabled)').count(), 0);
  assert.ok((await text(p, '[data-sum]')).includes('差 3 分'));
};
const ok = await Promise.all([
  run('OpenWhy：換職缺，字和三個連結一起換', Y, {}, async (p) => {
    await p.waitForSelector('.is-3d'); await p.waitForTimeout(1200);
    const before = await p.locator('[data-link]').allInnerTexts();
    await p.click('[data-job=care]'); await p.waitForTimeout(1500);
    assert.equal(await p.getAttribute('[data-hero-word]', 'data-word'), '客服');
    const after = await p.locator('[data-link]').allInnerTexts();
    after.forEach((t, i) => assert.notEqual(t, before[i]));
  }),
  run('OpenWhy：積木可以拖著轉，放手馬上換字也會轉正', Y, { still: true }, async (p) => {
    await p.waitForSelector('.is-3d'); await p.waitForTimeout(1100);
    const slot = p.locator('[data-hero-word]'), b = await slot.boundingBox();
    const shot = async () => { await p.mouse.move(5, 5); await p.waitForTimeout(1200); return p.screenshot({ clip: { x: b.x, y: b.y, width: b.width, height: b.height } }); };
    const drag = async () => { await p.mouse.move(b.x + 100, b.y + 100); await p.mouse.down(); await p.mouse.move(b.x + 400, b.y + 100, { steps: 6 }); };
    // 開場動畫停了才算正面；慢的電腦會停得比較晚
    const end = Date.now() + 20000;
    let rest = await shot();
    for (let next; (next = await shot(), await differ(p, rest, next)) > 0.002; rest = next) assert.ok(Date.now() < end, '開場動畫沒有停');
    await drag(); await p.waitForTimeout(150);
    const mid = await p.screenshot({ clip: { x: b.x, y: b.y, width: b.width, height: b.height } });
    assert.ok(await differ(p, rest, mid) > 0.2, '拖了要轉');
    await p.mouse.up(); await p.click('[data-job=care]'); await p.waitForTimeout(2500);
    await p.click('[data-job=shop]'); await p.waitForTimeout(2500);
    const late = Date.now() + 15000;
    let d; while ((d = await differ(p, rest, await shot())) >= 0.05) assert.ok(Date.now() < late, `放手後要轉回來，差了 ${d}`);
    assert.equal(await slot.evaluate((e) => getComputedStyle(e).touchAction), 'pan-y');
  }),
  run('OpenWhy：找不到頁面時積木照樣出現', Y + 'nope', {}, async (p) => { await p.waitForSelector('.is-3d', { timeout: 4000 }); }),
  run('OpenWhy：顯示卡收走畫面時換回平面的字', Y, {}, async (p) => {
    await p.waitForSelector('.is-3d');
    await p.evaluate(() => document.querySelector('canvas').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext());
    await p.waitForTimeout(300); assert.ok(await p.locator('[data-hero-word] b').isVisible());
  }),
  run('OpenWhy：沒有立體繪圖時，字還是看得到', Y, { noGL: true }, async (p) => {
    assert.equal(await p.locator('.is-3d').count(), 0);
    assert.ok(await p.locator('[data-hero-word] b').isVisible());
    await p.click('[data-job=plan]'); assert.equal(await text(p, '[data-hero-word] b'), '企劃');
  }),
  run('OpenWhy：門開了才讀得到後面，換題會先關上', Y, {}, async (p) => {
    assert.ok(await p.locator('[data-behind]').evaluate((e) => e.inert));
    await p.click('[data-knob]'); await p.waitForTimeout(1300);
    assert.equal(await p.getAttribute('[data-knob]', 'aria-expanded'), 'true');
    assert.ok(!(await p.locator('[data-behind]').evaluate((e) => e.inert)));
    await p.click('[data-q=pay]');
    assert.equal(await p.getAttribute('[data-knob]', 'aria-expanded'), 'false');
    await shows(p, '[data-ask]', '薪水');
    assert.equal(await p.getAttribute('[data-knob]', 'aria-expanded'), 'false');
  }),
  run('OpenWhy：快速連點開門與換題，內容和按鈕一致', Y, {}, async (p) => {
    await p.click('[data-knob]'); await p.click('[data-q=pay]'); await p.click('[data-q=weak]'); await p.click('[data-knob]');
    await shows(p, '[data-real]', '出錯');
    await p.waitForTimeout(700); // 換好之後不能又被前一題蓋掉
    const on = await p.locator('[data-q][aria-pressed=true]').getAttribute('data-q');
    assert.equal(on, 'weak'); assert.ok((await text(p, '[data-real]')).includes('出錯'));
    assert.equal(await p.getAttribute('[data-knob]', 'aria-expanded'), 'true');
  }),
  run('OpenWhy：積木跟文字走，文字不送出', Y, {}, async (p) => {
    // 打的字不能離開網頁：不能有帶內容的請求，不能連到別的網站，網址和標頭裡也不能有打過的字。
    // 只有自己網站上、固定的檔案（例如瀏覽器自己抓的圖示）可以再載入。
    const sent = [], typed = '我只花一天就把退貨單整理完';
    p.on('request', (r) => sent.push({ url: r.url(), method: r.method(), body: r.postData(), type: r.resourceType(), head: JSON.stringify(r.headers()) }));
    p.on('websocket', (w) => sent.push({ url: w.url(), method: 'WS' }));
    assert.equal(await text(p, '[data-count]'), '2');
    await p.click('[data-sample]'); assert.equal(await text(p, '[data-count]'), '4');
    await p.click('[data-clear]'); assert.equal(await text(p, '[data-count]'), '0');
    await p.fill('#answer', typed); assert.equal(await text(p, '[data-count]'), '2');
    await p.locator('#answer').blur(); await p.waitForTimeout(600); // 晚一點才送的也要抓到
    const files = ['/favicon.svg', '/favicon.ico', '/apple-touch-icon.png'];
    const leak = sent.filter((r) => r.method !== 'GET' || r.body || !files.some((f) => r.url === new URL(f, Y).href) || [typed, encodeURIComponent(typed)].some((t) => r.head.includes(t)));
    assert.deepEqual(leak, []);
  }),
  run('OpenWhy：往下捲也找得到選單，段落標題不會被蓋住', Y, {}, async (p) => {
    const bottom = () => p.locator('.top').evaluate((e) => e.getBoundingClientRect().bottom);
    for (const y of [1500, 2600, 4200]) {
      await p.evaluate((t) => scrollTo({ top: t, behavior: 'instant' }), y); await p.waitForSelector('.top.is-fixed');
      await p.locator('.top').evaluate((e) => Promise.all(e.getAnimations().map((a) => a.finished))); // 滑下來的動畫停了才量
      const b = await bottom(); assert.ok(b > 40 && b < 90, `捲到 ${y}，頁首底是 ${b}`);
      assert.ok(await p.locator('.links a').first().isVisible());
    }
    await p.click('.links a[href="/#practice"]'); await stopped(p);
    const at = await p.locator('#practice').evaluate((e) => e.getBoundingClientRect().top), b = await bottom();
    assert.ok(at >= b - 1, `標題在 ${at}，頁首底是 ${b}，捲到 ${await p.evaluate(() => scrollY)}`);
  }),
  ...[[375, 667], [320, 568]].map(([width, height]) => run(`OpenWhy：${width} 手機上，打字區和四塊積木在同一屏`, Y, { viewport: { width, height } }, async (p) => {
    await p.click('[data-clear]');
    await p.locator('#answer').evaluate((e) => scrollTo({ top: e.getBoundingClientRect().top + scrollY - 80, behavior: 'instant' })); await p.waitForTimeout(500);
    const box = await p.locator('#answer').boundingBox(), last = await p.locator('.wall li').last().boundingBox(), n = await p.locator('.wall__n').boundingBox();
    assert.ok(box.y >= 62 && last.y > box.y && n.y + n.height < height, JSON.stringify({ box, last, n }));
    assert.ok(n.y + n.height - box.y < 330, '鍵盤打開時也要看得到');
  })),
  run('OpenWhy：減少動態時內容全部看得到', Y, { reducedMotion: 'reduce' }, async (p) => {
    assert.ok(await p.locator('[data-say]').isVisible()); assert.ok(!(await p.locator('[data-knob]').isVisible()));
    await p.click('[data-q=weak]'); assert.ok((await text(p, '[data-real]')).includes('出錯'));
  }),
  run('OpenWhy：沒有 JS 時不留沒反應的按鈕', Y, { javaScriptEnabled: false }, async (p) => {
    assert.ok(await p.locator('[data-say]').isVisible());
    for (const s of ['.hero .tabs', '.why .tabs', '[data-knob]', '.prac__act', '.wall']) assert.ok(!(await p.locator(s).isVisible()), s);
  }),
  run('OpenSaid：問到底，差一截的要追問才會頂到', H, {}, async (p) => {
    const next = '[data-next]', tally = () => text(p, '[data-tally]');
    await p.click('[data-need=plan]');
    assert.ok((await tally()).includes('0／5')); assert.ok((await p.textContent('[data-need=plan]')).includes('還差一點'));
    await p.click(next); assert.ok((await text(p, '[data-q]')).startsWith('追問')); assert.ok((await tally()).includes('1／5'));
    for (let i = 0; i < 4; i++) await p.click(next);
    assert.ok((await tally()).includes('5／5')); assert.equal(await text(p, next), '重新問一次');
    await p.click(next); assert.ok((await tally()).includes('1／5'));
  }),
  run('OpenSaid：按鈕寫什麼就做什麼', H, {}, async (p) => {
    for (const id of ['find', 'calm', 'plan', 'find']) await p.click(`[data-need=${id}]`);
    assert.equal(await text(p, '[data-next]'), '問下一題'); await p.click('[data-next]');
    assert.ok((await text(p, '[data-q]')).includes('進貨'));
    for (const id of ['num', 'plan', 'find']) await p.click(`[data-need=${id}]`);
  }),
  run('OpenSaid：主按鈕直接問第一題，針板還看得到', H, {}, async (p) => {
    await p.click('[data-start]'); await p.waitForTimeout(900);
    assert.ok((await text(p, '[data-tally]')).includes('1／5'));
    const b = await p.locator('[data-need=find]').boundingBox(); assert.ok(b.y > 0 && b.y < 800);
    // 問過之後，左右兩顆按鈕寫的一樣，做的也一樣
    assert.equal(await text(p, '[data-start]'), await text(p, '[data-next]'));
    const q = await text(p, '[data-q]'); await p.click('[data-start]'); assert.notEqual(await text(p, '[data-q]'), q, '按了要有反應');
    assert.equal(await text(p, '[data-start]'), await text(p, '[data-next]'));
  }),
  run('OpenSaid：標籤不會跑掉，點得到', H, {}, async (p) => {
    const at = () => p.locator('[data-need]').evaluateAll((l) => l.map((e) => { const r = e.getBoundingClientRect(); return [r.x, r.y].map(Math.round).join(); }));
    await p.waitForSelector('.is-3d'); const a = await at(); await p.mouse.move(900, 300); await p.waitForTimeout(900);
    assert.deepEqual(await at(), a);
  }),
  run('OpenSaid：沒有立體繪圖時照樣能問', H, { noGL: true }, async (p) => {
    assert.ok(!/針|圓點/.test(await text(p, '[data-n1]')), '沒有針板就不提針');
    await p.click('[data-need=order]'); assert.ok((await text(p, '[data-a]')).includes('每週訂兩次'));
  }),
  run('OpenSaid：分數連到他說的話，報讀也聽得到', H, {}, async (p) => {
    for (const w of ['退貨單', '尺寸買錯']) assert.ok((await p.textContent('[data-note]')).includes(w), w);
    await p.click('[data-score=plan]');
    assert.ok((await p.textContent('[data-note]')).includes('備班'));
    await p.click('[data-score=lead]'); assert.ok(await p.locator('[data-none]').isVisible());
  }),
  run('OpenSaid：交出去才看得到別人的分數', H, {}, blind),
  run('OpenSaid：減少動態時一樣可以交分', H, { reducedMotion: 'reduce' }, blind),
  ...[1280, 375].map((width) => run(`OpenSaid：產品畫面 ${width} 寬載得到、有說明、標明虛構`, H, { viewport: { width, height: 800 } }, async (p) => {
    const shots = p.locator('.shot'); assert.equal(await shots.count(), 6);
    for (const s of await shots.all()) {
      const fold = s.locator('details:not([open]) > summary'); if (await fold.count()) await fold.click(); // 手機上收起來的，打開再看
      await s.scrollIntoViewIfNeeded(); const img = s.locator('img');
      await img.evaluate((e) => e.complete || new Promise((r) => { e.onload = e.onerror = r; }));
      const x = await img.evaluate((e) => ({ src: e.currentSrc, ratio: Math.abs(e.naturalWidth / e.naturalHeight - e.clientWidth / e.clientHeight), alt: e.alt.length, w: e.clientWidth, lazy: e.loading }));
      assert.ok(x.src.endsWith(width < 561 ? '-phone.avif' : '-wide.avif'), x.src);
      assert.ok(x.ratio < 0.02 && x.alt > 20 && x.w > 250 && x.lazy === 'lazy', JSON.stringify(x));
      assert.ok((await s.innerText()).includes('虛構'));
    }
  })),
  ...[1280, 820, 375].map((width) => run(`OpenSaid：${width} 寬印得完整，收起來的產品畫面也在`, H, { viewport: { width, height: 800 } }, async (p) => {
    const open = () => p.locator('.fold').evaluateAll((l) => l.map((d) => d.open));
    const pages = async () => (await p.pdf({ format: 'A4', printBackground: true })).toString('latin1').match(/\/Type\s*\/Page\b/g).length;
    // 圖載得慢時按列印，也要先留好位置：先擋住圖印一次，放行、載好之後再印一次
    let go; const wait = new Promise((r) => { go = r; });
    await p.route('**/shots/*', async (r) => { await wait; await r.continue(); }); await p.reload(); await p.waitForTimeout(500);
    assert.deepEqual(await open(), Array(5).fill(width > 900));
    if (width < 901) await p.locator('.fold summary').nth(1).click(); // 自己打開過的，印完還要開著
    const before = await open(), direct = await pages();
    await stopped(p); assert.deepEqual(await open(), before, '印完要還原');
    go(); await p.locator('.fold').evaluateAll((l) => l.forEach((d) => { d.open = true; }));
    for (const img of await p.locator('.shot img').all()) { await img.scrollIntoViewIfNeeded(); await img.evaluate((e) => e.complete || new Promise((r) => { e.onload = e.onerror = r; })); }
    assert.equal(direct, await pages(), '直接印和全部打開再印，頁數要一樣，少了就是後面被切掉');
  })),
  run('OpenSaid：從別頁過來，螢光筆只劃過那一個標題', H + 'method/', {}, async (p) => {
    assert.equal(await p.locator('.is-swept').count(), 0, '直接打開不劃');
    await p.click('.mrules .btn'); await p.waitForURL('**/#score'); await p.waitForSelector('#blind-h.is-swept');
    assert.equal(await p.locator('.is-swept').count(), 1);
  }),
  ...[['OpenWhy', Y, 'a.mark'], ['OpenSaid', H, '.mrules .btn']].map(([name, url, link]) => run(`${name}：瀏覽器略過換頁動畫時不留錯誤`, url + 'method/', {}, async (p) => { // 電腦忙的時候瀏覽器會自己略過
    await p.addInitScript(() => addEventListener('pagereveal', (e) => { if (e.viewTransition) { window.skipped = true; e.viewTransition.skipTransition(); } }));
    await p.locator(link).first().click(); await p.waitForURL((u) => u.pathname === '/'); await p.waitForFunction(() => window.skipped); await p.waitForTimeout(300);
  })),
  ...[['OpenWhy', Y, 'a.mark'], ['OpenSaid', H, '.mrules .btn']].map(([name, url, link]) => run(`${name}：離開的那一頁略過換頁動畫時也不留錯誤`, url + 'method/', {}, async (p) => {
    await p.addInitScript(() => addEventListener('pageswap', (e) => { if (e.viewTransition) { sessionStorage.skipped = 1; setTimeout(() => e.viewTransition.skipTransition()); } }));
    await p.reload(); await p.waitForTimeout(300);
    await p.locator(link).first().click(); await p.waitForURL((u) => u.pathname === '/'); await p.waitForFunction(() => sessionStorage.skipped); await p.waitForTimeout(600);
  })),
  ...[[1280, 800], [1366, 900]].map(([width, height]) => run(`OpenWhy：${width} 桌面上，練習從標題到結果都在同一屏`, Y, { viewport: { width, height } }, async (p) => {
    await p.evaluate(() => document.fonts.ready); await p.click('.links a[href="/#practice"]'); await stopped(p);
    await p.click('[data-sample]'); await stopped(p);
    const [top, title, end] = await p.evaluate(() => [document.querySelector('.top').getBoundingClientRect().bottom, document.querySelector('#prac-h').getBoundingClientRect().top, document.querySelector('[data-done]').getBoundingClientRect().bottom]);
    assert.ok(title >= top - 1 && end <= height, JSON.stringify({ top, title, end }));
  })),
  run('OpenWhy：自己寫的字，看過、改過範例都拿得回來', Y, {}, async (p) => {
    const field = p.locator('#answer'), sample = () => p.click('[data-sample]'), own = () => p.locator('[data-clear]').click();
    await field.fill('我的原稿：上週我一個人點完倉庫。'); await sample();
    await field.press('End'); await field.pressSequentially('多打幾個字'); const edited = await field.inputValue();
    await own(); assert.equal(await field.inputValue(), '我的原稿：上週我一個人點完倉庫。');
    await sample(); assert.equal(await field.inputValue(), edited, '改過的範例也還在');
    await sample(); await own(); assert.equal(await field.inputValue(), '我的原稿：上週我一個人點完倉庫。');
    await p.reload(); await field.press('Control+End'); await field.press('Backspace'); await field.press('Backspace'); await own();
    assert.equal(await field.inputValue(), '', '刪了幾個字的開頭範例也清得掉');
  }),
  run('OpenSaid：什麼都沒選就交，帶到第一步', H, {}, async (p) => {
    await p.click('[data-hand]', { force: true });
    assert.equal(await p.evaluate(() => document.activeElement.name), 'why');
    assert.ok((await text(p, '[data-sum]')).startsWith('先點出依據'));
  }),
  run('OpenSaid：減少動態時換頁不劃標題', H + 'method/', { reducedMotion: 'reduce' }, async (p) => {
    await p.click('.mrules .btn'); await p.waitForURL('**/#score'); await p.waitForTimeout(600);
    assert.equal(await p.locator('.is-swept').count(), 0);
  }),
  run('OpenSaid：拖場次時總價與報讀一致', H, {}, async (p) => {
    await p.fill('#n', '83');
    await p.waitForFunction(() => document.querySelector('[data-total]').textContent === '8,480', null, { timeout: 5000 }); // 數字會跑一段動畫
    assert.equal(await p.getAttribute('#n', 'aria-valuetext'), '83 場，NT$8,480');
  }),
  run('OpenSaid：沒有 JS 時不留沒反應的控制項', H, { javaScriptEnabled: false }, async (p) => {
    for (const s of ['.cost__in', '.rule__go', '[data-next]']) assert.ok(!(await p.locator(s).isVisible()), s);
    assert.ok((await text(p, '.cost')).includes('例如一季面試 35 場'));
  }),
]);
await browser.close();
process.exit(ok.every(Boolean) ? 0 : 1);
