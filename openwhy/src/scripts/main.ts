import { gsap } from 'gsap';
import '../../../notify/web/client.js';
import { questions, practice, jobs } from '../data/site';
import { check, pillars } from '../data/check';
import { stage } from './stage';

const $ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => r.querySelector<T>(s);
const $$ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => [...r.querySelectorAll<T>(s)];
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
document.documentElement.classList.toggle('motion', !calm);
const phrases = (el: Element, text: string) =>
  el.replaceChildren(...text.split('|').map((p) => Object.assign(document.createElement('span'), { className: 'ph', textContent: p })));
const press = (all: HTMLElement[], on: HTMLElement) => all.forEach((x) => x.setAttribute('aria-pressed', String(x === on)));

/* 積木 */
const root = $('[data-stage]');
if (root) stage(root, calm);

/* 換一份工作，同樣三件事重新拼一次 */
$$('[data-job]').forEach((b, _, all) => b.addEventListener('click', () => {
  const j = jobs.find((x) => x.id === b.dataset.job)!;
  press(all, b);
  const slot = $('[data-hero-word]')!;
  slot.dataset.word = j.word;
  $('b', slot)!.textContent = j.word;
  $$('[data-link]').forEach((el, i) => {
    el.textContent = j.link[i];
    if (!calm) gsap.fromTo(el, { opacity: 0, x: 26 }, { opacity: 1, x: 0, duration: 0.6, ease: 'power3.out', delay: 0.5 + i * 0.12, overwrite: true });
  });
}));

/* 門：前面是他問的，打開是他想知道的 */
const door = $('[data-door]');
if (door) {
  const leaf = $('[data-leaf]')!, knob = $('[data-knob]')!, behind = $('[data-behind]')!;
  let open = false;
  const set = (to: boolean, duration = 1.1) => {
    open = to;
    knob.setAttribute('aria-expanded', String(to));
    $('span', knob)!.textContent = to ? '關上，再問一題' : '打開看他在想什麼';
    if (calm) return;
    behind.inert = !to;
    gsap.to(leaf.children, { opacity: to ? 0 : 1, duration: duration && 0.35, delay: to ? 0.55 : 0, overwrite: true });
    gsap.to(leaf, { rotateY: to ? -112 : 0, duration, ease: to ? 'power3.inOut' : 'power2.inOut', overwrite: true });
    gsap.to(behind.children, { x: to ? 0 : 50, opacity: to ? 1 : 0, duration: 0.7, stagger: to ? 0.09 : 0, delay: to ? 0.35 : 0, ease: 'power3.out', overwrite: true });
  };
  if (calm) knob.hidden = true;
  else { door.classList.add('is-live'); set(false, 0); }
  knob.addEventListener('click', () => {
    if (!open) return set(true);
    const tabs = $$('[data-q]'), at = tabs.findIndex((t) => t.getAttribute('aria-pressed') === 'true');
    tabs[(at + 1) % tabs.length].click();
  });
  if (!calm && matchMedia('(hover: hover)').matches) [knob, leaf].forEach((el) => { // 指到就先開一條縫
    el.addEventListener('pointerenter', () => { if (!open) gsap.to(leaf, { rotateY: -14, duration: 0.5, ease: 'power3.out', overwrite: true }); });
    el.addEventListener('pointerleave', () => { if (!open) gsap.to(leaf, { rotateY: 0, duration: 0.5, ease: 'power3.out', overwrite: true }); });
  });
  leaf.addEventListener('click', () => { if (!calm) set(!open); });
  $$('[data-q]').forEach((b, _, all) => b.addEventListener('click', () => {
    press(all, b);
    const swap = () => { // 換的當下才看選了哪題，連點時才不會放進前一題
      const q = questions.find((x) => x.id === all.find((t) => t.getAttribute('aria-pressed') === 'true')!.dataset.q)!;
      phrases($('[data-ask]')!, q.ask); phrases($('[data-real]')!, q.real);
      $('[data-worry]')!.textContent = q.worry; $('[data-say]')!.textContent = q.say;
    };
    if (calm || !open) return swap();
    set(false, 0.6);
    gsap.delayedCall(0.6, swap);
  }));
  if (!calm) {
    new IntersectionObserver((es, o) => { // 第一次看到時自己開一條縫
      if (!es[0].isIntersecting) return;
      o.disconnect();
      if (!open) gsap.to(leaf, { rotateY: -16, duration: 0.7, ease: 'power2.out', yoyo: true, repeat: 1, repeatDelay: 0.25, delay: 0.3 });
    }, { threshold: 0.6 }).observe(door);
  }
}

