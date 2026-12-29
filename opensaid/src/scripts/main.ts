import { gsap } from 'gsap';
import '../../../notify/web/client.js';
import { marks, blind, talk, board as plan } from '../data/site';
import { quote, money, detail, seats } from '../data/cost';
import { pins } from './pins';

const $ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => r.querySelector<T>(s);
const $$ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => [...r.querySelectorAll<T>(s)];
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
document.documentElement.classList.toggle('motion', !calm);

/* 針板：問一題，頂起一塊 */
const host = $('[data-board]');
if (host) {
  const needs = plan.needs, view = pins($('[data-pins]', host)!, needs, calm);
  const state = needs.map(() => 0); // 0 還沒問、1 還差一點、2 頂到了
  const next = $('[data-next]', host)!, q = $('[data-q]', host)!, a = $('[data-a]', host)!, note = $('[data-n1]', host)!, start = $('[data-start]', host)!;
  if (!view) note.textContent = plan.flat; // 沒有針板就不提針
  let last = -1;
  const show = () => { // 手機上針板和回答要同時看得到：回答在畫面下面，或針板已經捲到上面去，就把針板帶回來
    const card = $('.talkbox', host)!, pin = $('[data-pins]', host)!;
    const up = Math.min(...$$('[data-need]', host).map((b) => b.getBoundingClientRect().top)) < 0, down = Math.max(note.getBoundingClientRect().bottom, next.getBoundingClientRect().bottom) > innerHeight; // 按鈕也要留在畫面上，才能一直按下去
    if (!up && !down) return;
    const fits = card.getBoundingClientRect().bottom - pin.getBoundingClientRect().top <= innerHeight; // 放不下兩個時，先看回答
    if (fits || down) (fits ? pin : card).scrollIntoView({ block: fits ? 'start' : 'nearest', behavior: calm ? 'auto' : 'smooth' });
  };
  /** 下一個要問誰：剛才沒答完的先追問，再問沒問過的，最後回頭追問。按鈕的字也看這裡。 */
  const target = () => (last >= 0 && state[last] === 1 ? last : state.includes(0) ? state.indexOf(0) : state.indexOf(1));
  const ask = (i: number) => {
    last = i;
    host.classList.add('is-on');
    const n = needs[i], again = state[i] === 1 && n.more;
    const said = again ? n.more! : state[i] === 2 && n.more ? n.more : n;
    if (state[i] < 2) state[i] = again || n.got >= 1 ? 2 : 1;
    q.hidden = a.hidden = false;
    q.textContent = `${again ? '追問：' : ''}${said.q}`;
    a.textContent = `「${said.a}」`;
    note.textContent = said.note;
    note.classList.toggle('is-short', state[i] === 1);
    view?.raise(i, state[i] === 2 ? 1 : n.got);
    $$('[data-need]', host).forEach((b, k) => {
      b.setAttribute('aria-pressed', String(k === i));
      b.dataset.at = String(state[k]);
      $('[data-state]', b)!.textContent = ['，還沒問', '，還差一點', '，頂到了'][state[k]];
    });
    const hit = state.filter((x) => x === 2).length, to = target();
    $('[data-tally]', host)!.textContent = `對上 ${hit}／${needs.length}`;
    for (const b of [next, start]) $('span', b)!.textContent = to < 0 ? '重新問一次' : to === i ? '追問下去' : state[to] === 1 ? '回去追問' : '問下一題';
    if (!calm) gsap.fromTo([q, a, note], { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.5, stagger: 0.16, ease: 'power3.out', overwrite: true });
  };
  $$('[data-need]', host).forEach((b, i) => b.addEventListener('click', () => { ask(i); show(); }));
  next.addEventListener('click', () => {
    if (target() < 0) { state.fill(0); needs.forEach((_, i) => view?.raise(i, 0)); }
    ask(target());
    show();
  });
  /* 還沒人動過時，第一項的針頂上去碰一下點再回來，讓人看懂針板。只做一次，不算分 */
  if (view && !calm) {
    const once = new IntersectionObserver((es) => {
      if (!es.some((e) => e.isIntersecting)) return;
      once.disconnect();
      gsap.delayedCall(0.8, () => { if (last < 0) view.hint(0); });
    }, { threshold: 0.6 });
    once.observe($('[data-pins]', host)!);
  }
  start.addEventListener('click', (e) => { // 和旁邊那顆做一樣的事；針板和回答要同時看得到
    e.preventDefault();
    next.click();
    next.focus({ preventScroll: true });
    if ($('.talkbox', host)!.getBoundingClientRect().bottom > innerHeight) $('[data-pins]', host)!.scrollIntoView({ block: 'start', behavior: calm ? 'auto' : 'smooth' });
  });
}

