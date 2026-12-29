// 檢查「每天自動刪除」：到期的真的刪掉、沒到期的留著、刪到一半失敗下次會接著刪。可以重複跑，只放 example.com 假資料，跑完自己收乾淨。
//   NOTIFY_TEST_URL='postgres://…' node sweep-check.mjs openwhy now     現在就檢查資料庫的刪除程式
//   NOTIFY_TEST_URL='postgres://…' node sweep-check.mjs openwhy plant   放假資料，等凌晨的排程來刪
//   NOTIFY_TEST_URL='postgres://…' node sweep-check.mjs openwhy seen    隔天看排程有沒有刪（通過 0、沒過 1、時間還沒到 2）
// 要用測試資料庫擁有者的連線。正式資料庫一律不能跑：沒有測試標記、或裡面有 example.com 以外的 Email，就什麼都不做。
import { readFile } from 'node:fs/promises';
import { connect } from './src/worker.js';

const [, , site, act] = process.argv;
const place = { openwhy: 'price', opensaid: 'cost' }[site], url = process.env.NOTIFY_TEST_URL;
const wrong = !place || !['now', 'plant', 'seen'].includes(act) ? '用法：node sweep-check.mjs <openwhy 或 opensaid> <now、plant 或 seen>' : !url ? '先設定 NOTIFY_TEST_URL（測試資料庫擁有者的連線網址）。' : '';
if (wrong) { console.error(wrong); process.exit(1); }

class Stop extends Error {}
const stop = (why) => { throw new Stop(why); };
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const same = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
const all = [], open = () => { const c = connect(url); all.push(c); return c; };
const NOW = 'sweep-now-', CRON = 'sweep-cron-'; // 兩種假資料分開，才不會互相影響

/** 動手之前先確認是測試資料庫。標記寫在資料庫上，要由人用 SQL 加，這支程式不會自己加。 */
async function guard(sql) {
  const mark = `測試資料庫：${site}`;
  const [{ said, db }] = await sql`select shobj_description(oid, 'pg_database') as said, datname as db from pg_database where datname = current_database()`;
  if (said !== mark) stop(`這個資料庫沒有標成 ${site} 的測試資料庫，什麼都沒做。\n確定是測試用的，才由擁有者執行一次：comment on database "${db}" is '${mark}';`);
  const [{ real, other }] = await sql`select count(*) filter (where email not like '%@example.com')::int as real, count(*) filter (where place <> ${place})::int as other from waitlist`;
  if (real) stop(`裡面有 ${real} 筆不是 example.com 的 Email，可能是真資料，什麼都沒做。`);
  if (other) stop(`裡面有 ${other} 筆不是 ${site} 的登記，可能連錯資料庫，什麼都沒做。`);
}

/** 一筆假資料。made、told 是距離現在多久，寫成 SQL 的時間長度。 */
const put = (sql, email, made, told = null) => sql`insert into waitlist (email, place, notice, created_at, notified_at) values (${email}, ${place}, '2026-12-27', now() - ${made}::text::interval, now() - ${told}::text::interval)`;
const names = async (sql, head) => (await sql`select email from waitlist where starts_with(email, ${head})`).map((r) => r.email);
const wipe = (sql, head) => sql`delete from waitlist where starts_with(email, ${head})`;

async function now(sql) {
  const due = ['year-1', 'year-2', 'told-1', 'told-2'].map((x) => `${NOW}${x}@example.com`), keep = ['year-almost', 'told-almost', 'new'].map((x) => `${NOW}${x}@example.com`);
  if ((await names(sql, CRON)).length) stop('有假資料正在等排程來刪，現在檢查會把它刪掉。先用 seen 看完結果。');
  await wipe(sql, NOW); // 上次中途被關掉時留下的
  // 原本就在、還沒到期的登記也不能少
  const others = async () => (await sql`select email from waitlist where not starts_with(email, ${NOW}) and created_at > now() - interval '12 months' + interval '1 hour' and (notified_at is null or notified_at > now() - interval '30 days' + interval '1 hour')`).map((r) => r.email);
  const before = await others();
  try {
    await put(sql, due[0], '12 months 1 minute');
    await put(sql, due[1], '2 years');
    await put(sql, due[2], '40 days', '30 days 1 minute');
    await put(sql, due[3], '40 days', '39 days');
    await put(sql, keep[0], '12 months -1 hour');
    await put(sql, keep[1], '40 days', '29 days 23 hours');
    await put(sql, keep[2], '0 days');
    await half(sql, due);
    if (!same(await names(sql, NOW), [...due, ...keep])) stop('沒過：刪到一半失敗之後，名單和失敗前不一樣。');
    console.log('通過：刪到一半失敗，名單完全沒變。');
    await sql`select notify_sweep()`;
    const left = await names(sql, NOW), stay = left.filter((x) => due.includes(x)), lost = keep.filter((x) => !left.includes(x));
    if (stay.length) stop(`沒過：到期了還在：${stay.join('、')}`);
    console.log(`通過：下一次接著刪，到期的 ${due.length} 筆都不見了。`);
    if (lost.length) stop(`沒過：沒到期卻被刪：${lost.join('、')}`);
    const after = await others(), gone = before.filter((x) => !after.includes(x)).length;
    if (gone) stop(`沒過：原本就有、沒到期的登記少了 ${gone} 筆。`);
    console.log(`通過：沒到期的 ${keep.length} 筆都還在，原本就有的 ${before.length} 筆也沒少。`);
  } finally { await wipe(sql, NOW); }
}

