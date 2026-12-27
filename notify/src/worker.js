// 兩個官網共用的後端：登記、取消、每天清除過期資料。各站用自己的設定檔、密鑰與資料庫。
// 紀錄只寫錯誤代碼。資料庫的錯誤訊息可能帶著 Email，所以不寫訊息內容。
import postgres from 'postgres';
import { clean, valid } from './email.js';

const PLACES = ['practice', 'price', 'score', 'cost'];
const MAX = 4096;
const reply = (status, error) => Response.json(error ? { error } : { ok: true }, { status, headers: { 'cache-control': 'no-store' } });
const note = (what, e) => console.error(`notify ${what}`, String(e?.code ?? e?.name ?? 'unknown').slice(0, 40));

/**
 * Neon 給的網址帶 channel_binding=require，Workers 拿不到憑證內容、做不到，會連不上，所以拿掉。
 * 除了本機測試，一律加密並驗證憑證，不靠網址裡有沒有寫 sslmode。
 */
export function connect(href) {
  const url = new URL(href);
  url.searchParams.delete('channel_binding');
  url.searchParams.delete('sslmode');
  return postgres(url.href, { ssl: ['127.0.0.1', 'localhost'].includes(url.hostname) ? false : 'verify-full', max: 1, prepare: false, fetch_types: false, connect_timeout: 8, onnotice: () => {} });
}

async function db(env, run) {
  const sql = connect(env.DATABASE_URL);
  try { return await run(sql); } finally { await sql.end({ timeout: 1 }).catch(() => {}); }
}

/** 同一個來源：IPv6 一條線路就有一整段位址，所以只看前四組。 */
function source(ip) {
  if (!ip.includes(':')) return ip;
  const [head, tail] = ip.split('::');
  const a = head ? head.split(':') : [], b = tail ? tail.split(':') : [];
  return (tail === undefined ? a : [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill('0'), ...b]).slice(0, 4).join(':');
}

/** 每個來源一個計數器，全球只有一份。只放記憶體不行：閒置 10 秒就會被回收歸零，所以要存下時間，一分鐘後整個清掉。 */
export class Limiter {
  constructor(ctx) { this.store = ctx.storage; }

  async fetch(req) {
    const now = Date.now(), max = +new URL(req.url).searchParams.get('max');
    const hits = ((await this.store.get('hits')) ?? []).filter((t) => t > now - 60000);
    if (hits.length >= max) return new Response(null, { status: 429 });
    await Promise.all([this.store.put('hits', [...hits, now]), this.store.setAlarm(now + 61000)]);
    return new Response(null, { status: 204 });
  }

  alarm() { return this.store.deleteAll(); }
}

/** 計數器的名字是加了密鑰的雜湊，看不出原本的 IP。 */
async function allowed(env, ip) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${env.TURNSTILE_SECRET}|${source(ip)}`));
  const name = [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return (await env.LIMITER.get(env.LIMITER.idFromName(name)).fetch(`https://limiter/?max=${env.PER_MINUTE ?? 5}`)).ok;
}

/** 邊讀邊數，太大就停，不等整包進來。 */
async function body(req) {
  if (+(req.headers.get('content-length') ?? 0) > MAX) return null;
  const parts = [];
  let n = 0;
  for await (const c of req.body ?? []) {
    if ((n += c.byteLength) > MAX) return null;
    parts.push(c);
  }
  const all = new Uint8Array(n);
  parts.reduce((at, c) => (all.set(c, at), at + c.byteLength), 0);
  try { return Object(JSON.parse(new TextDecoder().decode(all))); } catch { return {}; }
}

/** 回傳 true／false；Cloudflare 連不上或密鑰設錯就丟出錯誤，由外層回「暫時不能用」。 */
async function human(env, token) {
  if (typeof token !== 'string' || !token || token.length > 2048) return false;
  const r = await fetch(env.TURNSTILE_URL ?? 'https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ secret: env.TURNSTILE_SECRET, response: token }), // 不附訪客的 IP
    signal: AbortSignal.timeout(6000),
  });
  if (!r.ok) throw Object.assign(new Error(), { code: `turnstile-${r.status}` });
  const said = await r.json();
  if (said['error-codes']?.some((c) => /secret|internal/.test(c))) throw Object.assign(new Error(), { code: 'turnstile-setup' });
  return said.success === true;
}

async function api(req, env) {
  const url = new URL(req.url), what = { '/api/notify': 'add', '/api/forget': 'forget' }[url.pathname];
  if (!what) return reply(404, 'none');
  if (req.method !== 'POST') return reply(405, 'method');
  if (req.headers.get('origin') !== url.origin) return reply(403, 'origin');
  if (!/^application\/json\b/i.test(req.headers.get('content-type') ?? '')) return reply(415, 'type');
  if (!(await allowed(env, req.headers.get('cf-connecting-ip') ?? 'none'))) return reply(429, 'busy');
  const b = await body(req);
  if (!b) return reply(413, 'size');
  const email = clean(b.email);
  if (!valid(email)) return reply(400, 'email');
  if (env.TEST && !email.endsWith('@example.com')) return reply(400, 'test'); // 測試網站不收真的 Email
  if (what === 'add' && !(PLACES.includes(b.place) && /^\d{4}-\d{2}-\d{2}$/.test(b.notice))) return reply(400, 'form');
  if (!(await human(env, b.token))) return reply(403, 'human');
  // 不論這個 Email 有沒有登記過，回應都一樣。
  await db(env, (sql) => (what === 'add' ? sql`select notify_add(${email}, ${b.place}, ${b.notice})` : sql`select notify_forget(${email})`));
  return reply(200);
}

export default {
  async fetch(req, env) {
    try { return await api(req, env); } catch (e) { note('failed', e); return reply(503, 'down'); }
  },
  async scheduled(_, env) {
    try {
      const [r] = await db(env, (sql) => sql`select notify_sweep() as n`);
      console.log('notify swept', r.n);
    } catch (e) { note('sweep-failed', e); throw new Error('sweep'); }
  },
};
