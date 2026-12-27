// 給評審看的連續畫面：用過控制項之後的樣子。用法：node tools/film.mjs <埠> <資料夾>
import { createRequire } from 'node:module';
const { chromium } = createRequire(new URL('../openwhy/package.json', import.meta.url))('playwright');
const [port, out] = process.argv.slice(2);
const steps = port === '4401'
  ? [['[data-job=plan]', 500], [null, 500], [null, 1500], ['[data-knob]', 500], [null, 1200], ['[data-sample]', 1500]]
  : [['[data-start]', 1500], ['[data-need=plan]', 1500], ['[data-next]', 500], [null, 1300], ['[data-next]', 1500], ['[data-score=judge]', 1000]];
const b = await chromium.launch({ args: ['--use-angle=metal'] });
await Promise.all([[1440, 900], [390, 844]].map(async ([width, height]) => {
  const p = await b.newPage({ viewport: { width, height } });
  await p.goto(`http://127.0.0.1:${port}/`); await p.waitForTimeout(2500);
  let i = 0;
  for (const [s, ms] of steps) {
    if (s) { await p.locator(s).evaluate((e) => { const r = e.getBoundingClientRect(); if (r.top < 60 || r.bottom > innerHeight - 20) e.scrollIntoView({ block: 'center', behavior: 'instant' }); }); await p.waitForTimeout(400); await p.click(s); }
    await p.waitForTimeout(ms);
    await p.screenshot({ path: `${out}/${width}-${++i}${s ? '-after-click' : '-later'}.png` });
  }
}));
await b.close();
