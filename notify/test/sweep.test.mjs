// 檢查「每天自動刪除的檢查」自己：好的資料庫會過，刪錯、沒刪、不是測試用的資料庫都會被抓到。
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import postgres from 'postgres';
import { stack } from './stack.mjs';

let s, q;
const file = fileURLToPath(new URL('../sweep-check.mjs', import.meta.url));
const run = (act, site = 'openwhy', url = s.sites[site].admin) => new Promise((ok) => execFile('node', [file, site, act], { timeout: 45000, env: { ...process.env, NOTIFY_TEST_URL: url } }, (e, out, err) => ok({ code: e?.killed ? '卡住了' : e?.code ?? 0, said: out + err })));
const list = async (site = 'openwhy') => (await s.own[site]`select email from waitlist order by email`).map((r) => r.email);
const add = (email, made = '0 days', site = 'openwhy') => s.own[site]`insert into waitlist (email, place, notice, created_at) values (${email}, ${site === 'openwhy' ? 'price' : 'cost'}, '2026-12-27', now() - ${made}::text::interval)`;
const mark = (site, text = `測試資料庫：${site}`) => s.own[site].unsafe(`comment on database ${site} is ${text === null ? 'null' : `'${text}'`}`);
const cron = async (site = 'openwhy') => assert.equal((await fetch(`${s.sites[site].url}/cdn-cgi/handler/scheduled`)).status, 200);
let real;
/** 換成壞掉的刪除程式，跑完換回來。 */
async function broken(body, go) {
  await q.unsafe(`create or replace function notify_sweep() returns integer language sql security definer set search_path = pg_catalog, pg_temp as $$ ${body} $$`);
  try { await go(); } finally { await q.unsafe(real); }
}
const sweep = (where) => `with gone as (delete from public.waitlist where ${where} returning 1) select count(*)::int from gone`;

before(async () => {
  s = await stack([4431, 4432]);
  q = s.own.openwhy;
  [{ real }] = await q`select pg_get_functiondef('notify_sweep'::regproc) as real`;
});
after(() => s?.stop());
beforeEach(async () => { for (const x of ['openwhy', 'opensaid']) { await s.own[x]`delete from waitlist`; await mark(x); } });

test('兩站都過，可以重複跑，原本的登記留著，假資料收乾淨', async () => {
  for (const site of ['openwhy', 'opensaid']) {
    await add('me@example.com', '3 days', site);
    for (let n = 0; n < 2; n++) {
      const r = await run('now', site);
      assert.equal(r.code, 0, r.said);
      assert.equal(r.said.match(/^通過：/gm)?.length, 3, r.said);
      assert.deepEqual(await list(site), ['me@example.com']);
    }
  }
});

test('不是測試用的資料庫：什麼都不做', async () => {
  const no = async (why, site) => {
    const was = await list();
    for (const act of ['now', 'plant', 'seen']) {
      const r = await run(act, site, s.sites.openwhy.admin);
      assert.equal(r.code, 1);
      assert.match(r.said, why);
      assert.match(r.said, /什麼都沒做/);
    }
    assert.deepEqual(await list(), was);
  };
  await add('old@example.com', '2 years'); // 跑了就會不見
  await mark('openwhy', null);
  await no(/沒有標成 openwhy 的測試資料庫/);
  await mark('openwhy', '正式');
  await no(/沒有標成 openwhy 的測試資料庫/);
  await mark('openwhy');
  await no(/沒有標成 opensaid 的測試資料庫/, 'opensaid');
  await add('someone@example.org');
  await no(/1 筆不是 example\.com/);
  await q`delete from waitlist where email = 'someone@example.org'`;
  await q`update waitlist set place = 'cost'`;
  await no(/1 筆不是 openwhy 的登記/);
});

test('刪除程式壞掉，檢查會說沒過，假資料照樣收乾淨', async () => {
  const cases = [
    ['select 0', /到期的沒刪到，刪除卻說做完了/], // 什麼都沒刪
    [sweep("created_at <= now() - interval '12 months'"), /到期的沒刪到，刪除卻說做完了/], // 忘了通知後 30 天
    [sweep("notified_at <= now() - interval '30 days'"), /到期了還在/], // 忘了登記後 12 個月
    [sweep("notified_at <= now() - interval '31 days' or created_at <= now() - interval '12 months'"), /到期了還在/],
    [sweep("notified_at <= now() - interval '30 days' or created_at <= now() - interval '11 months'"), /沒到期卻被刪/],
    [sweep("notified_at <= now() - interval '30 days' or created_at <= now() - interval '12 months' or email = 'me@example.com'"), /原本就有、沒到期的登記少了 1 筆/],
    // 遇到鎖住的就跳過，還說做完了
    [sweep("email in (select email from public.waitlist where notified_at <= now() - interval '30 days' or created_at <= now() - interval '12 months' for update skip locked)"), /到期的沒刪到，刪除卻說做完了/],
  ];
  for (const [body, why] of cases) {
    await q`delete from waitlist`;
    await add('me@example.com');
    await broken(body, async () => {
      const r = await run('now');
      assert.equal(r.code, 1, r.said);
      assert.match(r.said, why);
      assert.deepEqual((await list()).filter((x) => x.startsWith('sweep-')), []);
    });
  }
});

