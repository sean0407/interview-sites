// 拍互動後的樣子：點「不給分」、自己打 2 分、費用拉到 83 場。
export default async (page) => {
  await page.click('[data-score="team"]');
  await page.check('input[name=score][value="2"]', { force: true });
  await page.locator('.why').nth(0).click();
  await page.click('[data-hand]');
  await page.fill('#n', '83');
  await page.waitForTimeout(1200);
};
