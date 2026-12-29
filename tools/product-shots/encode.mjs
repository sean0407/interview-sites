// PNG 原檔 → AVIF、WebP。由好往下試，第一個小於 44,500 位元組的就用；不帶任何附加資料。字多的畫面用 WebP 近無損，比有損小又清楚。
import { createRequire } from 'node:module'; import { readdirSync, writeFileSync } from 'node:fs';
const sharp = createRequire(new URL('../../opensaid/x.js', import.meta.url))('sharp');
const dir = new URL('./out/', import.meta.url).pathname, MAX = 44500;
for (const f of readdirSync(dir).filter(f => f.endsWith('.png')).sort()) {
  const p = dir + f, m = await sharp(p).metadata(), said = [];
  const go = async (ext, tries, make) => { for (const q of tries) { const b = await make(q).toBuffer(); if (b.length < MAX) { writeFileSync(p.replace('.png', '.' + ext), b); const n = await sharp(b).metadata(); return said.push(`${ext} ${(b.length / 1024).toFixed(1)}KB q${q}${n.exif || n.icc || n.xmp ? ' HAS METADATA' : ''}`); } } said.push(ext + ' 太大'); };
  await go('avif', [62, 58, 54, 50, 46], q => sharp(p).avif({ quality: q, effort: 7, chromaSubsampling: '4:4:4' }));
  await go('webp', [100, 80, 60, 40, 20, 1], q => sharp(p).webp({ effort: 6, ...(q === 100 ? { lossless: true } : { nearLossless: true, quality: q }) }));
  console.log(f, m.width, m.height, said.join('  '));
}
