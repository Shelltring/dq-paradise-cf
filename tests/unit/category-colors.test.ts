import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { CATEGORY_COLOR_KEYS } from '@tuanzi/shared';
import { describe, expect, it } from 'vitest';

describe('category color palette', () => {
  it('provides 18 unique colors with light and dark tokens', () => {
    const css = readFileSync(resolve('apps/web/src/styles/tokens.css'), 'utf8');
    expect(CATEGORY_COLOR_KEYS).toHaveLength(18);
    expect(new Set(CATEGORY_COLOR_KEYS).size).toBe(18);
    for (const key of ['yellow', 'orange', 'red', 'lime', 'cyan', 'cocoa'] as const) {
      expect(CATEGORY_COLOR_KEYS).toContain(key);
    }
    for (const key of CATEGORY_COLOR_KEYS) {
      expect(css.match(new RegExp(`--color-${key}:\\s*#[0-9a-f]{6};`, 'gi')) ?? [], key).toHaveLength(2);
    }
  });
});
