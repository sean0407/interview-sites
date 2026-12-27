import { gsap } from 'gsap';
import { shape, pad, renderer, STRIDE, type Shape } from './blocks';

const HEX: Record<string, string> = { coral: '#ff6247', blue: '#2f5bea', leaf: '#0f9a72' };
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const seeded = (s: number) => () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
const mixTones = ['coral', 'blue', 'leaf'];
/** 三件事各佔幾片區域，不要一塊一個顏色，字才好認。 */
const patch = (x: number, y: number) => {
  let best = 0, near = Infinity;
  for (let i = 0; i < 8; i++) {
    const a = seeded(i * 53 + 11), d = Math.hypot(x - (a() * 2 - 1) * 1.05, (y - (a() * 2 - 1) * 1.05) * 0.6);
    if (d < near) { near = d; best = i; }
  }
  return mixTones[best % 3];
};

/** 舞台跟著畫面上離中央最近的 [data-word] 走：那裡寫什麼字，積木就拼成什麼字。 */
export async function stage(root: HTMLElement, calm: boolean) {
  const canvas = root.querySelector('canvas')!;
  const slots = [...root.querySelectorAll<HTMLElement>('[data-word]')];
  await document.fonts.load('900 30px GoRound', slots.map((s) => s.dataset.word).join(''));
  await document.fonts.ready;
  const r = renderer(canvas);
  if (!r) return null;
  const words = [...new Set([...(root.dataset.words ?? '').split(','), ...slots.map((s) => s.dataset.word!)])].filter(Boolean);
  const shapes = new Map<string, Shape>(words.map((w, i) => [w, shape(w, 'GoRound', seeded(97 + i * 31))]));
  const n = Math.max(...[...shapes.values()].map((s) => s.pieces.length));
  shapes.forEach((s) => pad(s, n));
  root.classList.add('is-3d');

  const sway = Number(root.dataset.sway ?? 0.03); // 404 頁轉得大，字只有經過對的角度才看得到
  const bg = rgb('#d9eaf5');
  const from = new Float32Array(n * STRIDE), to = new Float32Array(n * STRIDE), now = new Float32Array(n * STRIDE);
  const lag = Float32Array.from({ length: n }, (_, i) => seeded(i * 71 + 5)() * 0.45);
  const s = { t: 1, base: 0, spin: 0, drag: 0, near: 0, w: 1, tall: 1 };
  let slot: HTMLElement | null = null, was: HTMLElement | null = null, word = '', seen = true, look = 0, drawn = '';

  const aim = (w: string, tone: string | undefined, instant: boolean) => {
    const sh = shapes.get(w)!;
    from.set(word ? now : from);
    const turn = word ? 1.35 : 0;
    s.base += turn;
    const c = Math.cos(-s.base), k = Math.sin(-s.base);
    sh.pieces.forEach(({ p, h }, i) => {
      const col = rgb(HEX[tone ?? patch(p[0] / sh.w * 2, p[1] / sh.tall * 2)]);
      to.set([c * p[0] + k * p[2], p[1], c * p[2] - k * p[0], ...h, ...col, -s.base], i * STRIDE);
    });
    if (!word) { // 第一次：從很散的樣子開始。大小要先定好，鏡頭才不會貼在方塊上
      s.w = sh.w; s.tall = sh.tall;
      from.set(to);
      for (let i = 0; i < n; i++) for (let a = 0; a < 3; a++) from[i * STRIDE + a] *= a === 2 ? 1.6 : 1.25;
    }
    word = w;
    gsap.killTweensOf(s, 't,spin,w,tall'); // drag 不能停：手剛放開時還在轉回來
    if (instant) { Object.assign(s, { t: 1, spin: s.base, w: sh.w, tall: sh.tall }); return; }
    if (turn === 0) s.spin = -0.85;
    s.t = 0;
    gsap.to(s, { t: 1, duration: 1.5, ease: 'none' });
    gsap.to(s, { spin: s.base, w: sh.w, tall: sh.tall, duration: 1.7, ease: 'power3.inOut' });
  };

  const box = (el: HTMLElement) => el.getBoundingClientRect();
  const frame = (time: number) => {
    if (!seen) return;
    const host = canvas.getBoundingClientRect(), mid = innerHeight / 2;
    const next = slots.reduce((a, b) => {
      const d = (e: HTMLElement) => { const q = box(e); return Math.abs(q.top + q.height / 2 - mid); };
      return d(b) < d(a) ? b : a;
    });
    if (next !== slot || next.dataset.word !== word) {
      was = slot; slot = next;
      aim(next.dataset.word!, next.dataset.tone, calm);
    }
    const e = gsap.parseEase('power2.inOut');
    for (let i = 0; i < n; i++) {
      const k = e(gsap.utils.clamp(0, 1, (s.t - lag[i]) / 0.55));
      for (let a = 0; a < STRIDE; a++) { const j = i * STRIDE + a; now[j] = from[j] + (to[j] - from[j]) * k; }
    }
    const a = box(slot!), b = was ? box(was) : a, k = calm ? 1 : e(Math.min(1, s.t * 1.2));
    const L = (x: number, y: number) => x + (y - x) * k;
    const cx = L(b.left + b.width / 2, a.left + a.width / 2) - host.left, cy = L(b.top + b.height / 2, a.top + a.height / 2) - host.top;
    const px = Math.min(L(b.width, a.width) / s.w, L(b.height, a.height) / s.tall);
    look += (s.near - look) * 0.06;
    const key = [host.width, host.height, cx, cy, px, s.t, s.spin, s.drag].join();
    if (calm && key === drawn) return; // 減少動態時，畫面沒變就不重畫
    drawn = key;
    r.size(host.width, host.height);
    r.draw(now, {
      yaw: s.spin + s.drag + look + (calm ? 0 : Math.sin(time * 0.6) ** 3 * sway), pitch: 0,
      dist: s.w * 2.3, floor: -s.tall * 0.78,
      mid: [(cx / host.width) * 2 - 1, 1 - (cy / host.height) * 2], fit: [(px * 2) / host.width, (px * 2) / host.height], bg,
    });
  };

  /* 用手轉：放開就轉回對的角度 */
  slots.forEach((el) => {
    let x0: number | null = null;
    el.addEventListener('pointerdown', (e) => { x0 = e.clientX - s.drag * 220; el.setPointerCapture(e.pointerId); gsap.killTweensOf(s, 'drag'); });
    el.addEventListener('pointermove', (e) => {
      if (x0 !== null) s.drag = gsap.utils.clamp(-3, 3, (e.clientX - x0) / 220);
      else if (e.pointerType !== 'touch' && !calm) { const q = box(el); s.near = ((e.clientX - q.left) / q.width - 0.5) * 0.3; }
    });
    const drop = () => { if (x0 === null) return; x0 = null; gsap.to(s, { drag: 0, duration: calm ? 0 : 1.1, ease: 'power3.out' }); };
    el.addEventListener('pointerup', drop);
    el.addEventListener('pointercancel', drop);
    el.addEventListener('pointerleave', () => { s.near = 0; });
  });
  new IntersectionObserver((es) => { seen = es[0].isIntersecting; }).observe(root);
  gsap.ticker.add(frame);
  canvas.addEventListener('webglcontextlost', () => { gsap.ticker.remove(frame); root.classList.remove('is-3d'); canvas.hidden = true; }); // 顯示卡收走畫面時，換回平面的字
  return s;
}
