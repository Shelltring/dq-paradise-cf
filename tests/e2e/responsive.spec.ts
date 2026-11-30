import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 320, height: 720 } });

test('all primary pages avoid horizontal overflow at 320px', async ({ page }) => {
  for (const path of ['/', '/bills', '/categories', '/stats', '/profile']) {
    await page.goto(path);
    await expect(page.getByRole('navigation', { name: '主要导航' })).toBeVisible();
    const overflow = await page.evaluate(() => (
      document.documentElement.scrollWidth - window.innerWidth
    ));
    expect(overflow, `${path} horizontal overflow`).toBeLessThanOrEqual(0);
  }
});

test('desktop layout shows the side navigation', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  await expect(page.getByRole('navigation', { name: '桌面导航' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: '主要导航' })).toBeHidden();
});