/* 分數連回他說的話：線從分數出發，停在被劃記的那一句 */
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
    const said = talk.flatMap((l) => l.say).filter((x) => x.m === id).map((x) => `「${x.t.replaceAll('|', '').replace(/[，。]$/, '')}」`).join('');
    const sr = Object.assign(document.createElement('span'), { className: 'sr', textContent: said ? `依據是應徵者說的：${said}` : '沒有對應的話。' });
    note.replaceChildren(m.note, ...(m.hr ? [Object.assign(document.createElement('small'), { textContent: m.hr })] : []), sr);
    route();
    if (!calm) gsap.fromTo(s, { draw: 0 }, { draw: 1, duration: 0.8, ease: 'power3.inOut', overwrite: true, onUpdate: paint });
  };
  $$('[data-score]', trace).forEach((b) => b.addEventListener('click', () => pick(b.dataset.score!)));
  $('[data-back]')?.addEventListener('click', (e) => { // 頁尾「那句話還在」：回來時一定看得到原話
    pick(marks[0].id);
    if (!matchMedia('(max-width: 900px)').matches) return;
    e.preventDefault(); // 一欄的時候原話在標題下面很遠，直接捲到分數和原話
    if (location.hash !== '#trace') history.pushState(null, '', '#trace');
    $('[data-score]', trace)!.focus({ preventScroll: true });
    $('.desk', trace)!.scrollIntoView({ block: 'start', behavior: calm ? 'auto' : 'smooth' });
  });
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
  let mine = 0;
  const why = $$<HTMLInputElement>('input[name=why]', box);
  const cited = () => why.some((w) => w.checked);
  const step = () => {
    hand.setAttribute('aria-disabled', String(!(mine && cited())));
    sum.textContent = !mine ? (cited() ? '依據點好了，還沒選分數。' : '先點出依據的那一句，再選分數。')
      : !cited() ? `你給 ${mine} 分。依據是哪一句？從上面點一句。`
      : `你給 ${mine} 分，依據也標好了。交了就不能改。`;
  };
  why.forEach((w) => { w.checked = false; w.addEventListener('change', () => { step(); }); });
  $$<HTMLInputElement>('input[name=score]', box).forEach((r) => {
    r.checked = false;
    r.addEventListener('change', () => {
      mine = +r.value;
      step();
    });
  });
  const compare = () => {
      const all = [mine, ...blind.others.map((o) => o.score)];
      const gap = Math.max(...all) - Math.min(...all);
      sum.textContent = gap >= 3
        ? `最高和最低差 ${gap} 分。先不平均，回去看各自的理由。`
        : `最高和最低差 ${gap} 分。交了就不能改，才看得出每個人原本怎麼想。`;
  };
  hand.addEventListener('click', () => {
      if (!mine || !cited()) {
        step();
        const miss = $(cited() ? '.scale' : 'blockquote', box)!; // 和訊息說的同一步
        if (!calm) gsap.fromTo(miss, { x: -10 }, { x: 0, duration: 0.5, ease: 'elastic.out(1.2, 0.35)' });
        $<HTMLInputElement>('input', miss)!.focus({ preventScroll: true });
        miss.scrollIntoView({ block: 'nearest' });
        return;
      }
      compare();
      $$<HTMLInputElement>('input', box).forEach((x) => { x.disabled = true; }); // 跟產品一樣，交了就不能改
      hand.hidden = true;
      box.classList.add('is-open');
      $$('[data-peer]', box).forEach((p) => { p.hidden = false; });
      const at = why.findIndex((w) => w.checked), me = $('[data-me]', box)!;
      $(`[data-mine="${at}"]`, box)!.hidden = false;
      $('[data-v]', me)!.textContent = `${mine} 分`;
      $('[data-w]', me)!.textContent = `依據：「${blind.answer[at].t.replace(/，$/, '')}」`;
      me.hidden = false;
      void me.offsetWidth; // 先排好再立起針，才看得到動作
      $('[data-peg]', me)!.style.setProperty('--n', String(mine));
      rows.forEach((li, i) => {
        const o = blind.others[i];
        const [a, b] = $$('[data-hide]', li);
        [a, b].forEach((x) => { x.removeAttribute('role'); x.removeAttribute('aria-label'); });
        a.textContent = `${o.score} 分`;
        $('[data-peg]', li)!.style.setProperty('--n', String(o.score));
        b.textContent = o.why;
      });
      /* 結果在操作的下面：捲過去，四個人的分數一次看完 */
      sum.focus({ preventScroll: true });
      $('.rule', box)!.scrollIntoView({ block: matchMedia('(max-width: 900px)').matches ? 'start' : 'nearest', behavior: calm ? 'auto' : 'smooth' });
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
    $('[data-seats]')!.replaceChildren(...seats(q).map((k) => Object.assign(document.createElement('i'), { className: k })));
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

/* 收起來的產品畫面：轉成寬螢幕就打開，轉回一欄就收起來。列印時紙張的寬度不算數 */
const folds = $$<HTMLDetailsElement>('.fold'), narrow = matchMedia('screen and (max-width: 900px)');
let single = narrow.matches;
narrow.addEventListener('change', () => {
  if (!matchMedia('screen').matches || narrow.matches === single) return;
  single = narrow.matches;
  folds.forEach((d) => { d.open = !single; });
});
/* 列印前全部打開，印完還原。要趕在排紙張之前，等到寬度改變才打開，後面幾頁會被切掉 */
let shut: HTMLDetailsElement[] = [];
addEventListener('beforeprint', () => { shut = folds.filter((d) => !d.open); shut.forEach((d) => { d.open = true; }); });
addEventListener('afterprint', () => { shut.forEach((d) => { d.open = false; }); shut = []; });

/* 劃記：捲到時由左往右標出來 */
if (!calm) {
  const io = new IntersectionObserver((es) => es.forEach((e) => {
    if (!e.isIntersecting) return;
    io.unobserve(e.target);
    e.target.classList.add('is-in');
  }), { threshold: 0.6 });
  $$('[data-mark], .wont s, .flip, .how li, .mrules article').forEach((el) => io.observe(el));
}

/* 從同一站的別頁過來：螢光筆劃過這一頁要看的標題 */
if (!calm && document.referrer.startsWith(location.origin + '/') && performance.getEntriesByType('navigation').some((e) => (e as PerformanceNavigationTiming).type === 'navigate')) {
  const to = location.hash ? document.getElementById(location.hash.slice(1)) : null;
  $(to ? 'h2' : 'h1', to ?? document)?.classList.add('is-swept');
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
