// 手機寬度檢查（含通知表單的錯誤訊息與很長的 Email）：每一頁在 320、375，正常內容、塞長內容、按過各個按鈕之後各一次。
// 看四件事：沒有東西超出右邊、頂端看得到第一個內容、沒有文字被擠成直排、點得到的東西夠大。
import { createRequire } from 'node:module';
const { chromium } = createRequire(new URL('../openwhy/package.json', import.meta.url))('playwright');
const pages = [4401, 4402].flatMap((p) => ['', 'method/', 'privacy/', 'nope'].map((x) => `http://127.0.0.1:${p}/${x}`));
const browser = await chromium.launch({ args: ['--use-angle=metal'] });
let bad = 0;
await Promise.all(pages.flatMap((url) => [320, 375].flatMap((width) => [[0, 0], [1, 0], [0, 1]].map(async ([long, acted]) => {
  const page = await browser.newPage({ viewport: { width, height: 700 } });
  await page.route('https://challenges.cloudflare.com/**', (r) => r.abort());
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(url); await page.waitForTimeout(900);
  if (acted) for (const s of ['[data-job=care]', '[data-q=weak]', '[data-knob]', '[data-sample]', '[data-need=plan]', '[data-next]', '[data-score=lead]']) if (await page.locator(s).count()) await page.click(s);
  if (acted) for (const f of await page.locator('[data-notify]').all()) { await f.locator('input').fill(`${'long'.repeat(15)}@${'example'.repeat(12)}`); await f.locator('button').click(); }
  if (acted) await page.waitForTimeout(1500);
  const r = await page.evaluate((stuff) => {
    if (stuff) document.querySelectorAll('main p:not([class*=__n]), main h3, main li, main dd, main td').forEach((e) => { if (!e.children.length && e.textContent.trim()) e.textContent += '這是一段很長很長的測試文字ABCDEFGHIJKLMN'.repeat(2); });
    const W = document.documentElement.clientWidth, out = [], thin = [], small = [];
    const clipped = (e) => { for (let p = e.parentElement; p; p = p.parentElement) if (/clip|hidden/.test(getComputedStyle(p).overflowX) && p !== document.body) return true; return false; };
    document.querySelectorAll('body *').forEach((e) => {
      const b = e.getBoundingClientRect(), s = getComputedStyle(e);
      if (!b.width || s.visibility === 'hidden' || e.closest('.sr, .skip, [inert], details:not([open])')) return;
      const text = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && !e.closest('[aria-hidden=true], [data-leaf]');
      if ((b.right > W + 1 || (text && b.left < -1)) && (text || !clipped(e))) out.push(`${e.tagName}.${e.className}`);
      const own = [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join('');
      if (own.length > 5 && b.width < parseFloat(s.fontSize) * 2.6 && b.height > parseFloat(s.fontSize) * 5) thin.push(own.slice(0, 12));
      if (!stuff && e.matches('a, button, summary') && b.height < 24) small.push(own.slice(0, 12));
    });
    const h = document.querySelector('h1').getBoundingClientRect();
    return { scroll: document.documentElement.scrollWidth > W, out: [...new Set(out)].slice(0, 4), thin, small, top: h.top >= 0 && h.top < 400 };
  }, !!long);
  if (acted) r.top = true; // 按過之後捲到別處，頂端已在第一種情況量過
  const ok = !r.scroll && !r.out.length && !r.thin.length && !r.small.length && r.top && !errors.length;
  if (!ok) { bad++; console.log('沒過', url, width, long ? '長內容' : acted ? '按過之後' : '', JSON.stringify({ ...r, errors })); }
  await page.close();
}))));
// 標題不能斷在詞中間，六種寬度都看：有「|」的，每一段（.ph）都要放得進一行；沒有的，用斷詞判斷。
const titles = 'h1, h2, h3, .steps__w, .door__q, .steps__eg, .flip__q, .mlist__r, .mrules__q, .foot__q, .foot__a, .scale span, .desk mark, .prac label, .faq summary';
let cut = 0;
await Promise.all(pages.map(async (url) => {
  const page = await browser.newPage();
  for (const width of [320, 375, 768, 1024, 1366, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(url);
    // 要用網站自己的字型量：fonts.ready 可能在字型開始下載之前就好了
    const fonts = await page.evaluate(() => Promise.all([...document.fonts].map((f) => f.load().then(() => '', () => `${f.family} ${f.weight}`))));
    if (fonts.some(Boolean)) { cut++; console.log('字型沒載到', url, width, fonts.join(' ')); continue; }
    const found = await page.evaluate((titles) => {
      const words = new Intl.Segmenter('zh-Hant', { granularity: 'word' }), out = [];
      const check = (e, strict) => { // 逐字看位置，找出換行的地方
        const walk = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); let text = ''; const at = [];
        for (let n; (n = walk.nextNode());) for (let i = 0; i < n.data.length; i++) {
          const g = document.createRange(); g.setStart(n, i); g.setEnd(n, i + 1);
          const b = g.getClientRects()[0]; if (b?.width && !n.parentElement.closest('.sr')) { text += n.data[i]; at.push(b); }
        }
        const starts = new Set([...words.segment(text)].map((s) => s.index));
        for (let i = 1; i < text.length; i++) if (at[i].top - at[i - 1].top > at[i].height * 0.4 && (strict || !starts.has(i))) out.push(`${text.slice(0, i)}／${text.slice(i)}`);
      };
      for (const e of document.querySelectorAll(titles)) {
        if (!e.checkVisibility()) continue;
        const parts = e.querySelectorAll('.ph');
        if (parts.length > 1) parts.forEach((p) => check(p, true)); else check(e, false);
      }
      return [...new Set(out)];
    }, titles);
    if (found.length) { cut += found.length; console.log('斷在詞中間', url, width, found.join(' | ')); }
  }
  await page.close();
}));
// 看得到的按鈕、連結和選項都要點得到，不能被別的東西蓋住。只看 1280 寬時漏掉過一次：針板的「找原因」在 1366 被大標題蓋住。
let covered = 0;
await Promise.all([4401, 4402].flatMap((p) => [[320, 700], [375, 700], [768, 1024], [1024, 768], [1280, 800], [1366, 900], [1440, 900], [1920, 1080]].map(async ([width, height]) => {
  const url = `http://127.0.0.1:${p}/`, page = await browser.newPage({ viewport: { width, height } });
  await page.route('https://challenges.cloudflare.com/**', (r) => r.abort());
  await page.goto(url); await page.waitForTimeout(1500);
  const found = await page.evaluate(async () => {
    const out = [];
    for (const e of document.querySelectorAll('main a, main button, main summary, main label:has(input)')) {
      if (!e.checkVisibility({ visibilityProperty: true }) || e.closest('.sr, .skip, [inert]')) continue;
      e.scrollIntoView({ block: 'center', behavior: 'instant' });
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const b = [...e.getClientRects()].find((r) => r.width > 1 && r.height > 1); if (!b) continue;
      const top = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2);
      if (!top || !(e.contains(top) || top.contains(e) && getComputedStyle(e).pointerEvents === 'none')) out.push(`${e.textContent.trim().slice(0, 12)} 被 ${top?.tagName}.${top?.className} 蓋住`);
    }
    return out;
  });
  if (found.length) { covered += found.length; console.log('點不到', url, width, found.join(' | ')); }
  await page.close();
})));
bad += cut + covered;
await browser.close();
console.log(bad ? `${bad} 個沒過` : `手機版面 ${pages.length * 6} 個組合都通過，標題在六種寬度都沒有斷在詞中間，八種寬度的按鈕都點得到`);
process.exit(bad ? 1 : 0);
