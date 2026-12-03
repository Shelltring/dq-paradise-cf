import { randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';

const args = process.argv.slice(2);
function value(flag) {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] : undefined;
}
function run(command, commandArgs, input) {
  const result = spawnSync(command, commandArgs, {
    input,
    encoding: 'utf8',
    maxBuffer: 10 * 1024 * 1024,
  });
  if (result.status !== 0) {
    throw new Error(`${command} ${commandArgs.slice(0, 3).join(' ')} 失败: ${result.stderr || result.stdout}`);
  }
  return result.stdout;
}

const firstEmail = value('--user1-email')?.trim().toLowerCase();
const secondEmail = value('--user2-email')?.trim().toLowerCase();
if (!firstEmail || !secondEmail || !firstEmail.includes('@') || !secondEmail.includes('@')) {
  throw new Error('必须提供两个不同邮箱: --user1-email EMAIL --user2-email EMAIL');
}
if (firstEmail === secondEmail) throw new Error('两位用户邮箱必须不同');

const firstPassword = randomBytes(18).toString('base64url');
const secondPassword = randomBytes(18).toString('base64url');
const sessionSecret = randomBytes(48).toString('base64url');
const keychainService = 'tuanzi-ledger';

for (const [account, secret] of [
  [firstEmail, firstPassword],
  [secondEmail, secondPassword],
  ['SESSION_SECRET', sessionSecret],
]) {
  run('security', ['add-generic-password', '-U', '-s', keychainService, '-a', account, '-w', secret]);
}

const cloudflareSecrets = [
  ['AUTH_USER_1_EMAIL', firstEmail],
  ['AUTH_USER_1_PASSWORD', firstPassword],
  ['AUTH_USER_2_EMAIL', secondEmail],
  ['AUTH_USER_2_PASSWORD', secondPassword],
  ['SESSION_SECRET', sessionSecret],
];
for (const [name, secret] of cloudflareSecrets) {
  run('npx', ['wrangler', 'secret', 'put', name], `${secret}\n`);
  console.log(`已设置 Cloudflare secret: ${name}`);
}

console.log('凭据已生成并写入 macOS 钥匙串。');
console.log(`读取密码: security find-generic-password -s ${keychainService} -a <EMAIL> -w`);
console.log(`读取会话密钥: security find-generic-password -s ${keychainService} -a SESSION_SECRET -w`);
