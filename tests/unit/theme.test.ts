import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

type Rgb = { r: number; g: number; b: number };

function parseHex(value: string): Rgb {
  const normalized = value.trim().replace('#', '');
  if (!/^[0-9a-f]{6}$/i.test(normalized)) {
    throw new Error(`Invalid hex color: ${value}`);
  }
  return {
    r: Number.parseInt(normalized.slice(0, 2), 16),
    g: Number.parseInt(normalized.slice(2, 4), 16),
    b: Number.parseInt(normalized.slice(4, 6), 16),
  };
}

function luminance(color: Rgb): number {
  const channels = [color.r, color.g, color.b].map((channel) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (channels[0] ?? 0) + 0.7152 * (channels[1] ?? 0) + 0.0722 * (channels[2] ?? 0);
}

function contrast(foreground: string, background: string): number {
  const a = luminance(parseHex(foreground));
  const b = luminance(parseHex(background));
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

function readTheme(selector: string): Record<string, string> {
  const file = resolve('apps/web/src/styles/tokens.css');
  expect(existsSync(file), `${file} should exist`).toBe(true);
  const css = readFileSync(file, 'utf8');
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const block = css.match(new RegExp(`${escaped}\\s*\\{([^}]+)\\}`))?.[1];
  expect(block, `${selector} token block should exist`).toBeTruthy();
  const tokens: Record<string, string> = {};
  for (const match of block?.matchAll(/--color-([\w-]+):\s*(#[0-9a-f]{6});/gi) ?? []) {
    tokens[match[1] ?? ''] = match[2] ?? '';
  }
  return tokens;
}

describe('design token contrast', () => {
  it('keeps light semantic text readable on every light surface', () => {
    const theme = readTheme(':root');
    for (const foreground of ['muted', 'expense', 'warning', 'danger']) {
      for (const background of ['bg', 'surface', 'surface-alt']) {
        const ratio = contrast(theme[foreground] ?? '', theme[background] ?? '');
        expect(ratio, `${foreground} on ${background}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('keeps dark semantic text readable on dark surfaces', () => {
    const theme = readTheme("[data-theme='dark']");
    for (const foreground of ['text', 'muted', 'expense', 'warning', 'danger']) {
      for (const background of ['bg', 'surface', 'surface-alt']) {
        const ratio = contrast(theme[foreground] ?? '', theme[background] ?? '');
        expect(ratio, `${foreground} on ${background}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('keeps the active mobile navigation label readable', () => {
    const css = readFileSync(resolve('apps/web/src/styles/global.css'), 'utf8');
    const rule = css.match(/\.bottom-nav a\[aria-current='page'\]\s*\{([^}]+)\}/)?.[1];
    expect(rule).toBeTruthy();
    const foreground = rule?.match(/color:\s*var\(--color-([\w-]+)\)/)?.[1];
    const background = rule?.match(/background:\s*var\(--color-([\w-]+)\)/)?.[1];
    const theme = readTheme(':root');
    expect(foreground).toBeTruthy();
    expect(background).toBeTruthy();
    expect(contrast(theme[foreground ?? ''] ?? '', theme[background ?? ''] ?? '')).toBeGreaterThanOrEqual(4.5);
  });
});
