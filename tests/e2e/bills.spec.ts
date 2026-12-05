import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 390, height: 844 } });

test('creates, edits and deletes a bill on mobile', async ({ page }) => {
  const note = `午饭-${Date.now()}`;
  await page.goto('/bills?new=1');
  const dialog = page.getByRole('dialog', { name: '记一笔' });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel('金额').fill('12.34');
  await dialog.getByLabel('类型').click();
  await dialog.getByRole('option', { name: '其他' }).click();
  await dialog.getByLabel('备注').fill(note);
  await expect(dialog.getByLabel('支付渠道')).toHaveValue('微信');
  await dialog.getByRole('button', { name: '保存账单' }).click();
  await expect(page.getByRole('status')).toContainText('记下了');
  await expect(page.getByRole('button', { name: new RegExp(note) })).toBeVisible();
  const filters = page.getByRole('region', { name: '账单筛选' });
  await expect(filters.getByLabel('方向')).toHaveCount(0);
  await expect(filters.getByRole('button', { name: '最近一月' })).toHaveAttribute('aria-pressed', 'true');
  const shortcutsBox = await filters.locator('.bill-filter-shortcuts').boundingBox();
  const toggleBox = await filters.locator('.bill-filter-toggle').boundingBox();
  expect(shortcutsBox).not.toBeNull();
  expect(toggleBox).not.toBeNull();
  if (shortcutsBox && toggleBox) {
    expect(Math.abs(shortcutsBox.y - toggleBox.y)).toBeLessThan(12);
  }
  const startDate = await filters.getByLabel('开始日期').inputValue();
  const endDate = await filters.getByLabel('结束日期').inputValue();
  expect((Date.parse(endDate) - Date.parse(startDate)) / 86_400_000).toBe(29);
  await filters.getByRole('button', { name: '更多筛选' }).click();
  await expect(filters.getByLabel('方向')).toHaveValue('expense');
  const dateWidth = await filters.getByLabel('开始日期').evaluate((element) => element.getBoundingClientRect().width);
  const selectWidth = await filters.getByLabel('方向').evaluate((element) => element.getBoundingClientRect().width);
  expect(Math.abs(dateWidth - selectWidth)).toBeLessThan(2);
  const summary = page.getByRole('region', { name: '当前筛选统计' });
  await expect(summary).toContainText('共');
  await expect(summary).toContainText('支出 ¥12.34');

  const noteFilter = filters.getByLabel('备注关键词');
  await noteFilter.fill(note);
  await expect(summary).toContainText('共 1 笔');
  await noteFilter.fill('绝对不存在的备注-xyz');
  await expect(summary).toContainText('共 0 笔');
  await noteFilter.fill('');
  await expect(summary).toContainText('支出 ¥12.34');

  await filters.getByRole('button', { name: '今年以来' }).click();
  await expect(filters.getByLabel('开始日期')).toHaveValue(`${endDate.slice(0, 4)}-01-01`);
  await expect(filters.getByLabel('结束日期')).toHaveValue(endDate);
  const trailingStart = new Date(`${endDate}T00:00:00.000Z`);
  trailingStart.setUTCDate(trailingStart.getUTCDate() - 364);
  await filters.getByRole('button', { name: '最近一年' }).click();
  await expect(filters.getByLabel('开始日期')).toHaveValue(trailingStart.toISOString().slice(0, 10));
  await expect(filters.getByLabel('结束日期')).toHaveValue(endDate);

  await page.goto('/');
  await expect(page.getByText('本月支出')).toBeVisible();
  await expect(page.getByText('本月结余')).toHaveCount(0);
  await expect(page.locator('.metric-card')).toHaveCount(2);
  await expect(page.getByText('¥12.34').first()).toBeVisible();
  const almanac = page.getByRole('region', { name: '今日黄历' });
  await expect(almanac).toBeVisible();
  await expect(almanac).toContainText('农历');
  const yiItems = almanac.getByRole('list', { name: '今日宜' }).getByRole('listitem');
  const jiItems = almanac.getByRole('list', { name: '今日忌' }).getByRole('listitem');
  await expect(yiItems.first()).toBeVisible();
  expect(await yiItems.count()).toBeGreaterThanOrEqual(2);
  expect(await jiItems.count()).toBeGreaterThanOrEqual(2);
  await expect(page.locator('.trend-readout')).toContainText('点击或悬停柱状图');
  await page.locator('.trend-chart .trend-day').last().click();
  await expect(page.locator('.trend-readout')).toContainText('支出');

  await page.goto('/bills');
  await page.evaluate(() => localStorage.setItem('tuanzi.payChannel.v1', '支付宝'));
  const billRow = page.getByRole('button', { name: new RegExp(note) });
  await billRow.click();
  await expect(page.getByRole('dialog', { name: '账单详情' })).toHaveCount(0);
  await billRow.dblclick();
  await page.getByRole('button', { name: '编辑', exact: true }).click();
  await page.getByLabel('金额').fill('20.00');
  await page.getByRole('button', { name: '保存账单' }).click();
  await expect(page.getByText('¥20.00').first()).toBeVisible();

  await page.getByRole('button', { name: new RegExp(note) }).dblclick();
  await expect(page.getByRole('dialog', { name: '账单详情' })).toContainText('微信');
  await page.getByRole('button', { name: '删除' }).click();
  await page.getByRole('button', { name: '确认删除' }).click();
  await expect(page.getByRole('button', { name: new RegExp(note) })).toHaveCount(0);
});

test('closes the dialog from the backdrop and keeps the last payment channel', async ({ page }) => {
  await page.goto('/bills?new=1');
  const dialog = page.getByRole('dialog', { name: '记一笔' });
  await expect(page.getByLabel('支付渠道')).toHaveValue('微信');
  await page.getByLabel('支付渠道').selectOption('支付宝');
  await page.mouse.click(6, 6);
  await expect(dialog).toBeHidden();
  await page.goto('/bills?new=1');
  await expect(page.getByLabel('支付渠道')).toHaveValue('支付宝');
});
