import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('product shell metadata', () => {
  it('declares both light and dark browser theme colors', () => {
    const html = readFileSync(resolve('apps/web/index.html'), 'utf8');
    expect(html).toMatch(
      /<meta name="theme-color" media="\(prefers-color-scheme: light\)" content="#F2F7F4"\s*\/?>/,
    );
    expect(html).toMatch(
      /<meta name="theme-color" media="\(prefers-color-scheme: dark\)" content="#101914"\s*\/?>/,
    );
  });

  it('uses the confirmed product name in the manifest', () => {
    const manifest = JSON.parse(
      readFileSync(resolve('apps/web/public/manifest.webmanifest'), 'utf8'),
    ) as { name: string; short_name: string };
    expect(manifest.name).toBe('团子记账');
    expect(manifest.short_name).toBe('团子记账');
  });
});