/** 真的讓刪除停在一半：先鎖住排在最後的一筆，等它刪掉前面幾筆、卡在這筆時，從外面中斷它。不改資料表，中途關掉也不會留下東西。 */
async function half(sql, due) {
  const locker = open(), sweeper = open();
  await locker.begin(async (tx) => {
    await tx`select 1 from waitlist where email = any(${due}) order by ctid desc limit 1 for update`;
    const [{ me }] = await tx`select pg_backend_pid() as me`;
    let ended;
    const run = sweeper`select notify_sweep()`.then(() => { ended = 'done'; }, (e) => { ended = String(e.code); });
    let caught = null;
    for (let n = 0; n < 100 && !caught && !ended; n++) {
      [caught = null] = await sql`select pid from pg_stat_activity where ${me}::int = any(pg_blocking_pids(pid)) and (select count(*) from waitlist where email = any(${due}) and xmax::text = backend_xid::text) > 0`;
      if (!caught) await sleep(100);
    }
    if (!caught) stop(ended === 'done' ? '沒過：有一筆到期的沒刪到，刪除卻說做完了。' : `沒過：沒辦法讓刪除停在一半（${ended ?? '等太久'}）。`);
    await sql`select pg_cancel_backend(${caught.pid})`;
    await run;
    if (ended !== '57014') stop(`沒過：中斷之後，刪除沒有回報失敗（${ended}）。`);
  });
}

const DUE = ['year', 'told'].map((x) => `${CRON}${x}@example.com`), KEEP = `${CRON}keep@example.com`;

async function plant(sql) {
  if ((await names(sql, CRON)).length) stop('已經放過了，先用 seen 看結果。');
  await sql.begin(async (tx) => {
    await put(tx, DUE[0], '12 months 1 minute');
    await put(tx, DUE[1], '40 days', '30 days 1 minute');
    await put(tx, KEEP, '40 days', '10 days'); // 通知時間加 10 天就是放的時間，seen 會用到
  });
  console.log(`放好了：${DUE.length} 筆到期、1 筆沒到期。等 ${tell(await next(new Date()))} 的排程跑完，再用 seen 看。`);
}

const tell = (d) => `${d.toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', dateStyle: 'short', timeStyle: 'short' })}（台灣時間）`;
/** 這個時間之後的第一次排程。時間讀正式設定檔，改了不用改這裡。 */
async function next(from) {
  const [, m, h] = (await readFile(new URL(`./wrangler.${site}.jsonc`, import.meta.url), 'utf8')).match(/"crons": \["(\d+) (\d+) \* \* \*"\]/) ?? stop('看不懂設定檔裡的排程時間。');
  const d = new Date(from);
  d.setUTCHours(+h, +m, 0, 0);
  if (d <= from) d.setUTCDate(d.getUTCDate() + 1);
  return d;
}

async function seen(sql) {
  const [row] = await sql`select notified_at + interval '10 days' as at, now() as now from waitlist where email = ${KEEP}`;
  const left = (await names(sql, CRON)).filter((x) => x !== KEEP);
  if (!row) { await wipe(sql, CRON); stop(left.length ? '沒過：沒到期的那筆不見了。' : '沒有看到放進去的假資料：還沒用 plant 放，或沒到期的那筆也被刪了。'); }
  const due = await next(new Date(row.at)), now = new Date(row.now);
  const early = now < due && left.length < DUE.length;
  if (!early && left.length && now < +due + 3600000) { console.log(`時間還沒到：排程是 ${tell(due)}，最晚等一小時。`); process.exitCode = 2; return; }
  await wipe(sql, CRON); // 有結果了就收掉，才能再放一次
  if (early) stop('沒過：排程時間還沒到，到期的就不見了，不是排程刪的。');
  if (left.length) stop(`沒過：排程時間過了，到期的還在：${left.join('、')}`);
  console.log(`通過：排程把到期的 ${DUE.length} 筆刪了，沒到期的還在。`);
}

try {
  const sql = open();
  await guard(sql);
  await { now, plant, seen }[act](sql);
} catch (e) {
  // 資料庫的錯誤訊息可能帶著連線資訊，只寫代碼
  console.error(e instanceof Stop ? e.message : `沒有做完：${String(e?.code ?? e?.name ?? '不明')}`);
  process.exitCode = 1;
} finally { await Promise.all(all.map((c) => c.end({ timeout: 1 }).catch(() => {}))); }
