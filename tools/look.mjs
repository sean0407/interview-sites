// 手機與桌機版面檢查：node tools/look.mjs <網址> <輸出資料夾> [寬度,寬度] [chromium|webkit] [--sample]
// 量橫向溢出與被擠扁的文字，並把整頁一屏一屏拍下來；截圖仍要人看。
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
const { chromium, webkit } = createRequire(path.resolve(import.meta.dirname, '../openwhy/package.json'))('playwright');
const [url, out, widths = '320,375', engine = 'chromium'] = process.argv.slice(2);
const steps = process.env.ACT ? (await import(path.resolve(process.env.ACT))).default : null;
await mkdir(out, { recursive: true });
const browser = await (engine === 'webkit' ? webkit : chromium).launch();
let bad = 0;
await Promise.all(widths.split(',').map(async (w) => {
  const width = +w, height = width < 700 ? 760 : 900;
  const page = await browser.newPage({ viewport: { width, height }, hasTouch: width < 700 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1800);
  if (steps) await steps(page);
  const total = await page.evaluate(() => document.documentElement.scrollHeight);
  let n = 0;
  for (let y = 0; y < total; y += height - 60) {
    await page.evaluate((t) => scrollTo({ top: t, behavior: 'instant' }), y);
    await page.waitForTimeout(1300);
    await page.screenshot({ path: `${out}/${engine[0]}${width}-${String(n++).padStart(2, '0')}.png` });
  }
  const r = await page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const clipped = (el) => { for (let p = el.parentElement; p; p = p.parentElement) if (/clip|hidden|auto|scroll/.test(getComputedStyle(p).overflowX) && p !== document.body) return p.getBoundingClientRect().right <= vw + 1; return false; };
    const seen = [...document.querySelectorAll('main *, header *, footer *')].filter((e) => e.checkVisibility?.() ?? true);
    const wide = seen.filter((e) => { const b = e.getBoundingClientRect(); return b.width && (b.right > vw + 1 || b.left < -1) && !clipped(e) && !e.closest('[aria-hidden=true],.sr,.skip'); }).map((e) => `${e.tagName}.${e.className} ${Math.round(e.getBoundingClientRect().right)}`);
    const thin = seen.filter((e) => [...e.childNodes].some((c) => c.nodeType === 3 && c.data.trim().length > 5)).filter((e) => { const b = e.getBoundingClientRect(); const f = parseFloat(getComputedStyle(e).fontSize); return b.width && b.width < f * 3 && b.height > f * 4 && !e.closest('.sr'); }).map((e) => e.textContent.trim().slice(0, 20));
    return { scroll: document.documentElement.scrollWidth - vw, wide: wide.slice(0, 8), thin };
  });
  if (r.scroll > 0 || r.wide.length || r.thin.length || errors.length) bad++;
  console.log(engine, width, `${n} 張`, JSON.stringify({ ...r, errors }));
  await page.close();
}));
await browser.close();
process.exitCode = bad ? 1 : 0;
