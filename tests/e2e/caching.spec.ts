import { expect, test } from '@playwright/test';

test('revalidates HTML and the service worker, but caches hashed assets immutably', async ({ page }) => {
  const response = await page.goto('/');
  expect(response).not.toBeNull();
  expect(response?.headers()['cache-control']).toContain('no-cache');

  const serviceWorker = await page.request.get('/sw.js');
  expect(serviceWorker.headers()['cache-control']).toContain('no-cache');
  const serviceWorkerBody = await serviceWorker.text();
  expect(serviceWorkerBody).toContain('skipWaiting');
  expect(serviceWorkerBody).toContain('claim');

  const assetPath = await page.locator('script[type="module"]').first().getAttribute('src');
  expect(assetPath).toMatch(/^\/assets\/.+\.js$/);
  const asset = await page.request.get(assetPath ?? '');
  expect(asset.headers()['cache-control']).toContain('max-age=31536000');
  expect(asset.headers()['cache-control']).toContain('immutable');
});