test('等排程：時間沒到不算數，真的排程刪了才過', async () => {
  // 把假資料的時間往前推，等於過了那次排程幾小時
  const wait = (hours) => q`update waitlist w set created_at = w.created_at - k.gap, notified_at = w.notified_at - k.gap from (select notified_at + interval '20 days' - now() + ${`${hours} hours`}::text::interval as gap from waitlist where email = 'sweep-cron-keep@example.com') k where starts_with(w.email, 'sweep-cron-')`;
  const result = async (code, why, left = 0) => {
    const r = await run('seen');
    assert.equal(r.code, code, r.said);
    assert.match(r.said, why);
    assert.equal((await list()).length, left);
  };
  await result(1, /還沒用 plant 放/);
  assert.equal((await run('plant')).code, 0);
  assert.equal((await run('plant')).code, 1);
  assert.match((await run('now')).said, /正在等排程/);
  await cron(); // 時間沒到，誰來刪都刪不到
  await result(2, /時間還沒到/, 3);
  await wait(0.5);
  await result(2, /時間還沒到/, 3);
  await cron();
  await result(0, /^通過：/);

  await run('plant'); // 排程沒來
  await wait(2);
  await result(1, /到期的還在/);

  await run('plant'); // 隔了一次排程才看
  await wait(25);
  await cron();
  await result(2, /太晚看了/);

  await run('plant'); // 時間沒到就不見
  await q`delete from waitlist where email = 'sweep-cron-year@example.com'`;
  await result(1, /排程時間還沒到/);

  await run('plant'); // 連沒到期的也刪
  await q`delete from waitlist where email = 'sweep-cron-keep@example.com'`;
  await result(1, /沒到期的那筆不見了/);
});

test('同時跑兩個：後來的不動手，先來的照樣過', async () => {
  const both = await Promise.all([run('now'), run('now')]);
  for (const r of both) assert.ok(r.code === 0 || /另一個檢查正在跑/.test(r.said), r.said);
  assert.ok(both.some((r) => r.code === 0));
  assert.deepEqual(await list(), []);
});

test('跑的時候剛好撞上真的排程：不會卡死，也不會中斷別人的刪除', async () => {
  const due = "notified_at <= now() - interval '30 days' or created_at <= now() - interval '12 months'";
  const other = postgres(s.sites.openwhy.admin, { max: 1 });
  try {
    // 讓檢查自己的刪除慢一秒開始，別人的刪除就一定排在它前面
    await broken(`select pg_sleep(1); ${sweep(due)}`, async () => {
      const mine = run('now');
      for (let n = 0, held; !held; n++) {
        assert.ok(n < 500, '沒等到檢查鎖住假資料');
        [held] = await q`select 1 from pg_locks l join pg_stat_activity a using (pid) where l.relation = 'waitlist'::regclass and l.mode = 'RowShareLock' and a.state = 'idle in transaction'`;
      }
      const [{ count }] = await other.unsafe(sweep(due)); // 被中斷就會丟出錯誤
      assert.equal(count, 4);
      const r = await mine;
      assert.equal(r.code, 1, r.said);
      assert.match(r.said, /^沒有做完：/);
    });
  } finally { await other.end(); }
  assert.deepEqual(await list(), []);
});

test('網站的帳號不能呼叫刪除程式：沒過', async () => {
  await q.unsafe('revoke execute on function notify_sweep() from openwhy_web; grant execute on function notify_sweep() to opensaid_web'); // 別的帳號能呼叫不算
  try { assert.match((await run('now')).said, /沒過：網站的帳號不能呼叫/); } finally { await q.unsafe('revoke execute on function notify_sweep() from opensaid_web; grant execute on function notify_sweep() to openwhy_web'); }
  assert.equal((await run('now')).code, 0);
});

test('連不上時不洩漏連線網址', async () => {
  const r = await run('now', 'openwhy', 'postgres://boss:topsecret@127.0.0.1:1/openwhy');
  assert.equal(r.code, 1);
  assert.doesNotMatch(r.said, /topsecret|boss/);
});

test('排程時間讀得到，兩站都有設', async () => {
  for (const x of ['openwhy', 'opensaid']) assert.match(await readFile(new URL(`../wrangler.${x}.jsonc`, import.meta.url), 'utf8'), /"crons": \["\d+ \d+ \* \* \*"\]/);
});
