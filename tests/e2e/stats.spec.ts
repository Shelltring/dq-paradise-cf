import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 390, height: 844 } });

function shanghaiDate(): string {
  return new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' });
}

function shiftMonth(month: string, delta: number): string {
  const date = new Date(`${month}-01T00:00:00.000Z`);
  date.setUTCMonth(date.getUTCMonth() + delta);
  return date.toISOString().slice(0, 7);
}

test('ranks categories, compares arbitrary periods in one row and supports yearly mode', async ({ page }) => {
  const today = shanghaiDate();
  const currentYear = today.slice(0, 4);
  const currentMonth = today.slice(0, 7);
  const previousMonth = shiftMonth(currentMonth, -1);
  const category = `统计${Date.now().toString().slice(-6)}`;

  await page.goto('/categories');
  await page.getByRole('button', { name: '新增类型' }).first().click();
  const categoryDialog = page.getByRole('dialog', { name: '新增类型' });
  await categoryDialog.getByLabel('类型名称').fill(category);
  await categoryDialog.getByRole('button', { name: '保存类型' }).click();
  await expect(page.getByRole('article', { name: category })).toBeVisible();

  for (const [date, amount, note] of [
    [today, '10.00', '本月统计'],
    [`${previousMonth}-15`, '20.00', '上月统计'],
  ] as const) {
    await page.goto('/bills?new=1');
    const dialog = page.getByRole('dialog', { name: '记一笔' });
    await dialog.getByLabel('金额').fill(amount);
    await dialog.getByLabel('类型').click();
    await dialog.getByRole('option', { name: category }).click();
    await dialog.getByLabel('日期').fill(date);
    await dialog.getByLabel('备注').fill(note);
    await dialog.getByRole('button', { name: '保存账单' }).click();
    await expect(page.getByRole('status')).toContainText('记下了');
  }

  await page.goto('/stats');
  const trend = page.getByRole('group', { name: '收支趋势图' });
  await expect(trend).toBeVisible();
  await expect(page.locator('.stats-trend__readout')).toContainText('点击或悬停');
  await expect(trend.locator('.stats-trend__point small').first()).toHaveText(/^\d{1,2}月$/);
  await trend.locator('.stats-trend__point').first().hover();
  await expect(page.locator('.stats-trend__readout')).toContainText('支出');

  const ranking = page.getByRole('region', { name: '分类排行' });
  await ranking.getByLabel('开始日期').fill(`${previousMonth}-01`);
  await expect(ranking.locator('.category-rank').filter({ hasText: category })).toContainText('¥30.00');
  await expect(ranking.locator('.category-rank__track')).toHaveCount(await ranking.locator('.category-rank').count());
  await ranking.getByRole('button', { name: `查看${category}明细` }).click();
  const detailDialog = page.getByRole('dialog', { name: `${category} · 记账明细` });
  await expect(detailDialog).toContainText('按金额从高到低');
  await expect(detailDialog).toContainText('上月统计');
  await expect(detailDialog).toContainText('本月统计');
  await expect(detailDialog.locator('li').first()).toContainText('¥20.00');
  const longNote = detailDialog.getByRole('button', { name: '上月统计' });
  await expect(longNote).toHaveAttribute('title', '上月统计');
  await longNote.click();
  await expect(longNote).toHaveAttribute('aria-expanded', 'true');
  await detailDialog.getByRole('button', { name: '关闭' }).click();

  const compare = page.getByRole('region', { name: '期间对比' });
  const summaryToggle = compare.getByRole('button', { name: '收入与支出对比' });
  await expect(summaryToggle).toHaveAttribute('aria-expanded', 'false');
  await expect(compare.locator('.compare-summary')).toHaveCount(0);
  await expect(compare.getByRole('button', { name: '月度' })).toHaveAttribute('aria-pressed', 'true');
  await expect(compare.getByText('结余')).toHaveCount(0);
  await summaryToggle.click();
  await expect(compare.locator('.compare-summary')).toHaveCount(1);
  const periodA = compare.getByLabel('对比期 A');
  const periodB = compare.getByLabel('对比期 B');
  const boxA = await periodA.boundingBox();
  const boxB = await periodB.boundingBox();
  expect(boxA).not.toBeNull();
  expect(boxB).not.toBeNull();
  expect(Math.abs((boxA?.y ?? 0) - (boxB?.y ?? 0))).toBeLessThan(2);

  const row = page.locator(`[data-category-name="${category}"]`);
  await expect(row).toBeVisible();
  expect(await page.locator('.category-compare').evaluate(
    (element) => element.scrollWidth <= element.clientWidth,
  )).toBe(true);
  await expect(row.locator('[data-side="a"]')).toContainText('¥10.00');
  await expect(row.locator('[data-side="a"]')).toHaveAttribute('data-highlighted', 'false');
  await expect(row.locator('[data-side="b"]')).toContainText('¥20.00');
  await expect(row.locator('[data-side="b"]')).toHaveAttribute('data-highlighted', 'true');

  await compare.getByRole('button', { name: '交换对比期' }).click();
  await expect(row.locator('[data-side="a"]')).toHaveAttribute('data-highlighted', 'true');

  await periodA.fill(previousMonth);
  await periodB.fill(previousMonth);
  await expect(page.getByRole('alert')).toContainText('不能比较相同期间');

  await compare.getByRole('button', { name: '年度' }).click();
  await expect(compare.getByRole('button', { name: '年度' })).toHaveAttribute('aria-pressed', 'true');
  await expect(compare.getByLabel('对比期 A')).toHaveValue(currentYear);
  await expect(compare.getByLabel('对比期 B')).toHaveValue(String(Number(currentYear) - 1));
  await expect(page.locator(`[data-category-name="${category}"]`)).toContainText('¥30.00');
});
