// 只留網站實際用到的字，中文字型才不會有幾十 MB。改了文字後，建置時會自動重做。
import { readFile, writeFile, readdir, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import subsetFont from 'subset-font';
import { fonts } from './fonts.config.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.resolve(root, '../fonts-src');
const out = path.join(root, 'public/fonts');
let text = '';
for (const f of await readdir(path.join(root, 'src'), { recursive: true })) {
  if (/\.(astro|ts)$/.test(f)) text += await readFile(path.join(root, 'src', f), 'utf8');
}
for (const f of await readdir(path.resolve(root, '../notify/web'))) text += await readFile(path.resolve(root, '../notify/web', f), 'utf8');
const ascii = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join('');
const chars = [...new Set(text + ascii + '，。、；：？！「」『』（）／％…·＋')].filter((c) => c >= ' ').sort().join('');
await mkdir(out, { recursive: true });
for (const f of fonts) {
  const from = path.join(src, f.file);
  const to = path.join(out, f.out);
  if (!existsSync(from)) {
    if (existsSync(to)) { console.log(`沿用 ${f.out}（沒有原始字型 ${f.file}）`); continue; }
    throw new Error(`缺少原始字型 ${from}，見 README`);
  }
  const buf = await subsetFont(await readFile(from), chars, { targetFormat: 'woff2', variationAxes: { wght: f.wght } });
  await writeFile(to, buf);
  console.log(`${f.out} ${Math.round(buf.length / 1024)} KB，${[...chars].length} 字`);
}
