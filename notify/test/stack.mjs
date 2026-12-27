// 測試共用：整套本機環境，加上一個照 Turnstile 規則回答的假服務（每個驗證碼只能用一次）。
import http from 'node:http';
import postgres from 'postgres';
import { start, SITES } from '../dev.mjs';

export async function stack(ports, opts) {
  const used = new Set();
  let mode = 'ok';
  const fake = http.createServer((q, r) => {
    let b = '';
    q.on('data', (d) => { b += d; }).on('end', () => {
      const t = JSON.parse(b).response, ok = t.startsWith('real-') && !used.has(t);
      used.add(t);
      r.statusCode = mode === 'down' ? 500 : 200;
      r.setHeader('content-type', 'application/json');
      r.end(JSON.stringify(mode === 'secret' ? { success: false, 'error-codes': ['invalid-input-secret'] } : { success: ok, 'error-codes': ok ? [] : [used.has(t) ? 'timeout-or-duplicate' : 'invalid-input-response'] }));
    });
  });
  await new Promise((ok) => fake.listen(0, '127.0.0.1', ok));
  const all = await start({ ports, verify: `http://127.0.0.1:${fake.address().port}/`, ...opts });
  const own = Object.fromEntries(SITES.map((s) => [s, postgres(all.sites[s].admin, { max: 1 })]));
  let n = 0;
  /** 每次換一個來源位址，才不會互相吃到限流；要測限流就自己給 ip。 */
  const send = (site, path, body, { headers = {}, ip = `10.0.${n >> 8}.${n++ & 255}`, raw } = {}) => fetch(`${all.sites[site].url}/api/${path}`, {
    method: 'POST', headers: { origin: all.sites[site].url, 'content-type': 'application/json', 'cf-connecting-ip': ip, ...headers },
    body: raw ?? JSON.stringify({ place: site === 'openwhy' ? 'practice' : 'score', notice: '2026-12-27', token: `real-${n}-${Math.random()}`, ...body }),
  }).then(async (r) => ({ status: r.status, ...(await r.json()) }));
  return { ...all, own, send, turnstile: (m) => { mode = m; }, stop: async () => { await Promise.all(Object.values(own).map((s) => s.end())); await all.stop(); fake.close(); } };
}
