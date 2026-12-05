import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 390, height: 844 } });

test('creates a category, rejects duplicates and disables it', async ({ page }) => {
  await page.goto('/categories');
  await page.getByRole('button', { name: '新增类型' }).first().click();
  const dialog = page.getByRole('dialog', { name: '新增类型' });
  await dialog.getByLabel('类型名称').fill('宠物');
  await expect(dialog.getByRole('button', { name: /^颜色：/ })).toHaveCount(18);
  await dialog.getByRole('button', { name: '颜色：暖黄' }).click();
  await expect(dialog.getByRole('button', { name: '颜色：暖黄' })).toHaveAttribute('aria-pressed', 'true');
  await expect(dialog.getByRole('button', { name: /^图标：/ })).toHaveCount(18);
  await dialog.getByRole('button', { name: '图标：运动' }).click();
  await expect(dialog.getByRole('button', { name: '图标：运动' })).toHaveAttribute('aria-pressed', 'true');
  await dialog.getByRole('button', { name: '图标：宠物' }).click();
  await expect(dialog.getByRole('button', { name: '图标：宠物' })).toHaveAttribute('aria-pressed', 'true');
  const saveBox = await dialog.getByRole('button', { name: '保存类型' }).boundingBox();
  expect((saveBox?.y ?? 0) + (saveBox?.height ?? 0)).toBeLessThanOrEqual(page.viewportSize()?.height ?? 0);
  await dialog.getByRole('button', { name: '保存类型' }).click();
  await expect(page.getByRole('status')).toContainText('类型已创建');
  await expect(page.getByRole('article', { name: '宠物' })).toBeVisible();

  await page.getByRole('button', { name: '新增类型' }).first().click();
  const duplicate = page.getByRole('dialog', { name: '新增类型' });
  await duplicate.getByLabel('类型名称').fill('宠物');
  await expect(duplicate.getByLabel('类型名称')).toHaveValue('宠物');
  const rejected = page.waitForResponse((response) => response.url().endsWith('/api/categories/create'));
  await duplicate.getByRole('button', { name: '保存类型' }).click();
  expect((await rejected).status()).toBe(409);
  await expect(duplicate.getByRole('alert')).toContainText('已存在');
  await duplicate.getByRole('button', { name: '取消' }).click();

  const systemCard = page.getByRole('article', { name: '其他' }).first();
  await expect(systemCard.getByRole('button', { name: '删除' })).toHaveCount(0);

  const petCard = page.getByRole('article', { name: '宠物' });
  await petCard.getByRole('button', { name: '停用' }).click();
  await expect(petCard.getByText('已停用')).toBeVisible();
});

test('deleting a used category moves its bills to the same-direction other', async ({ page }) => {
  const note = `旅行-${Date.now()}`;
  await page.goto('/categories');
  await page.getByRole('button', { name: '新增类型' }).first().click();
  const createDialog = page.getByRole('dialog', { name: '新增类型' });
  await createDialog.getByLabel('类型名称').fill('旅行');
  await createDialog.getByRole('button', { name: '保存类型' }).click();
  await expect(page.getByRole('article', { name: '旅行' })).toBeVisible();

  await page.goto('/bills?new=1');
  const billDialog = page.getByRole('dialog', { name: '记一笔' });
  await billDialog.getByLabel('金额').fill('30.00');
  await billDialog.getByLabel('类型').click();
  await billDialog.getByRole('option', { name: '旅行' }).click();
  await billDialog.getByLabel('备注').fill(note);
  await billDialog.getByRole('button', { name: '保存账单' }).click();
  await expect(page.getByRole('status')).toContainText('记下了');

  await page.goto('/categories');
  const travelCard = page.getByRole('article', { name: '旅行' });
  await travelCard.getByRole('button', { name: '删除' }).click();
  const confirm = page.getByRole('dialog', { name: '删除类型' });
  await expect(confirm).toContainText('1 笔账单');
  await confirm.getByRole('button', { name: '确认删除' }).click();
  await expect(page.getByRole('article', { name: '旅行' })).toHaveCount(0);

  await page.goto('/bills');
  await page.getByRole('button', { name: new RegExp(note) }).dblclick();
  await expect(page.getByRole('dialog', { name: '账单详情' })).toContainText('其他');
});
