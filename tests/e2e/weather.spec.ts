import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 390, height: 844 } });

const corsHeaders = { 'access-control-allow-origin': '*' };

function shanghaiToday(): string {
  return new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' });
}

function addDays(date: string, days: number): string {
  const shifted = new Date(`${date}T00:00:00.000Z`);
  shifted.setUTCDate(shifted.getUTCDate() + days);
  return shifted.toISOString().slice(0, 10);
}

const today = shanghaiToday();

const weatherPayload = {
  hourly: {
    time: Array.from({ length: 24 }, (_, hour) => `${today}T${String(hour).padStart(2, '0')}:00`),
    temperature_2m: Array.from({ length: 24 }, (_, hour) => 10 + Math.round(hour / 2)),
    weather_code: Array.from({ length: 24 }, () => 61),
  },
  daily: {
    time: [0, 1, 2, 3, 4, 5, 6].map((offset) => addDays(today, offset)),
    weather_code: [61, 3, 0, 71, 2, 80, 95],
    temperature_2m_min: [3.2, 2, 1, -1, 0, 2, 4],
    temperature_2m_max: [9.8, 8, 7, 3, 5, 8, 10],
  },
};

test.describe('local weather', () => {
  test.describe('when the ip location works', () => {
    test('shows the summary and opens hourly and six-day details', async ({ page }) => {
      await page.route(/ipwho\.is/, (route) => route.fulfill({
        json: { success: true, latitude: 31.2304, longitude: 121.4737, city: 'Shanghai' },
        headers: corsHeaders,
      }));
      await page.route(/bigdatacloud/, (route) => route.fulfill({
        json: { city: '上海市' },
        headers: corsHeaders,
      }));
      await page.route(/open-meteo/, (route) => route.fulfill({
        json: weatherPayload,
        headers: corsHeaders,
      }));

      await page.goto('/');
      const weather = page.getByRole('button', { name: '上海天气详情' });
      await expect(weather.locator('.weather-pill__city')).toHaveText('上海');
      await expect(weather).toContainText('小雨');
      await expect(weather).toContainText('3℃~10℃');

      const weatherBox = await weather.boundingBox();
      const monthBox = await page.locator('.month-switcher').boundingBox();
      expect(weatherBox).not.toBeNull();
      expect(monthBox).not.toBeNull();
      if (weatherBox && monthBox) {
        expect(weatherBox.x).toBeGreaterThan(monthBox.x);
        expect(Math.abs(weatherBox.height - monthBox.height)).toBeLessThan(2);
        const center = (box: { y: number; height: number }) => box.y + box.height / 2;
        expect(Math.abs(center(weatherBox) - center(monthBox))).toBeLessThan(12);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);

      await weather.click();
      const dialog = page.getByRole('dialog', { name: '上海市 · 天气' });
      await expect(dialog).toBeVisible();
      await expect(dialog).toContainText('今天 · 分时段');
      await expect(dialog.locator('.weather-hour')).toHaveCount(24);
      await expect(dialog.locator('.weather-hour strong').first()).toContainText('℃');
      await expect(dialog.locator('.weather-daily__row')).toHaveCount(6);
      await expect(dialog.locator('.weather-daily__row strong').first()).toContainText('℃~');
      await expect(dialog).toContainText('未来六天');
      await expect(dialog.locator('.weather-icon')).not.toHaveCount(0);
      const labelLefts = await dialog.locator('.weather-daily__label').evaluateAll(
        (nodes) => nodes.map((node) => Math.round(node.getBoundingClientRect().left)),
      );
      expect(labelLefts).toHaveLength(6);
      expect(new Set(labelLefts).size).toBe(1);

      const nowHour = dialog.locator('.weather-hour.is-now');
      await expect(nowHour).toHaveCount(1);
      await expect.poll(async () => nowHour.evaluate((element) => {
        const container = element.closest('.weather-hourly');
        if (!container) return false;
        const item = element.getBoundingClientRect();
        const frame = container.getBoundingClientRect();
        return item.left >= frame.left - 1 && item.right <= frame.right + 1;
      })).toBe(true);

      await dialog.getByRole('button', { name: '关闭' }).click();
      await expect(dialog).toBeHidden();
    });
  });

  test.describe('when the ip location fails', () => {
    test('keeps the overview clean without the weather widget', async ({ page }) => {
      await page.route(/ipwho\.is/, (route) => route.fulfill({
        status: 500,
        json: { success: false },
        headers: corsHeaders,
      }));
      await page.route(/ipinfo\.io/, (route) => route.fulfill({
        status: 500,
        json: {},
        headers: corsHeaders,
      }));

      await page.goto('/');
      await expect(page.getByText('本月支出')).toBeVisible();
      await page.waitForTimeout(500);
      await expect(page.getByRole('button', { name: /天气详情/ })).toHaveCount(0);
    });
  });
});
