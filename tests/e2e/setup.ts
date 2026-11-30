import { execFileSync } from 'node:child_process';

const persist = 'test-results/d1';

function wrangler(args: string[]): void {
  execFileSync('npx', ['wrangler', ...args], { stdio: 'inherit' });
}

export default function globalSetup(): void {
  wrangler(['d1', 'migrations', 'apply', 'tuanzi-ledger', '--local', '--force', '--persist-to', persist]);
  wrangler([
    'd1', 'execute', 'tuanzi-ledger', '--local', '--persist-to', persist,
    '--command', 'DELETE FROM bills; DELETE FROM categories WHERE is_system = 0',
  ]);
  wrangler([
    'd1', 'execute', 'tuanzi-ledger', '--local', '--persist-to', persist,
    '--file', 'tests/fixtures/dev-seed.sql',
  ]);
}
