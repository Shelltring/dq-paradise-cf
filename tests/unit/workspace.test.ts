import { expect, it } from 'vitest';

it('resolves the shared workspace package through the root test alias', async () => {
  const shared = await import('@tuanzi/shared');
  expect(shared).toBeTypeOf('object');
});
