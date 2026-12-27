// 公開前的最後一關：說明還沒填完、或還在用 Turnstile 測試金鑰，就不能部署。用法：node ready.mjs openwhy
// 測試網站用 node ready.mjs openwhy test：說明可以沒填完，但一定要有測試標示和不收錄標記。
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const [, , site, mode] = process.argv, test = mode === 'test';
if (!['openwhy', 'opensaid'].includes(site)) { console.error('用法：node ready.mjs <openwhy 或 opensaid>'); process.exit(1); }
const dist = process.argv[4] ?? fileURLToPath(new URL(`../${site}/${test ? 'dist-test' : 'dist'}`, import.meta.url));
const bad = new Set();
for (const f of await readdir(dist, { recursive: true })) {
  if (!/\.(html|js)$/.test(f)) continue;
  const text = await readFile(path.join(dist, f), 'utf8');
  if (!test && text.includes('【待填')) bad.add('個資說明還沒填收集者名稱或聯絡信箱（src/data/site.ts 的 privacy）');
  if (test && f.endsWith('.html') && !(text.includes('content="noindex"') && text.includes('<title>測試版'))) bad.add(`${f} 沒有測試標示或不收錄標記`);
  if (!test && f.endsWith('.html') && text.includes('<title>測試版')) /* 只看頁面：正式版的程式裡也有測試版的提示文字 */ bad.add('這是測試版的成品，不能當正式版');
  if (/[123]x0{20}/.test(text)) bad.add('還在用 Turnstile 測試金鑰（建置時要設 PUBLIC_TURNSTILE_KEY）');
}
if (bad.size) { console.error(`${site} 還不能公開：\n${[...bad].map((b) => `- ${b}`).join('\n')}`); process.exit(1); }
if (test) await writeFile(path.join(dist, '_headers'), '/*\n  X-Robots-Tag: noindex, nofollow\n');
console.log(`${site}${test ? '（測試網站）' : ''} 可以部署`);
