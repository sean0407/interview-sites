// 本機整套：一個真的 Postgres（兩個資料庫、兩組帳號）加上兩站的 Workers 執行環境。只放假資料。
// 用法：npm run dev，開在 4401 與 4402。資料放在規則 repo 的 scratch.py 建的暫存資料夾，結束時由它清掉。
import { spawn, execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { mkdtempSync, readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { homedir, tmpdir } from 'node:os';
import { createServer } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import EmbeddedPostgres from 'embedded-postgres';
import postgres from 'postgres';

const here = path.dirname(fileURLToPath(import.meta.url));
export const SITES = ['openwhy', 'opensaid'];
const free = () => new Promise((ok) => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });
// GitHub 的測試主機用完就丟，沒有也不需要 scratch.py
const scratch = (...a) => process.env.GITHUB_ACTIONS ? (a[0] === 'new' ? mkdtempSync(path.join(tmpdir(), 'interview-sites-')) : '') : execFileSync('python3', [path.join(JSON.parse(readFileSync(path.join(homedir(), '.config/sean-agents/config.json'), 'utf8')).repo, 'scripts/scratch.py'), ...a], { encoding: 'utf8' }).trim();

/** ports：兩站的埠。verify：測試用的假 Turnstile 網址；不給就用 Cloudflare 官方的測試密鑰。limit：每分鐘幾次。 */
export async function start({ ports = [4401, 4402], verify, limit = 5 } = {}) {
  const tmp = scratch('new', 'interview-sites').split('\n').at(-1), port = await free(), root = randomBytes(12).toString('hex');
  const pg = new EmbeddedPostgres({ databaseDir: path.join(tmp, 'db'), port, user: 'postgres', password: root, authMethod: 'scram-sha-256', persistent: true, initdbFlags: ['--encoding=UTF8', '--locale=C'], onLog: () => {}, onError: () => {} });
  const kids = [], logs = { openwhy: '', opensaid: '' }, sites = {};
  const stop = async () => {
    await Promise.all(kids.map((k) => new Promise((ok) => { if (k.exitCode !== null) return ok(); k.once('exit', ok); k.kill('SIGTERM'); setTimeout(() => k.kill('SIGKILL'), 4000).unref(); })));
    await pg.stop().catch(() => {});
    try { scratch('done', tmp); } catch (e) { console.error(`暫存沒清掉：${tmp}`, String(e.stdout ?? '')); }
  };
  try {
    await pg.initialise();
    await pg.start();
    const schema = await readFile(path.join(here, 'schema.sql'), 'utf8');
    for (const s of SITES) {
      const pass = randomBytes(12).toString('hex'), user = `${s}_web`, admin = `postgres://postgres:${root}@127.0.0.1:${port}/${s}`;
      const top = postgres(`postgres://postgres:${root}@127.0.0.1:${port}/postgres`, { max: 1 });
      await top.unsafe(`create role ${user} login password '${pass}'`);
      await top.unsafe(`create database ${s}`);
      await top.unsafe(`revoke all on database ${s} from public`);
      await top.unsafe(`grant connect on database ${s} to ${user}`);
      await top.end();
      const own = postgres(admin, { max: 1 });
      await own.unsafe(schema.replaceAll('notify_web', user)); // 正式環境是兩個 Neon 專案，帳號都叫 notify_web
      await own.end();
      sites[s] = { url: `http://127.0.0.1:${ports[SITES.indexOf(s)]}`, admin, web: `postgres://${user}:${pass}@127.0.0.1:${port}/${s}` };
    }
    await Promise.all(SITES.map(async (s, i) => {
      const vars = path.join(tmp, `${s}.vars`), conf = path.join(tmp, `${s}.jsonc`);
      await writeFile(vars, `DATABASE_URL=${sites[s].web}?channel_binding=require\nTURNSTILE_SECRET=1x0000000000000000000000000000000AA\nPER_MINUTE=${limit}\n${verify ? `TURNSTILE_URL=${verify}\n` : ''}`, { mode: 0o600 });
      // Neon 給的網址都帶 channel_binding=require，本機也帶上，才測得到 Workers 連不連得上
      // 用同一份正式設定，只把路徑改成絕對路徑
      await writeFile(conf, (await readFile(path.join(here, `wrangler.${s}.jsonc`), 'utf8')).replace('"src/', `"${here}/src/`).replace(/"build": .*\n/, '').replace('"../', `"${path.dirname(here)}/`));
      const kid = spawn(path.join(here, 'node_modules/.bin/wrangler'), ['dev', '-c', conf, '--ip', '127.0.0.1', '--port', String(ports[i]), '--inspector-port', String(await free()), '--env-file', vars, '--persist-to', path.join(tmp, s), '--test-scheduled', '--show-interactive-dev-session=false'], { cwd: here, env: { ...process.env, WRANGLER_SEND_METRICS: 'false', WRANGLER_LOG_PATH: path.join(tmp, 'log'), CI: '1' } });
      kids.push(kid);
      kid.stdout.on('data', (d) => { logs[s] += d; });
      kid.stderr.on('data', (d) => { logs[s] += d; });
      for (let n = 0; ; n++) {
        if (kid.exitCode !== null || n > 200) throw new Error(`${s} 沒開起來：${logs[s].slice(-1500)}`);
        if (await fetch(`${sites[s].url}/api/x`).then((r) => r.status === 404 && r.headers.get('content-type')?.includes('json'), () => false)) break;
        await new Promise((r) => setTimeout(r, 150));
      }
    }));
  } catch (e) { await stop(); throw e; }
  return { sites, logs, tmp, stop };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const all = await start();
  for (const s of SITES) console.log(`${s}：${all.sites[s].url}\n  看名單：NOTIFY_ADMIN_URL='${all.sites[s].admin}' node admin.mjs ${s} count`);
  const bye = async () => { await all.stop(); process.exit(0); };
  process.once('SIGINT', bye);
  process.once('SIGTERM', bye);
}
