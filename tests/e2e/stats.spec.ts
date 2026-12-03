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

test('compares arbitrary months, highlights the larger side and rejects the same month', async ({ page }) => {
  const today = shanghaiDate();
  const currentMonth = today.slice(0, 7);
  const previousMonth = shiftMonth(currentMonth, -1);
  const category = `统计${Date.now().toString().slice(-6)}`;

  await page.goto('/categories');
  await page.getByRole('button', { name: '新增类型' }).first().click();
  const categoryDialog = page.getByRole('dialog', { name: '新增类型' });
  await categoryDialog.getByLabel('类型名称').fill(category);
  await categoryDialog.getByRole('button', { name: '保存类型' }).click();
  await expect(page.getByText(category)).toBeVisible();

  for (const [date, amount, note] of [
    [today, '10.00', '本月统计'],
    [`${previousMonth}-15`, '20.00', '上月统计'],
  ] as const) {
    await page.goto('/bills?new=1');
    const dialog = page.getByRole('dialog', { name: '记一笔' });
    await dialog.getByLabel('金额').fill(amount);
    await dialog.getByLabel('类型').selectOption({ label: category });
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
  const row = page.locator(`[data-category-name="${category}"]`);
  await expect(row).toBeVisible();
  expect(await page.locator('.category-compare').evaluate(
    (element) => element.scrollWidth <= element.clientWidth,
  )).toBe(true);
  await expect(row.locator('[data-side="a"]')).toContainText('¥10.00');
  await expect(row.locator('[data-side="a"]')).toHaveAttribute('data-highlighted', 'false');
  await expect(row.locator('[data-side="b"]')).toContainText('¥20.00');
  await expect(row.locator('[data-side="b"]')).toHaveAttribute('data-highlighted', 'true');

  await page.getByRole('button', { name: '交换月份' }).click();
  await expect(row.locator('[data-side="a"]')).toHaveAttribute('data-highlighted', 'true');

  await page.getByLabel('对比月份 A').fill(previousMonth);
  await page.getByLabel('对比月份 B').fill(previousMonth);
  await expect(page.getByRole('alert')).toContainText('不能比较相同月份');
});
