// 拍互動後的樣子：地面拉到底、練習放進範例。
export default async (page) => {
  await page.click('[data-q="weak"]');
  await page.waitForTimeout(900);
  await page.focus('[data-handle]');
  await page.keyboard.press('End');
  await page.click('[data-sample]');
  await page.waitForTimeout(1200);
};
