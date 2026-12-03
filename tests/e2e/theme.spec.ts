import { expect, test } from '@playwright/test';

test('follows the system theme when no preference is stored', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/profile');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.getByRole('button', { name: '跟随系统' })).toHaveAttribute('aria-pressed', 'true');
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
});

test('persists theme preference and applies it before the next render', async ({ page }) => {
  await page.goto('/profile');
  await page.getByRole('button', { name: '夜间森林' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.getByRole('button', { name: '夜间森林' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: '清泉自然' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
});
