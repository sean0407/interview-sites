import { plans, freeCount } from './site.ts';

export type Quote = { sessions: number; paid: number; packs: { count: number; price: number; qty: number }[]; total: number; left: number };

/** 扣掉免費場次後，找出最便宜的方案組合；同價時選剩比較多場的。 */
export function quote(sessions: number): Quote {
  const paid = Math.max(0, Math.round(sessions) - freeCount);
  const [small, large] = plans;
  let best: Quote | null = null;
  for (let l = 0; l <= Math.ceil(paid / large.count); l++) {
    const s = Math.max(0, Math.ceil((paid - l * large.count) / small.count));
    const total = l * large.price + s * small.price;
    const left = l * large.count + s * small.count - paid;
    if (!best || total < best.total || (total === best.total && left > best.left)) {
      best = { sessions, paid, total, left, packs: [{ ...large, qty: l }, { ...small, qty: s }].filter((p) => p.qty > 0) };
    }
  }
  return best!;
}

export const detail = (q: Quote) => q.total === 0
  ? `前 ${freeCount} 場免費，不用買方案。`
  : `前 ${freeCount} 場免費，其餘買 ${q.packs.map((p) => `${p.count} 場 ${p.qty} 包`).join('，加 ')}，${q.left ? `還剩 ${q.left} 場可用` : '剛好用完'}。`;

/** 一根針是一場：前面是免費的，再來是用掉的，最後是買了還沒用的。 */
export const seats = (q: Quote) => [...Array(Math.min(q.sessions, freeCount)).fill('free'), ...Array(q.paid).fill('used'), ...Array(q.left).fill('left')] as string[];

export const money = (n: number) => n.toLocaleString('en-US');
