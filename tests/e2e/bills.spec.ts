import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 390, height: 844 } });

test('creates, edits and deletes a bill on mobile', async ({ page }) => {
  const note = `午饭-${Date.now()}`;
  await page.goto('/bills?new=1');
  const dialog = page.getByRole('dialog', { name: '记一笔' });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel('金额').fill('12.34');
  await dialog.getByLabel('类型').selectOption({ label: '其他' });
  await dialog.getByLabel('备注').fill(note);
  await dialog.getByLabel('支付渠道').fill('微信');
  await dialog.getByRole('button', { name: '保存账单' }).click();
  await expect(page.getByRole('status')).toContainText('记下了');
  await expect(page.getByRole('button', { name: new RegExp(note) })).toBeVisible();
  const filters = page.getByRole('region', { name: '账单筛选' });
  await expect(filters.getByLabel('方向')).toHaveValue('expense');
  const startDate = await filters.getByLabel('开始日期').inputValue();
  const endDate = await filters.getByLabel('结束日期').inputValue();
  expect((Date.parse(endDate) - Date.parse(startDate)) / 86_400_000).toBe(29);
  const summary = page.getByRole('region', { name: '当前筛选统计' });
  await expect(summary).toContainText('共');
  await expect(summary).toContainText('支出 ¥12.34');

  await page.goto('/');
  await expect(page.getByText('本月支出')).toBeVisible();
  await expect(page.getByText('¥12.34').first()).toBeVisible();
  await expect(page.locator('.trend-readout')).toContainText('点击或悬停柱状图');
  await page.locator('.trend-chart .trend-day').last().click();
  await expect(page.locator('.trend-readout')).toContainText('支出');

  await page.goto('/bills');
  await page.evaluate(() => localStorage.setItem('tuanzi.payChannel.v1', '支付宝'));
  await page.getByRole('button', { name: new RegExp(note) }).click();
  await page.getByRole('button', { name: '编辑' }).click();
  await page.getByLabel('金额').fill('20.00');
  await page.getByRole('button', { name: '保存账单' }).click();
  await expect(page.getByText('¥20.00').first()).toBeVisible();

  await page.getByRole('button', { name: new RegExp(note) }).click();
  await expect(page.getByRole('dialog', { name: '账单详情' })).toContainText('微信');
  await page.getByRole('button', { name: '删除' }).click();
  await page.getByRole('button', { name: '确认删除' }).click();
  await expect(page.getByRole('button', { name: new RegExp(note) })).toHaveCount(0);
});

test('keeps the last payment channel for the next bill', async ({ page }) => {
  await page.goto('/bills?new=1');
  await page.getByLabel('支付渠道').fill('支付宝');
  await page.getByRole('button', { name: '取消' }).click();
  await page.goto('/bills?new=1');
  await expect(page.getByLabel('支付渠道')).toHaveValue('支付宝');
});
