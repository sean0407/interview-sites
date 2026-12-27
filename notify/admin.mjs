// 給 Sean 用：看人數、匯出名單。要用資料庫擁有者的連線，網站的帳號讀不到。
//   NOTIFY_ADMIN_URL='postgres://…' node admin.mjs openwhy count
//   NOTIFY_ADMIN_URL='postgres://…' node admin.mjs openwhy export ~/名單.csv
import postgres from 'postgres';
import { open } from 'node:fs/promises';

const [, , site, act, file] = process.argv;
const PLACES = { openwhy: ['practice', 'price'], opensaid: ['score', 'cost'] }[site];
const wrong = !PLACES || !['count', 'export'].includes(act) || (act === 'export' && !file) ? '用法：node admin.mjs <openwhy 或 opensaid> count，或 export <要存的檔案>'
  : !process.env.NOTIFY_ADMIN_URL ? '先設定 NOTIFY_ADMIN_URL（資料庫擁有者的連線網址）。' : '';
if (wrong) { console.error(wrong); process.exit(1); }

const sql = postgres(process.env.NOTIFY_ADMIN_URL, { max: 1 });
try {
  const by = await sql`select place, count(*)::int as n from waitlist group by place order by place`;
  // 兩站的登記位置不同，看得出是不是連錯資料庫
  if (by.some((r) => !PLACES.includes(r.place))) throw new Error(`這個資料庫不是 ${site} 的，沒有執行。`);
  if (act === 'count') console.log(`${site}：${by.reduce((n, r) => n + r.n, 0)} 人${by.map((r) => `，${r.place} ${r.n}`).join('')}`);
  else {
    const rows = await sql`select email, place, to_char(created_at at time zone 'Asia/Taipei', 'YYYY-MM-DD HH24:MI') as at from waitlist order by created_at`;
    const f = await open(file, 'wx', 0o600).catch((e) => { throw new Error(e.code === 'EEXIST' ? `${file} 已經存在，沒有覆蓋。` : `不能寫入 ${file}`); });
    await f.writeFile(`\uFEFFEmail,位置,登記時間\n${rows.map((r) => `${r.email},${r.place},${r.at}`).join('\n')}\n`);
    await f.close();
    console.log(`${site}：匯出 ${rows.length} 筆到 ${file}。這是個資，用完請刪掉。`);
  }
} catch (e) { console.error(e.message); process.exitCode = 1; } finally { await sql.end(); }
