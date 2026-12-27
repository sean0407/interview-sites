// 練習區的四根柱子。只看有沒有出現，不判斷好壞；這件事在畫面上也有說明。
export const pillars = [
  { id: 'event', label: '一件|真的事', miss: '補上時間或場合，例如「去年十月」「有一次」。' },
  { id: 'self', label: '你做了|什麼', miss: '用「我」開頭，說你動手做的那一步。' },
  { id: 'number', label: '一個|數字', miss: '給一個數字：幾件、幾天、從多少到多少。' },
  { id: 'result', label: '後來|怎樣', miss: '說結果，或你學到什麼。' },
] as const;

/** 橫樑傾斜的角度，正數是右邊往下沉：哪一邊少柱子，就往哪一邊倒。 */
export const tilt = (up: boolean[]) =>
  up.some(Boolean) ? up.reduce((a, on, i) => a + (on ? 1.5 - i : 0), 0) * 1.7 : 5;

export type PillarId = (typeof pillars)[number]['id'];

const doing = '做|改|寫|找|問|約|整理|負責|決定|提|設計|打電話|排|訂|教|帶|談|查|建立|安排|調整|攤開|統計|聯絡|說服|拆|試|畫|列|開始|重新|主動|自己';
const rules: Record<PillarId, (t: string) => boolean> = {
  event: (t) => /(去年|前年|今年|上個月|上週|那次|那時|當時|有一次|有一年|之前|第.年|20\d\d ?年|\d+ ?月|[一二三四五六七八九十]+月|的時候|實習|專案)/.test(t),
  self: (t) => new RegExp(`我(?!們)[^。！？!?]{0,14}(${doing})`).test(t),
  number: (t) => {
    const s = t.replace(/第[一二三四五六七八九十\d]+/g, '').replace(/20\d\d ?年/g, '').replace(/[一二三四五六七八九十\d]+ ?月/g, '');
    return /\d/.test(s) || /[二三四五六七八九十百千萬兩]+(個|位|天|週|年|次|件|成|倍|萬|塊|元|％|%|分鐘|小時|人|家|間)/.test(s) || /(一半|一倍|一成|(?<![有那這同每])一(天|週|年|小時|分鐘|萬|塊|元|％|%))/.test(s);
  },
  result: (t) => /(結果|後來|最後|因此|學到|學會|降到|降了|增加|減少|變成|提高|縮短|少了|多了|從.{1,12}(到|變))/.test(t),
};

export function check(text: string): Record<PillarId, boolean> {
  const t = text.trim();
  return Object.fromEntries(pillars.map((p) => [p.id, t.length > 5 && rules[p.id](t)])) as Record<PillarId, boolean>;
}