/* 練習：說到了，那一塊就轉正 */
const field = $<HTMLTextAreaElement>('#answer');
if (field) {
  const tip = $('[data-tip]')!;
  const grow = CSS.supports('field-sizing', 'content') ? () => {} : () => { // 跟著內容長高；上下限寫在 CSS
    field.style.height = '0';
    field.style.height = `${field.scrollHeight}px`;
  };
  const bare = (t: string) => t.replace(/[\s，。、]/g, '');
  const is = (t: string) => bare(field.value) === bare(t);
  const opening = () => bare(practice.start).startsWith(bare(field.value)); // 只有網站給的開頭，最多刪了幾個字
  // 自己寫的和範例（改過就是改過的）各留一份，兩個按鈕只是換著看，哪一份都不會弄丟
  let mine = '', shown = practice.sample, sampled = false;
  const render = () => {
    grow();
    const r = check(field.value), up = pillars.filter((p) => r[p.id]);
    pillars.forEach((p) => {
      const li = $(`[data-pillar="${p.id}"]`)!;
      li.classList.toggle('is-up', r[p.id]);
      $('[data-state]', li)!.textContent = r[p.id] ? '，有了' : '，還沒有';
    });
    $('[data-count]')!.textContent = String(up.length);
    const demo = is(practice.sample);
    const say = demo ? '這是虛構的範例，四塊都有。換你寫一件自己的事。' : up.length === 4 ? '四樣都說到了。唸出聲音一次，超過一分鐘就再剪短。' : pillars.find((p) => !r[p.id])!.miss;
    $('[data-done]')!.hidden = up.length < 4;
    $('[data-copy]')!.hidden = demo; $('[data-own]')!.hidden = !demo; // 範例不給複製，只請人寫自己的
    if (tip.textContent !== say) tip.textContent = say; // 沒變就不寫，報讀才不會一直重念
  };
  field.addEventListener('input', () => { if (!field.value) sampled = false; render(); }); // 清空後寫的就是自己的
  addEventListener('resize', grow);
  $('[data-sample]')!.addEventListener('click', () => {
    if (!sampled) mine = opening() ? '' : field.value;
    sampled = true; field.value = shown; render();
  });
  $('[data-copy]')!.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(field.value); tip.textContent = '複製好了，貼到筆記裡，面試前唸一次。'; }
    catch { field.focus(); field.select(); tip.textContent = '這個瀏覽器不讓我們複製，已經幫你選起來了。'; }
  });
  const own = () => { // 只清掉網站放進去的字，自己寫的不動
    if (sampled) { shown = field.value; field.value = mine; } else if (opening()) field.value = '';
    sampled = false; render(); field.focus();
  };
  $$('[data-clear], [data-own]').forEach((b) => b.addEventListener('click', own));
  $('[data-form]')!.addEventListener('submit', (e) => e.preventDefault());
  render();
}

/* 手機選單：選了就關，Esc 或點外面也關 */
const menu = $<HTMLDetailsElement>('.menu');
menu?.addEventListener('click', (e) => { if ((e.target as Element).closest('a')) menu.open = false; });
addEventListener('keydown', (e) => { if (e.key === 'Escape' && menu?.open) { menu.open = false; $('summary', menu)!.focus(); } });
addEventListener('pointerdown', (e) => { if (menu?.open && !menu.contains(e.target as Node)) menu.open = false; });

/* 離開首屏後，頁首固定在上面 */
const top = $('.top')!;
const stick = () => {
  if (scrollY <= 4) top.classList.remove('is-fixed');
  else if (scrollY > innerHeight * 0.7) top.classList.add('is-fixed');
};
addEventListener('scroll', stick, { passive: true });
stick();

/* 進場：從側面轉正，每段只做一次 */
if (!calm) {
  const io = new IntersectionObserver((es) => es.forEach((e) => {
    if (!e.isIntersecting) return;
    io.unobserve(e.target);
    e.target.classList.add('is-in');
  }), { threshold: 0.25 });
  $$('.steps li, .price__b, .foot__big, .vow__list > div, .mlist article, .mhow article').forEach((el) => io.observe(el));
}
