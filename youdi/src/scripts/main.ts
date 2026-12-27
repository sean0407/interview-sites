import { gsap } from 'gsap';
import { questions, practice } from '../data/site';
import { check, pillars, tilt } from '../data/check';

const $ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => r.querySelector<T>(s);
const $$ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => [...r.querySelectorAll<T>(s)];
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const phrases = (el: Element, text: string) =>
  el.replaceChildren(...text.split('|').map((p) => Object.assign(document.createElement('span'), { className: 'ph', textContent: p })));

/* 地面：平常像呼吸，指標靠近會被壓下去，東西落下時震一下。只有看得到時才動。 */
type Ground = { svg: SVGSVGElement; path: SVGPathElement; hit: number; at: number; press: number; to: number; x: number; seen: boolean };
const grounds: Ground[] = $$<SVGSVGElement>('[data-ground]').map((svg) => ({
  svg, path: $<SVGPathElement>('path', svg)!, hit: 0, at: 0.3, press: 0, to: 0, x: 0.5, seen: false,
}));
if (!calm) {
  const io = new IntersectionObserver((es) => es.forEach((e) => {
    const g = grounds.find((x) => x.svg === e.target);
    if (g) g.seen = e.isIntersecting;
  }));
  grounds.forEach((g) => io.observe(g.svg));
  addEventListener('pointermove', (e) => grounds.forEach((g) => {
    if (!g.seen || e.pointerType === 'touch') return;
    const r = g.svg.getBoundingClientRect();
    g.x = (e.clientX - r.left) / r.width;
    g.to = Math.max(0, 1 - Math.abs(e.clientY - r.top - r.height / 2) / 170);
  }), { passive: true });
  gsap.ticker.add((t) => grounds.forEach((g) => {
    if (!g.seen) return;
    g.press += (g.to - g.press) * 0.09;
    let d = '';
    for (let i = 0; i <= 30; i++) {
      const x = i / 30;
      const idle = Math.sin(x * 5 + t * 0.7) * 6 + Math.sin(x * 11 - t * 0.45) * 2.5;
      const dip = g.press * 24 * Math.exp(-((x - g.x) ** 2) / 0.012);
      const shock = g.hit * 26 * Math.cos((x - g.at) * 22 - g.hit * 9) * Math.exp(-((x - g.at) ** 2) / 0.09);
      d += `${i ? 'L' : 'M'}${(x * 1200).toFixed(1)} ${(40 + idle + dip + shock).toFixed(2)}`;
    }
    g.path.setAttribute('d', `${d}V82H0Z`);
  }));
}
const land = (g?: Ground, at = 0.3) => {
  if (!g || calm) return;
  g.at = at;
  gsap.fromTo(g, { hit: 1 }, { hit: 0, duration: 1.5, ease: 'power2.out', overwrite: true });
};

/* 首屏：第一行落到地面上 */
const drop = $('[data-drop]');
if (drop && !calm) {
  gsap.from(drop, {
    yPercent: -34, duration: 0.6, ease: 'power3.in',
    onComplete: () => {
      land(grounds[0]);
      gsap.fromTo(drop, { scaleY: 0.94 }, { scaleY: 1, duration: 0.7, ease: 'elastic.out(1,0.45)', transformOrigin: '50% 100%' });
    },
  });
}

