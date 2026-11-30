import { execFileSync } from 'node:child_process';

const args = process.argv.slice(2);
function value(flag) {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] : undefined;
}
function values(flag) {
  return args.flatMap((item, index) => item === flag ? [args[index + 1]] : []).filter(Boolean);
}

const database = value('--database');
const identities = values('--identity');
const remote = args.includes('--remote');
const persistTo = value('--persist-to');
const confirmed = value('--confirm') === 'PRODUCTION';

if (!database) throw new Error('必须提供 --database');
if (identities.length !== 2) throw new Error('必须恰好提供两位用户的 --identity LEGACY_ID=EMAIL');
if (remote && !confirmed) throw new Error('远程写入必须同时提供 --remote --confirm PRODUCTION');
if (remote && persistTo) throw new Error('--persist-to 只能用于本地 D1');

const parsed = identities.map((entry) => {
  const [legacyId, email, ...rest] = entry.split('=');
  const normalizedEmail = email?.trim().toLowerCase();
  if (!legacyId || !normalizedEmail || rest.length || !normalizedEmail.includes('@')) {
    throw new Error(`身份格式不合法: ${entry}`);
  }
  return { legacyId, email: normalizedEmail };
});
if (new Set(parsed.map((item) => item.legacyId)).size !== 2) throw new Error('两位用户必须不同');
if (new Set(parsed.map((item) => item.email)).size !== 2) throw new Error('两个邮箱必须不同');

const targetArgs = [
  'd1', 'execute', database,
  remote ? '--remote' : '--local',
  ...(!remote && persistTo ? ['--persist-to', persistTo] : []),
];
const quote = (input) => `'${input.replaceAll("'", "''")}'`;
const legacyIds = parsed.map((item) => quote(item.legacyId)).join(', ');
const preflight = execFileSync('npx', [
  'wrangler', ...targetArgs,
  '--command', `SELECT COUNT(*) AS count FROM users WHERE legacy_id IN (${legacyIds})`,
  '--json', '--yes',
], { encoding: 'utf8' });
const userCount = Number(JSON.parse(preflight)?.[0]?.results?.[0]?.count ?? 0);
if (userCount !== 2) throw new Error(`旧用户校验失败：期望 2 位，实际 ${userCount} 位`);

const statements = parsed.map(({ legacyId, email }) => (
  `INSERT INTO user_identities (provider, subject, user_id, created_at) `
  + `SELECT 'cloudflare-access', ${quote(email)}, id, ${quote(new Date().toISOString())} `
  + `FROM users WHERE legacy_id = ${quote(legacyId)} `
  + `ON CONFLICT(provider, subject) DO UPDATE SET user_id = excluded.user_id;`
));

execFileSync('npx', [
  'wrangler', ...targetArgs,
  '--command', statements.join('\n'),
  '--yes',
], { stdio: 'inherit' });

const emails = parsed.map((item) => quote(item.email)).join(', ');
const verify = execFileSync('npx', [
  'wrangler', ...targetArgs,
  '--command', `SELECT COUNT(*) AS count FROM user_identities WHERE provider = 'cloudflare-access' AND subject IN (${emails})`,
  '--json', '--yes',
], { encoding: 'utf8' });
const payload = JSON.parse(verify);
const count = Number(payload?.[0]?.results?.[0]?.count ?? 0);
if (count !== 2) throw new Error(`身份写入校验失败：期望 2 条，实际 ${count} 条（legacy_id 可能不存在）`);
console.log(`已写入并校验 ${count} 个 Cloudflare Access 身份（邮箱已转小写）。`);
