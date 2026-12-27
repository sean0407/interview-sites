// 字型很慢才到時，頁面不能報錯，標題也要看得到。
// 起因：OpenSaid 的連線動畫曾在字型載入前讀到空的線而報錯。
// 用法：node tools/slow-fonts.mjs <url> [url…]
import { createRequire } from 'node:module';
const { chromium } = createRequire(new URL('../openwhy/package.json', import.meta.url))('playwright');
const browser = await chromium.launch();
let bad = 0;
await Promise.all(process.argv.slice(2).map(async (url) => {
  const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.route('**/*.woff2', async (r) => { await new Promise((ok) => setTimeout(ok, 1500)); await r.continue(); });
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1000);
  const seen = await page.locator('h1').isVisible();
  await page.waitForTimeout(1500);
  const ok = seen && !errors.length;
  if (!ok) bad++;
  console.log(ok ? '通過' : '沒過', url, JSON.stringify({ seen, errors: [...new Set(errors)] }));
}));
await browser.close();
process.exit(bad ? 1 : 0);
