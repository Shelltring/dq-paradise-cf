import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';

const iconDirectory = resolve('apps/web/public/icons');
const expectedSizes = {
  'favicon-32.png': [32, 32],
  'icon-192.png': [192, 192],
  'icon-512.png': [512, 512],
  'maskable-512.png': [512, 512],
  'apple-touch-icon-180.png': [180, 180],
} as const;

describe('onigiri product icons', () => {
  it('generates every required PNG at its declared size', async () => {
    for (const [name, [width, height]] of Object.entries(expectedSizes)) {
      const path = resolve(iconDirectory, name);
      expect(existsSync(path), `${name} should exist`).toBe(true);
      const metadata = await sharp(path).metadata();
      expect(metadata.width).toBe(width);
      expect(metadata.height).toBe(height);
    }
  });

  it('gives the SVG an accessible product title', () => {
    const path = resolve(iconDirectory, 'onigiri.svg');
    expect(existsSync(path)).toBe(true);
    const svg = readFileSync(path, 'utf8');
    expect(svg).toMatch(/<title[^>]*>团子记账饭团图标<\/title>/);
    expect(svg).toContain('aria-labelledby="onigiri-title"');
  });

  it('keeps the maskable foreground inside the centered 80% safe area', async () => {
    const path = resolve(iconDirectory, 'maskable-512.png');
    expect(existsSync(path)).toBe(true);
    const { data, info } = await sharp(path).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const background = [data[0] ?? 0, data[1] ?? 0, data[2] ?? 0];
    let minX = info.width;
    let minY = info.height;
    let maxX = -1;
    let maxY = -1;

    for (let y = 0; y < info.height; y += 1) {
      for (let x = 0; x < info.width; x += 1) {
        const offset = (y * info.width + x) * info.channels;
        const distance = Math.max(
          Math.abs((data[offset] ?? 0) - (background[0] ?? 0)),
          Math.abs((data[offset + 1] ?? 0) - (background[1] ?? 0)),
          Math.abs((data[offset + 2] ?? 0) - (background[2] ?? 0)),
        );
        if (distance > 24) {
          minX = Math.min(minX, x);
          minY = Math.min(minY, y);
          maxX = Math.max(maxX, x);
          maxY = Math.max(maxY, y);
        }
      }
    }

    const margin = info.width * 0.1;
    expect(maxX, 'foreground should be present').toBeGreaterThanOrEqual(0);
    expect(minX).toBeGreaterThanOrEqual(margin);
    expect(minY).toBeGreaterThanOrEqual(margin);
    expect(maxX).toBeLessThanOrEqual(info.width - margin - 1);
    expect(maxY).toBeLessThanOrEqual(info.height - margin - 1);
  });
});
