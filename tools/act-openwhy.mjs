// 拍互動後的樣子：換成客服、把門打開、練習放進範例。
export default async (page) => {
  await page.click('[data-job="care"]');
  await page.click('[data-q="weak"]');
  if (await page.locator('[data-knob]').isVisible()) await page.click('[data-knob]');
  await page.click('[data-sample]');
  await page.waitForTimeout(2000);
};
