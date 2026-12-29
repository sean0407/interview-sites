// 檢查「每天自動刪除」：到期的真的刪掉、沒到期的留著、刪到一半失敗下次會接著刪。可以重複跑，只放 example.com 假資料，跑完自己收乾淨。
//   NOTIFY_TEST_URL='postgres://…' node sweep-check.mjs openwhy now     現在就檢查資料庫的刪除程式（避開凌晨三點的排程）
//   NOTIFY_TEST_URL='postgres://…' node sweep-check.mjs openwhy plant   放假資料，等凌晨的排程來刪
//   NOTIFY_TEST_URL='postgres://…' node sweep-check.mjs openwhy seen    隔天看排程有沒有刪（通過 0、沒過 1、太早或太晚看所以不能判定 2）
// 要用測試資料庫擁有者的連線。正式資料庫一律不能跑，也不要從測試資料庫複製或分支出來（標記會跟著走）：沒有測試標記、或裡面有 example.com 以外的 Email，就什麼都不做。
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
  if (said !== mark) stop(`這個資料庫沒有標成 ${site} 的測試資料庫，什麼都沒做。\n連到的是 ${new URL(url).hostname} 的 ${db}。先核對這真的是測試網站的資料庫，才由擁有者執行一次：comment on database "${db}" is '${mark}';`);
  const [{ real, other }] = await sql`select count(*) filter (where email not like '%@example.com')::int as real, count(*) filter (where place <> ${place})::int as other from waitlist`;
  if (real) stop(`裡面有 ${real} 筆不是 example.com 的 Email，可能是真資料，什麼都沒做。`);
  if (other) stop(`裡面有 ${other} 筆不是 ${site} 的登記，可能連錯資料庫，什麼都沒做。`);
}

/** 一筆假資料。made、told 是距離現在多久，寫成 SQL 的時間長度。 */
const put = (sql, email, made, told = null) => sql`insert into waitlist (email, place, notice, created_at, notified_at) values (${email}, ${place}, '2026-12-27', now() - ${made}::text::interval, now() - ${told}::text::interval)`;
const names = async (sql, head) => (await sql`select email from waitlist where starts_with(email, ${head})`).map((r) => r.email);
/** 每一步最多等 20 秒，不會因為別人鎖著就一直卡住。 */
const brief = (sql, go) => sql.begin(async (tx) => { await tx`set local statement_timeout = '20s'`; return go(tx); });
const wipe = (sql, head) => brief(sql, (tx) => tx`delete from waitlist where starts_with(email, ${head})`);

async function now(sql) {
  const due = ['year-1', 'year-2', 'told-1', 'told-2'].map((x) => `${NOW}${x}@example.com`), keep = ['year-almost', 'told-almost', 'new'].map((x) => `${NOW}${x}@example.com`);
  if ((await names(sql, CRON)).length) stop('有假資料正在等排程來刪，現在檢查會把它刪掉。先用 seen 看完結果。');
  // Neon 上叫 notify_web；本機兩站共用一個 Postgres，所以各叫 <站名>_web
  const [{ web }] = await sql`select coalesce((select has_function_privilege(rolname, 'notify_sweep()', 'execute') from pg_roles where rolname in ('notify_web', ${`${site}_web`}) order by rolname = 'notify_web' desc limit 1), false) as web`;
  if (!web) stop('沒過：網站的帳號不能呼叫刪除程式，排程會失敗。');
  await wipe(sql, NOW); // 上次中途被關掉時留下的
  // 原本就在、還沒到期的登記也不能少
  const others = async () => (await sql`select email from waitlist where not starts_with(email, ${NOW}) and created_at > now() - interval '12 months' + interval '1 hour' and (notified_at is null or notified_at > now() - interval '30 days' + interval '1 hour')`).map((r) => r.email);
  const before = await others();
  try {
    // 一次全部放進去，排程才不會插在中間只刪到一部分
    await sql.begin(async (tx) => {
      await put(tx, due[0], '12 months 1 minute');
      await put(tx, due[1], '2 years');
      await put(tx, due[2], '40 days', '30 days 1 minute');
      await put(tx, due[3], '40 days', '39 days');
      await put(tx, keep[0], '12 months -1 hour');
      await put(tx, keep[1], '40 days', '29 days 23 hours');
      await put(tx, keep[2], '0 days');
    });
    await half(sql, due);
    if (!same(await names(sql, NOW), [...due, ...keep])) stop('沒過：刪到一半失敗之後，名單和失敗前不一樣。');
    console.log('通過：刪到一半失敗，名單完全沒變。');
    await brief(sql, (tx) => tx`select notify_sweep()`);
    const left = await names(sql, NOW), stay = left.filter((x) => due.includes(x)), lost = keep.filter((x) => !left.includes(x));
    if (stay.length) stop(`沒過：到期了還在：${stay.join('、')}`);
    console.log(`通過：下一次接著刪，到期的 ${due.length} 筆都不見了。`);
    if (lost.length) stop(`沒過：沒到期卻被刪：${lost.join('、')}`);
    const after = await others(), gone = before.filter((x) => !after.includes(x)).length;
    if (gone) stop(`沒過：原本就有、沒到期的登記少了 ${gone} 筆。`);
    console.log(`通過：沒到期的 ${keep.length} 筆都還在，原本就有的 ${before.length} 筆也沒少。`);
  } finally { await wipe(sql, NOW).catch(() => { console.error('假資料沒收乾淨，再跑一次 now 就會收掉。'); process.exitCode = 1; }); }
}

