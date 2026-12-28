// OpenWhy 的頁首離開首屏後一直都在；OpenSaid 往下捲收起、往回捲會回來。頁面不跳動、選單可操作；換頁後內容正常。
// 用法：node tools/head.mjs <url> <截圖資料夾>
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
const { chromium, webkit } = createRequire(new URL('../openwhy/package.json', import.meta.url))('playwright');
const [url, out] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
let bad = 0;
await Promise.all([[chromium, 'chromium', 1440], [chromium, 'chromium', 375], [webkit, 'webkit', 375], [webkit, 'webkit', 1440]].map(async ([b, name, w]) => {
  const br = await b.launch();
  const p = await br.newPage({ viewport: { width: w, height: 800 } });
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(url, { waitUntil: 'load' });
  await p.waitForTimeout(700);
  const place = () => p.evaluate(() => document.querySelector('.faq').getBoundingClientRect().top + scrollY);
  const top = () => p.evaluate(() => { const r = document.querySelector('.top').getBoundingClientRect(); return Math.round(r.bottom); });
  const to = async (y) => { await p.evaluate((v) => scrollTo({ top: v, behavior: 'instant' }), y); await p.waitForTimeout(600); };
  const a = await place();
  await to(1800); const hidden = await top();
  const b1 = await place();
  await to(1500); const shown = await top();
  await p.screenshot({ path: `${out}/${name}-${w}-back.png` });
  if (w < 800) { await p.click('.menu summary'); await p.waitForTimeout(300); await p.screenshot({ path: `${out}/${name}-${w}-menu.png` }); await p.keyboard.press('Escape'); }
  await p.focus('.foot a'); await p.waitForTimeout(500);
  await p.click('.foot nav a[href="/method/"]'); // 規則頁只在頁尾有連結
  await p.waitForURL('**/method/'); await p.waitForTimeout(1200);
  await p.screenshot({ path: `${out}/${name}-${w}-method.png` });
  const stays = (await p.title()).includes('OpenWhy'); // 兩站做法不同
  const ok = (stays ? hidden > 40 && hidden < 90 : hidden <= 0) && shown > 30 && Math.abs(a - b1) < 2 && !errors.length;
  if (!ok) bad++;
  console.log(ok ? '通過' : '沒過', name, w, { hidden, shown, jump: Math.round(b1 - a), errors });
  await br.close();
}));
process.exit(bad ? 1 : 0);
