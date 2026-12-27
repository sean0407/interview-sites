// 「開放時通知我」與「取消登記」的表單。碰到欄位才載入 Turnstile，不影響開頁速度。
import { clean, valid } from '../src/email.js';
import { NOTICE } from './notice.js';

const KEY = import.meta.env.PUBLIC_TURNSTILE_KEY || '1x00000000000000000000AA'; // 沒設定時用 Cloudflare 的測試金鑰
const TEST = !!import.meta.env.PUBLIC_TEST; // 測試網站：真的 Email 不離開瀏覽器
const SAY = {
  test: '這是測試版，不收真的 Email。請用 example.com 結尾的，例如 me@example.com。',
  add: '登記好了。產品開放時，寄一封通知給你。',
  forget: '處理好了。這個 Email 如果登記過，現在已經刪掉了。',
  empty: '先填 Email。',
  email: '這個 Email 好像不完整，看看有沒有漏字，例如 you@example.com。',
  busy: '送得太頻繁了，等一分鐘再按一次。Email 還留在欄位裡。',
  human: '沒通過真人檢查，再按一次試試。',
  blocked: '真人檢查載入不了，可能被瀏覽器外掛或公司網路擋住。先關掉阻擋，或換個網路再按一次。',
  unsure: '真人檢查一直沒過。重新整理再按一次，還是不行就換個瀏覽器或網路。',
  look: '請先完成上面的真人檢查。',
  wait: '正在確認你是真人…',
  sending: '送出中…',
  net: '連不上，網路可能斷了。Email 還留在欄位裡，連上後再按一次。',
  down: '我們這邊暫時收不到，不是你的問題。Email 還留在欄位裡，過幾分鐘再按一次。',
};

// 這些代碼是設定或時鐘的問題，重試也不會過；其他的多半再試一次就好。
const FINAL = /^(1101\d\d|110200|200100|4000\d\d)$/;

let script;
const turnstile = () => (script ??= new Promise((ok, no) => {
  const s = document.createElement('script');
  const fail = () => { clearTimeout(late); script = undefined; s.remove(); no(new Error('blocked')); };
  const late = setTimeout(fail, 12000);
  window.notifyReady = () => { clearTimeout(late); ok(window.turnstile); };
  s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=notifyReady';
  s.onerror = fail;
  document.head.append(s);
}));

function setup(form) {
  const what = form.dataset.notify, $ = (s) => form.querySelector(s);
  const input = $('input'), button = $('button'), msg = $('[data-msg]'), box = $('[data-check]');
  let token = '', widget, busy = false, waiting = null, failed = false, hands = false, tries = 0, code = '';
  const say = (text, bad = false) => { msg.textContent = text; msg.classList.toggle('is-bad', bad); };
  const settle = (error) => { const w = waiting; waiting = null; if (w) (error ? w.no(new Error(error)) : w.ok(token)); };

  const prepare = () => {
    if (!widget) {
      widget = turnstile().then((t) => ({ t, id: t.render(box, {
        sitekey: KEY, action: 'notify', appearance: 'interaction-only', retry: 'never', /* 自己重試，才知道什麼時候該放棄 */ size: box.clientWidth < 300 ? 'compact' : 'flexible', /* flexible 最窄 300px */ language: 'zh-tw', theme: 'light',
        callback: (x) => { token = x; hands = false; tries = 0; failed = false; box.classList.remove('is-on'); settle(); },
        'expired-callback': () => { token = ''; },
        'before-interactive-callback': () => { hands = true; box.classList.add('is-on'); if (waiting) say(SAY.look); },
        'error-callback': (x) => {
          token = ''; hands = false; failed = true; code = String(x ?? '');
          if (!FINAL.test(code) && ++tries < 3) setTimeout(() => { if (failed) again(); }, 1000);
          else settle('unsure');
          return true;
        },
      }) }));
      widget.catch(() => { widget = undefined; }); // 下次再試
    }
    return widget;
  };
  const again = async () => { failed = false; const w = await widget?.catch(() => null); w?.t.reset(w.id); };
  /** 等真人檢查的結果；需要對方動手時會久一點。 */
  const proof = async () => {
    const { t, id } = await prepare();
    if (token) return token;
    if (failed) { failed = false; tries = 0; t.reset(id); }
    if (hands) say(SAY.look);
    let late;
    const giveUp = () => { code ||= 'timeout'; settle('unsure'); };
    const tooLate = () => { if (hands) late = setTimeout(giveUp, 90000); else giveUp(); };
    try { return await new Promise((ok, no) => { waiting = { ok, no }; late = setTimeout(tooLate, 25000); }); } finally { clearTimeout(late); }
  };
  const renew = () => { token = ''; tries = 0; return again(); }; // 每次檢查只能用一次

  const send = async () => {
    const email = clean(input.value);
    input.removeAttribute('aria-invalid');
    if (!valid(email)) { input.setAttribute('aria-invalid', 'true'); say(email ? SAY.email : SAY.empty, true); input.focus(); return; }
    if (TEST && !email.endsWith('@example.com')) { say(SAY.test, true); input.focus(); return; }
    say(SAY.wait);
    code = '';
    let pass, error;
    try { pass = await proof(); } catch (e) { say(e.message === 'unsure' ? `${SAY.unsure}（代碼 ${code}）` : SAY.blocked, true); renew(); return; }
    say(SAY.sending);
    try {
      const r = await fetch(form.getAttribute('action'), {
        method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(20000),
        body: JSON.stringify(what === 'add' ? { email, token: pass, place: form.dataset.place, notice: NOTICE } : { email, token: pass }),
      });
      const said = await r.json().catch(() => ({}));
      if (r.ok && said.ok) {
        input.value = '';
        say(SAY[what]);
        form.classList.add('is-done');
        msg.focus({ preventScroll: true });
        $('[data-fields]').hidden = true;
        return;
      }
      error = ['email', 'busy', 'human'].includes(said.error) ? said.error : 'down';
    } catch (e) { error = e?.name === 'TimeoutError' ? 'down' : 'net'; }
    renew();
    say(SAY[error], true);
    if (error === 'email') { input.setAttribute('aria-invalid', 'true'); input.focus(); }
  };

  input.addEventListener('focus', () => { prepare().catch(() => {}); });
  input.addEventListener('input', () => { if (msg.classList.contains('is-bad')) { say(''); input.removeAttribute('aria-invalid'); } });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (busy) return;
    busy = true;
    button.setAttribute('aria-disabled', 'true');
    try { await send(); } finally { busy = false; button.removeAttribute('aria-disabled'); }
  });
  button.disabled = false;
}

document.querySelectorAll('[data-notify]').forEach(setup);
