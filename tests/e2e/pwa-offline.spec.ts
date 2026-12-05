import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 390, height: 844 } });

test('serves a cached read-only snapshot offline and rejects writes', async ({ page, context }) => {
  const note = `离线-${Date.now()}`;
  await page.goto('/bills?new=1');
  const dialog = page.getByRole('dialog', { name: '记一笔' });
  await dialog.getByLabel('金额').fill('18.00');
  await dialog.getByLabel('类型').click();
  await dialog.getByRole('option', { name: '其他' }).click();
  await dialog.getByLabel('备注').fill(note);
  await dialog.getByRole('button', { name: '保存账单' }).click();
  await expect(page.getByRole('button', { name: new RegExp(note) })).toBeVisible();

  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  await expect(page.getByRole('button', { name: new RegExp(note) })).toBeVisible();

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText('离线快照')).toBeVisible();
  await expect(page.getByRole('button', { name: new RegExp(note) })).toBeVisible();

  await page.goto('/bills?new=1');
  const offlineDialog = page.getByRole('dialog', { name: '记一笔' });
  await offlineDialog.getByLabel('金额').fill('9.00');
  await offlineDialog.getByRole('button', { name: '保存账单' }).click();
  await expect(offlineDialog.getByRole('alert')).toContainText('离线');
  await context.setOffline(false);
});
