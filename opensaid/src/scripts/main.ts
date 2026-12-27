import { gsap } from 'gsap';
import { marks, blind, talk } from '../data/site';
import { quote, money, detail } from '../data/cost';

const $ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => r.querySelector<T>(s);
const $$ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => [...r.querySelectorAll<T>(s)];
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
document.documentElement.classList.toggle('motion', !calm);

/* 分數連回原話：線從分數出發，停在被劃記的那一句 */
const trace = $('[data-trace]');
if (trace) {
  const svg = $<SVGSVGElement>('[data-wire]', trace)!, path = $<SVGPathElement>('path', svg)!, run = $<SVGPathElement>('.run', svg)!, dot = $<SVGCircleElement>('circle', svg)!;
  const note = $('[data-note]', trace)!, none = $('[data-none]', trace)!;
  let now = marks[0].id, len = 0, seen = true;
  const s = { draw: 1, run: calm ? 1 : 0 };
  const paint = () => {
    if (!len) return; // 字型載入前線還沒畫，先不動
    path.style.strokeDasharray = `${len}`;
    path.style.strokeDashoffset = `${len * (1 - s.draw)}`;
    const at = len * (s.draw < 1 ? s.draw : s.run);
    const p = path.getPointAtLength(at);
    run.style.strokeDasharray = `${Math.min(70, at)} ${len * 2}`;
    run.style.strokeDashoffset = `${-Math.max(0, at - 70)}`;
    dot.setAttribute('cx', `${p.x}`);
    dot.setAttribute('cy', `${p.y}`);
  };
  const route = () => {
    const box = trace.getBoundingClientRect();
    const from = $(`[data-score="${now}"]`, trace)!.getBoundingClientRect();
    const mark = $(`[data-quote="${now}"]`, trace);
    const to = mark ? mark.getClientRects()[0] : none.getBoundingClientRect();
    const talk = $('.talk', trace)!.getBoundingClientRect();
    const x1 = from.left + 18 - box.left, y1 = from.bottom - box.top;
    const x2 = to.left - box.left, y2 = to.top + to.height / 2 - box.top;
    const gutter = talk.left - box.left + 7;
    const bend = y1 + 9;
    const d = `M${x1} ${y1}V${bend}H${gutter}V${y2}H${x2 - 3}`;
    path.setAttribute('d', d);
    run.setAttribute('d', d);
    svg.style.color = `var(--${marks.find((m) => m.id === now)!.tone}-ink)`;
    len = path.getTotalLength();
    paint();
  };
  const pick = (id: string) => {
    now = id;
    const m = marks.find((x) => x.id === id)!;
    $$('[data-score]', trace).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.score === id)));
    $$('[data-quote]', trace).forEach((q) => q.classList.toggle('on', q.dataset.quote === id));
    none.hidden = m.score !== null;
    const said = talk.flatMap((l) => l.say).find((x) => x.m === id)?.t.replace('|', '');
    const sr = Object.assign(document.createElement('span'), { className: 'sr', textContent: said ? `依據是應徵者說的：「${said}」` : '沒有對應的原話。' });
    note.replaceChildren(m.note, sr);
    route();
    if (!calm) gsap.fromTo(s, { draw: 0 }, { draw: 1, duration: 0.8, ease: 'power3.inOut', overwrite: true, onUpdate: paint });
  };
  $$('[data-score]', trace).forEach((b) => b.addEventListener('click', () => pick(b.dataset.score!)));
  new ResizeObserver(route).observe(trace);
  document.fonts.ready.then(() => pick(now));
  if (!calm) {
    new IntersectionObserver((es) => { seen = es[0].isIntersecting; }).observe(trace);
    gsap.ticker.add((t) => {
      if (!seen || s.draw < 1) return;
      const k = (t % 4) / 4;
      s.run = gsap.parseEase('sine.inOut')(Math.min(1, k / 0.88));
      paint();
    });
  }
}