/** 真的讓刪除停在一半：先鎖住排在最後的一筆，等它刪掉前面幾筆、卡在這筆時，從外面中斷它。不改資料表，中途關掉也不會留下東西。 */
async function half(sql, due) {
  const locker = open(), sweeper = open();
  await locker.begin(async (tx) => {
    if (!(await tx`select 1 from waitlist where email = any(${due}) order by ctid desc limit 1 for update`).length) stop('沒有做完：假資料先被別的刪除刪掉了，再跑一次。');
    const [{ me }] = await tx`select pg_backend_pid() as me`;
    let ended, pid = 0;
    const run = brief(sweeper, async (it) => { [{ pid }] = await it`select pg_backend_pid() as pid`; await it`select notify_sweep()`; }).then(() => { ended = 'done'; }, (e) => { ended = String(e.code); });
    let caught;
    for (let n = 0; n < 100 && !caught && !ended; n++) {
      // 只認自己開的那次刪除：剛好撞上真的排程時，不能去中斷別人的
      [caught] = await sql`select pid from pg_stat_activity where pid = ${pid}::int and ${me}::int = any(pg_blocking_pids(pid)) and (select count(*) from waitlist where email = any(${due}) and xmax::text = backend_xid::text) > 0`;
      if (!caught) await sleep(100);
    }
    if (!caught) stop(ended === 'done' ? '沒過：有一筆到期的沒刪到，刪除卻說做完了。' : `沒有做完：沒辦法讓刪除停在一半（${ended ?? '等太久'}），可能剛好有別的刪除在跑。再跑一次。`);
    await sql`select pg_cancel_backend(${pid}::int)`;
    await run;
    if (ended !== '57014') stop(`沒過：中斷之後，刪除沒有回報失敗（${ended}）。`);
  });
}

const DUE = ['year', 'told'].map((x) => `${CRON}${x}@example.com`), KEEP = `${CRON}keep@example.com`;

/** 假資料在排程前 5 分鐘才到期，所以在那之前誰來刪都刪不到。 */
async function plant(sql) {
  if ((await names(sql, CRON)).length) stop('已經放過了，先用 seen 看結果。');
  const at = await next(new Date(Date.now() + 600000));
  const row = (tx, email, made, told) => tx`insert into waitlist (email, place, notice, created_at, notified_at) values (${email}, ${place}, '2026-12-27', ${at.toISOString()}::text::timestamptz - ${made}::text::interval, ${at.toISOString()}::text::timestamptz - ${told}::text::interval)`;
  await sql.begin(async (tx) => {
    await row(tx, DUE[0], '12 months 5 minutes', null);
    await row(tx, DUE[1], '40 days', '30 days 5 minutes');
    await row(tx, KEEP, '40 days', '20 days'); // 通知時間加 20 天就是那次排程的時間，seen 會用到
  });
  console.log(`放好了：${DUE.length} 筆會到期、1 筆不會。等 ${tell(at)} 的排程跑完，一天內用 seen 看。`);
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
  const [row] = await sql`select notified_at + interval '20 days' as at, extract(epoch from now() - notified_at - interval '20 days')::float8 / 3600 as hours from waitlist where email = ${KEEP}`;
  const left = (await names(sql, CRON)).filter((x) => x !== KEEP);
  if (!row && !left.length) stop('沒有看到放進去的假資料：還沒用 plant 放、放太久了，或沒到期的那筆也被刪了。');
  const early = row?.hours < 0 && left.length < DUE.length;
  if (row && !early && left.length && row.hours < 1) { console.log(`時間還沒到：排程是 ${tell(new Date(row.at))}，最晚等一小時。`); process.exitCode = 2; return; }
  await wipe(sql, CRON); // 有結果了就收掉，才能再放一次
  if (!row) stop('沒過：沒到期的那筆不見了。');
  if (early) stop('沒過：排程時間還沒到，到期的就不見了。');
  if (left.length) stop(`沒過：排程時間過了，到期的還在：${left.join('、')}`);
  if (row.hours >= 24) { console.log('太晚看了：已經過了下一次排程，分不出是哪一次刪的。重新 plant，一天內看。'); process.exitCode = 2; return; }
  console.log(`通過：排程時間一過，到期的 ${DUE.length} 筆就不見了，沒到期的還在。（這段時間若有人手動刪過，看不出差別。）`);
}

try {
  const sql = open();
  await guard(sql);
  // 同時只能跑一個，不然會互相刪掉對方的假資料
  await open().begin(async (tx) => {
    const [{ mine }] = await tx`select pg_try_advisory_xact_lock(hashtext('sweep-check')) as mine`;
    if (!mine) stop('另一個檢查正在跑，等它跑完再試。');
    await { now, plant, seen }[act](sql);
  });
} catch (e) {
  // 資料庫的錯誤訊息可能帶著連線資訊，只寫代碼
  console.error(e instanceof Stop ? e.message : `沒有做完：${String(e?.code ?? e?.name ?? '不明')}`);
  process.exitCode = 1;
} finally { await Promise.all(all.map((c) => c.end({ timeout: 1 }).catch(() => {}))); }