/* 拉地面 */
const dig = $('[data-dig]');
if (dig) {
  const sheet = $('[data-sheet]')!, handle = $('[data-handle]')!, box = $('[data-ask-box]')!, more = $('[data-more]')!;
  const ground = grounds.find((g) => sheet.contains(g.svg));
  const s = { p: 0 };
  let over = 0, goal = 0;
  const draw = () => {
    if (!calm) { gsap.set(sheet, { y: over * (1 - s.p) }); gsap.set(box, { opacity: 1 - s.p }); }
    const v = Math.round(s.p * 100);
    handle.setAttribute('aria-valuenow', String(v));
    handle.setAttribute('aria-valuetext', v > 60 ? '題目被蓋住，看得到該怎麼回答' : '看得到底下的問題');
    $('b', handle)!.textContent = v > 60 ? '放下去' : '看怎麼答';
  };
  const go = (p: number, duration = 0.9) =>
    gsap.to(s, { p: (goal = gsap.utils.clamp(0, 1, p)), duration: calm ? 0 : duration, ease: 'power3.out', overwrite: true, onUpdate: draw });
  const size = () => {
    over = sheet.offsetHeight - more.offsetTop + 8; // 底下那一題整句露出來，只蓋住後面的說明
    dig.style.setProperty('--over', `${over}px`);
    draw();
  };
  if (!calm) { dig.classList.add('is-live'); size(); const ro = new ResizeObserver(size); ro.observe(box); ro.observe($('.dig__in')!); }

  let from: { y: number; p: number; moved: boolean } | null = null;
  handle.addEventListener('pointerdown', (e) => {
    from = { y: e.clientY, p: s.p, moved: false };
    handle.setPointerCapture(e.pointerId);
    gsap.killTweensOf(s);
  });
  handle.addEventListener('pointermove', (e) => {
    if (!from) return;
    if (Math.abs(e.clientY - from.y) > 5) from.moved = true;
    if (from.moved) { s.p = gsap.utils.clamp(0, 1, from.p + (from.y - e.clientY) / over); draw(); }
  });
  handle.addEventListener('pointerup', () => {
    if (!from) return;
    const f = from;
    from = null;
    const pulled = f.moved ? (s.p > f.p ? s.p > 0.25 : s.p >= 0.75) : s.p <= 0.5;
    go(pulled ? 1 : 0);
    land(ground, 0.5);
  });
  handle.addEventListener('pointercancel', () => { from = null; go(Math.round(s.p)); });
  handle.addEventListener('keydown', (e) => {
    const move: Record<string, number> = { ArrowUp: 0.2, ArrowRight: 0.2, ArrowDown: -0.2, ArrowLeft: -0.2, PageUp: 0.5, PageDown: -0.5 };
    const to = e.key in move ? goal + move[e.key]
      : e.key === 'Home' ? 0
      : e.key === 'End' ? 1
      : e.key === 'Enter' || e.key === ' ' ? (goal > 0.5 ? 0 : 1)
      : null;
    if (to === null) return;
    e.preventDefault();
    go(to, 0.4);
  });

  $$<HTMLButtonElement>('[data-q]').forEach((b) => b.addEventListener('click', () => {
    const q = questions.find((x) => x.id === b.dataset.q)!;
    $$('[data-q]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    phrases($('[data-ask]')!, q.ask);
    phrases($('[data-real]')!, q.real);
    $('[data-worry]')!.textContent = q.worry;
    $('[data-say]')!.textContent = q.say;
    go(0, 0.5);
    if (calm) return;
    gsap.from('[data-ask] .ph', { y: -50, duration: 0.5, ease: 'power3.in', stagger: 0.06, onComplete: () => land(ground, 0.25) });
    gsap.from('[data-real] .ph', { y: 34, opacity: 0, duration: 0.7, ease: 'power3.out', stagger: 0.06, delay: 0.35 });
  }));

  /* 第一次看到時自己抬一下，讓人知道可以拉 */
  if (!calm) {
    new IntersectionObserver((es, o) => {
      if (!es[0].isIntersecting) return;
      o.disconnect();
      if (s.p === 0) gsap.to(s, { p: 0.07, duration: 0.45, ease: 'power2.out', yoyo: true, repeat: 1, delay: 0.3, onUpdate: draw });
    }, { rootMargin: '0px 0px -30% 0px' }).observe(handle);
  }
}

/* 練習：柱子越多，站得越穩 */
const field = $<HTMLTextAreaElement>('#answer');
if (field) {
  const slab = $('[data-slab]')!, you = $('[data-you]')!, tip = $('[data-tip]')!;
  let last = -999;
  const render = () => {
    const r = check(field.value);
    const up = pillars.filter((p) => r[p.id]);
    const d = calm || last === -999 ? 0 : 0.8;
    pillars.forEach((p) => {
      const li = $(`[data-pillar="${p.id}"]`)!;
      li.classList.toggle('is-up', r[p.id]);
      $('[data-state]', li)!.textContent = r[p.id] ? '，有了' : '，還沒有';
      gsap.to($('i', li), { scaleY: r[p.id] ? 1 : 0.12, duration: d, ease: 'back.out(1.5)', overwrite: true });
    });
    const say = up.length === 4 ? '四根都有了。唸出聲音一次，超過一分鐘就再剪短。' : pillars.find((p) => !r[p.id])!.miss;
    if (tip.textContent !== say) tip.textContent = say; // 沒變就不寫，報讀才不會一直重念
    const lean = tilt(pillars.map((p) => r[p.id]));
    const now = up.length * 100 + lean;
    if (now === last) return;
    last = now;
    const h = $('.scene__p i')!.offsetHeight;
    gsap.to([slab, you], { y: up.length ? 0 : h * 0.8, rotate: lean, duration: d, ease: 'back.out(1.5)', overwrite: true });
    gsap.to(you, { x: lean * 7, duration: d, ease: 'power2.out' });
    $('[data-count]')!.textContent = String(up.length);
  };
  field.addEventListener('input', render);
  $('[data-sample]')!.addEventListener('click', () => { field.value = practice.sample; render(); });
  $('[data-clear]')!.addEventListener('click', () => { field.value = ''; render(); field.focus(); });
  $('[data-form]')!.addEventListener('submit', (e) => e.preventDefault());
  render();
  let w = innerWidth;
  addEventListener('resize', () => { if (innerWidth !== w) { w = innerWidth; last = -999; render(); } });
}

/* 手機選單：選了就關，Esc 或點外面也關 */
const menu = $<HTMLDetailsElement>('.menu');
menu?.addEventListener('click', (e) => { if ((e.target as Element).closest('a')) menu.open = false; });
addEventListener('keydown', (e) => { if (e.key === 'Escape' && menu?.open) { menu.open = false; $('summary', menu)!.focus(); } });
addEventListener('pointerdown', (e) => { if (menu?.open && !menu.contains(e.target as Node)) menu.open = false; });

/* 往回捲時頁首會回來 */
const top = $('.top')!;
let was = scrollY;
addEventListener('scroll', () => {
  const y = scrollY;
  if (y <= 4) top.classList.remove('is-away', 'is-back');
  else if (y > innerHeight * 0.7 || top.classList.contains('is-away')) {
    top.classList.add('is-away');
    if (Math.abs(y - was) > 6) top.classList.toggle('is-back', y < was || !!menu?.open);
  }
  if (Math.abs(y - was) > 6) was = y;
}, { passive: true });

/* 進場：東西落下站穩，每段只做一次 */
if (!calm) {
  const io = new IntersectionObserver((es) => es.forEach((e) => {
    if (!e.isIntersecting) return;
    io.unobserve(e.target);
    gsap.fromTo(e.target, { y: -46 }, { y: 0, duration: 0.9, ease: 'bounce.out' });
  }), { threshold: 0.35 });
  $$('.steps li, .price__n b').forEach((el) => io.observe(el));

  /* 拆題方法：地面先蓋住，退下去才露出題目 */
  const dug = new IntersectionObserver((es) => es.forEach((e) => {
    if (!e.isIntersecting) return;
    dug.unobserve(e.target);
    const low = $('[data-rise]', e.target)!;
    gsap.fromTo(low, { y: -90 }, { y: 0, duration: 1.1, ease: 'power3.out', onComplete: () => land(grounds.find((g) => low.contains(g.svg)), 0.5) });
  }), { threshold: 0.3 });
  $$('.mlist article').forEach((el) => dug.observe(el));
}