/* 先打分，才打開別人的 */
const box = $('[data-blind]');
if (box) {
  const rows = $$('.rule li', box), sum = $('[data-sum]', box)!;
  const hand = $<HTMLButtonElement>('[data-hand]', box)!;
  let open = false, mine = 0;
  const why = $$<HTMLInputElement>('input[name=why]', box);
  const cited = () => why.some((w) => w.checked);
  const step = () => {
    hand.setAttribute('aria-disabled', String(!(mine && cited())));
    sum.textContent = !mine ? '還沒給分。選一個分數，再交出去。'
      : !cited() ? `你給 ${mine} 分。依據是哪一句？點上面那段話。`
      : `你給 ${mine} 分，依據也標好了，可以交了。`;
  };
  why.forEach((w) => { w.checked = false; w.addEventListener('change', () => { if (!open) step(); }); });
  $$<HTMLInputElement>('input[name=score]', box).forEach((r) => {
    r.checked = false;
    r.addEventListener('change', () => {
      mine = +r.value;
      if (open) compare();
      else step();
    });
  });
  const compare = () => {
      const all = [mine, ...blind.others.map((o) => o.score)];
      const gap = Math.max(...all) - Math.min(...all);
      sum.textContent = gap >= 3
        ? `最高和最低差 ${gap} 分。先不平均，回去看各自引用的是哪一句。`
        : `最高和最低差 ${gap} 分。正式版裡，改過的分數也會留著。`;
  };
  hand.addEventListener('click', () => {
      if (!mine || !cited()) {
        step();
        const miss = $(mine ? 'blockquote' : '.scale', box)!;
        if (!calm) gsap.fromTo(miss, { x: -10 }, { x: 0, duration: 0.5, ease: 'elastic.out(1.2, 0.35)' });
        $<HTMLInputElement>('input', miss)!.focus({ preventScroll: true });
        miss.scrollIntoView({ block: 'nearest' });
        return;
      }
      open = true;
      compare();
      $<HTMLInputElement>('input[name=score]:checked', box)!.focus({ preventScroll: true });
      hand.hidden = true;
      box.classList.add('is-open');
      $$('[data-peer]', box).forEach((p) => { p.hidden = false; });
      rows.forEach((li, i) => {
        const o = blind.others[i];
        const [a, b] = $$('[data-hide]', li);
        [a, b].forEach((x) => { x.removeAttribute('role'); x.removeAttribute('aria-label'); });
        a.textContent = `${o.score} 分`;
        b.textContent = o.why;
      });
  });
}

/* 費用 */
const n = $<HTMLInputElement>('[data-n]');
if (n) {
  const shown = { v: quote(+n.value).total };
  const total = $('[data-total]')!;
  const render = (jump = false) => {
    const q = quote(+n.value);
    n.style.setProperty('--p', `${((+n.value - 1) / 199) * 100}%`);
    $('[data-out]')!.textContent = `${n.value} 場`;
    n.setAttribute('aria-valuetext', `${n.value} 場，NT$${money(q.total)}`);
    $('[data-detail]')!.textContent = detail(q);
    $$('[data-pack]').forEach((p) => {
      const k = q.packs.find((x) => x.count === +p.dataset.pack!)?.qty ?? 0;
      p.classList.toggle('on', k > 0);
      $('i', p)!.textContent = k ? `× ${k}` : '';
    });
    gsap.to(shown, { v: q.total, duration: calm || jump ? 0 : 0.4, ease: 'power2.out', overwrite: true, onUpdate: () => { total.textContent = money(Math.round(shown.v)); } });
  };
  n.addEventListener('input', () => render());
  render(true);
}

/* 劃記：捲到時由左往右標出來 */
if (!calm) {
  const io = new IntersectionObserver((es) => es.forEach((e) => {
    if (!e.isIntersecting) return;
    io.unobserve(e.target);
    e.target.classList.add('is-in');
  }), { threshold: 0.6 });
  $$('[data-mark], .wont s, .flow li, .mrules article').forEach((el) => io.observe(el));
}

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

/* 手機選單：選了就關，Esc 或點外面也關 */
const menu = $<HTMLDetailsElement>('.menu');
menu?.addEventListener('click', (e) => { if ((e.target as Element).closest('a')) menu.open = false; });
addEventListener('keydown', (e) => { if (e.key === 'Escape' && menu?.open) { menu.open = false; $('summary', menu)!.focus(); } });
addEventListener('pointerdown', (e) => { if (menu?.open && !menu.contains(e.target as Node)) menu.open = false; });
