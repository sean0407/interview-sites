// 公開前的最後一關：說明還沒填完、或還在用 Turnstile 測試金鑰，就不能部署。用法：node ready.mjs openwhy
import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const site = process.argv[2];
if (!['openwhy', 'opensaid'].includes(site)) { console.error('用法：node ready.mjs <openwhy 或 opensaid>'); process.exit(1); }
const dist = fileURLToPath(new URL(`../${site}/dist`, import.meta.url));
const bad = new Set();
for (const f of await readdir(dist, { recursive: true })) {
  if (!/\.(html|js)$/.test(f)) continue;
  const text = await readFile(path.join(dist, f), 'utf8');
  if (text.includes('【待填')) bad.add('個資說明還沒填收集者名稱或聯絡信箱（src/data/site.ts 的 privacy）');
  if (/[123]x0{20}/.test(text)) bad.add('還在用 Turnstile 測試金鑰（建置時要設 PUBLIC_TURNSTILE_KEY）');
}
if (bad.size) { console.error(`${site} 還不能公開：\n${[...bad].map((b) => `- ${b}`).join('\n')}`); process.exit(1); }
console.log(`${site} 可以部署`);
