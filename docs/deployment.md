# 团子记账 Cloudflare 部署指南

本文用于把团子记账部署到 Cloudflare 免费架构：

- Worker：Hono API、认证适配和静态资源回退。
- D1：标准 SQLite 数据库。
- Assets：React/Vite 构建产物和 PWA 文件。
- Cloudflare Access：两位成员的邮箱登录白名单。

未经明确确认，不要执行生产 D1 写入或 `wrangler deploy`。

## 1. 部署前检查

### 1.1 账号与工具

- Cloudflare 账号，已开通 Workers、D1、Zero Trust Access。
- Node.js 22.12 左右版本、npm、Python 3。
- Wrangler 4.x：项目已包含 `wrangler` 开发依赖。
- 两位成员的邮箱，必须和迁移后的两位用户一一对应。

```bash
node --version
npm --version
python3 --version
npx wrangler --version
```

### 1.2 登录 Cloudflare

```bash
npx wrangler login
npx wrangler whoami
```

确认当前账号、账号 ID 和目标环境正确。多账号环境建议使用 Wrangler profile：

```bash
npx wrangler login --profile tuanzi
npx wrangler whoami --profile tuanzi
```

后续命令如使用 profile，需要自行在每条 Wrangler 命令追加 `--profile tuanzi`。

### 1.3 本地门禁

```bash
npm install
npm run typecheck
npm run test:unit
npm run test:integration
npm run test:migration
npm run test:backup
npm run test:e2e
npm run build
npm run check:bundle
```

生产发布前应确认全部通过。E2E 可使用本机 Chrome；如果 CI 没有 Chrome，需要先安装 Playwright 浏览器并恢复 Playwright 的浏览器渠道配置。

## 2. 创建 D1 数据库

```bash
npx wrangler d1 create tuanzi-ledger
```

记录输出中的 `database_id`，然后修改 `wrangler.jsonc`：

```jsonc
"d1_databases": [
  {
    "binding": "DB",
    "database_name": "tuanzi-ledger",
    "database_id": "<替换为真实 database_id>",
    "migrations_dir": "db/migrations"
  }
]
```

当前仓库中的全零 UUID 只是占位值，不能用于生产。`binding` 必须保持为 `DB`，与 `WorkerEnv` 一致。

查看远端数据库：

```bash
npx wrangler d1 list
npx wrangler d1 info tuanzi-ledger
```

## 3. 配置生产环境变量

`wrangler.jsonc` 中的生产配置应包含：

```jsonc
"vars": {
  "ENVIRONMENT": "production",
  "AUTH_MODE": "password"
}
```

应用内登录还需要五个 Worker secret：

- `AUTH_USER_1_EMAIL`
- `AUTH_USER_1_PASSWORD`
- `AUTH_USER_2_EMAIL`
- `AUTH_USER_2_PASSWORD`
- `SESSION_SECRET`

这些值不要写进 `wrangler.jsonc`、`.dev.vars` 或 Git。下一节使用钥匙串和 Wrangler secrets 设置。

本地开发通过 `.dev.vars` 保持：

```text
ENVIRONMENT=local
DEV_USER_LEGACY_ID=10001
```

`ENVIRONMENT=local` 时 Worker 固定使用开发身份，不需要生产密码。

## 4. 创建 schema

```bash
npm run db:migrate:remote
```

该命令执行 `db/migrations/*.sql`，创建：

- 固定共享账本。
- 两位用户与成员关系表。
- 两个系统「其他」分类。
- 账单、分类、统计索引和 `migration_runs`。
- `auth_login_attempts` 登录失败限流表。

检查迁移状态：

```bash
npx wrangler d1 migrations list tuanzi-ledger --remote
```

迁移是幂等的；不要在迁移失败时手工跳过版本，先查看错误并修复 SQL 或数据库状态。

## 5. 准备两位用户

### 5.1 有历史 MySQL 数据

先按照 [migration.md](./migration.md) 完成 dry-run：

```bash
npm run migrate:dry-run -- \
  --input '/path/to/dq_paradise.sql' \
  --output-dir migration/out
```

核对报告中的账单总数、有效账单、收入和支出合计、重复、回收站和分类问题。确认后写入 D1：

```bash
npm run migrate:apply:d1 -- \
  --input '/path/to/dq_paradise.sql' \
  --output-dir migration/out \
  --apply-d1 tuanzi-ledger \
  --confirm PRODUCTION
```

迁移脚本会先应用 schema、预检已有账单和身份映射，再按 `base.sql` 和每批 500 条账单顺序写入。不要并发执行多个迁移进程。

### 5.2 全新空库

本项目不提供注册入口，空库需要先建立两位成员。给新用户分配稳定的合成 legacy ID（例如 `1`、`2`），否则身份播种脚本无法定位用户。

```bash
npx wrangler d1 execute tuanzi-ledger --remote --command "
INSERT INTO users (id, legacy_id, nickname, disabled, created_at, updated_at) VALUES
  ('<user-a-uuid>', '1', '成员 A', 0, '<utc-iso>', '<utc-iso>'),
  ('<user-b-uuid>', '2', '成员 B', 0, '<utc-iso>', '<utc-iso>');

INSERT INTO ledger_members (ledger_id, user_id, role, created_at) VALUES
  ('00000000-0000-4000-8000-000000000001', '<user-a-uuid>', 'member', '<utc-iso>'),
  ('00000000-0000-4000-8000-000000000001', '<user-b-uuid>', 'member', '<utc-iso>');
"
```

把占位 UUID 和时间替换为真实值。不要在命令中写入密码、令牌或邮箱以外的敏感信息。

## 6. 绑定登录邮箱身份

有历史数据时，旧 `dq_user.id` 就是 `users.legacy_id`。例如：

```bash
npm run seed:identities -- \
  --database tuanzi-ledger \
  --identity 520=one@example.com \
  --identity 521=two@example.com \
  --remote \
  --confirm PRODUCTION
```

全新空库使用第 5.2 节分配的合成 ID：

```bash
npm run seed:identities -- \
  --database tuanzi-ledger \
  --identity 1=one@example.com \
  --identity 2=two@example.com \
  --remote \
  --confirm PRODUCTION
```

脚本会：

- 将邮箱去空格并转小写。
- 要求恰好两位不同用户、两个不同邮箱。
- 预检两位旧用户存在。
- 写入后核对两条 `user_identities`，失败时以非零状态退出。

旧密码、盐、手机号、邮箱、头像不迁移；这里的邮箱是应用内登录标识，不迁移旧密码。

## 7. 配置应用内登录凭据

应用内登录不依赖 Cloudflare Zero Trust。它使用：

- 邮箱 + 密码登录。
- `HttpOnly`、`SameSite=Lax` 的 7 天签名会话 Cookie。
- D1 登录失败限流，同一 IP/邮箱每分钟最多 5 次失败。
- 密码和 `SESSION_SECRET` 只存放在 Cloudflare Worker secrets 和本机钥匙串。

在 macOS 上自动生成强密码并写入钥匙串与 Cloudflare：

```bash
npm run auth:setup-secrets -- \
  --user1-email 'one@example.com' \
  --user2-email 'two@example.com'
```

脚本会生成：

- 两位用户各 24 位随机密码。
- 一个 64 位 `SESSION_SECRET`。

不会在终端、Git 或聊天中打印明文。读取密码：

```bash
security find-generic-password -s tuanzi-ledger -a 'one@example.com' -w
security find-generic-password -s tuanzi-ledger -a 'two@example.com' -w
```

读取会话密钥：

```bash
security find-generic-password -s tuanzi-ledger -a SESSION_SECRET -w
```

如果不想使用 macOS 钥匙串，也可以手动设置五个 secret：

```bash
npx wrangler secret put AUTH_USER_1_EMAIL
npx wrangler secret put AUTH_USER_1_PASSWORD
npx wrangler secret put AUTH_USER_2_EMAIL
npx wrangler secret put AUTH_USER_2_PASSWORD
npx wrangler secret put SESSION_SECRET
```

登录邮箱必须与第 6 节 `user_identities` 中的小写邮箱完全一致。修改密码后，已有会话不会自动失效；如需立即让所有会话失效，轮换 `SESSION_SECRET` 并重新部署。

### 7.1 登录边界

- 未登录访问 `/api/auth/me` 返回 401。
- `POST /api/auth/login` 只接受同源 JSON 请求。
- 错误邮箱与错误密码返回同一条提示。
- 连续失败触发 429，不记录密码、Cookie 或完整请求体。
- 登出清除会话 Cookie 和当前用户离线缓存。

## 8. 构建与部署

```bash
npm run build
npm run check:bundle
npx wrangler deploy
```

构建顺序：

1. Vite 构建 React 静态资源。
2. Vite PWA 构建 `sw.js` 和预缓存清单。
3. Worker 执行 `wrangler deploy --dry-run`，不会发布。
4. 显式执行 `npx wrangler deploy` 才会上线。

自定义域名写在 `wrangler.jsonc`：

```jsonc
"routes": [
  {
    "pattern": "ledger.example.com",
    "custom_domain": true
  }
]
```

使用自定义域名后，Wrangler 默认关闭 `workers.dev` 路由。

发布前确认：

- `wrangler.jsonc` 中的 `database_id` 已替换。
- `apps/web/dist` 和 `apps/web/dist/sw.js` 存在。
- 生产变量 `ENVIRONMENT=production`、`AUTH_MODE=password` 已设置。
- 五个登录 secrets 已通过 `wrangler secret list` 确认存在。
- 自定义域名已在 Cloudflare zone 中激活。
- 当前 Wrangler 账号不会写到错误账号。

### 8.1 缓存与更新策略

项目使用 `apps/web/public/_headers` 控制 Workers 静态资源响应头：

- `/`、`/index.html`、`/sw.js`、`manifest.webmanifest` 和图标：`Cache-Control: no-cache`，浏览器每次使用前都会向服务端确认版本。
- `/assets/*`：`Cache-Control: public, max-age=31536000, immutable`。Vite 生成的文件名包含内容哈希，内容不变则文件名不变，可以安全长期缓存。
- API 响应由 Worker 中的 `Cache-Control: no-store` 控制，不进入浏览器 HTTP 缓存。

Vite PWA 使用 `autoUpdate`：

- 新 Service Worker 安装后立即 `skipWaiting`，激活后接管现有页面。
- 页面注册时监听更新，并在重新可见或每小时检查一次；新版本激活后自动刷新页面。
- 预缓存清单会随构建内容更新，不会把旧 `index.html` 永久粘住。

发布后检查响应头：

```bash
curl -sI https://ledger.zhile.store/ | grep -i cache-control
curl -sI https://ledger.zhile.store/sw.js | grep -i cache-control
asset=$(curl -s https://ledger.zhile.store/ | grep -o '/assets/index-[^"]*\.js' | head -1)
curl -sI "https://ledger.zhile.store$asset" | grep -i cache-control
```

预期：HTML 和 `sw.js` 为 `no-cache`，带哈希的 JS/CSS 为长期 `immutable`。

### 8.2 Observability

`wrangler.jsonc` 已为 Worker 开启 Observability：

- Logs：启用、100% 采样、invocation logs 持久化。
- Traces：启用、100% 采样、持久化。
- Issues：启用。

部署后可在 Cloudflare Dashboard 的 Workers & Pages → `tuanzi-ledger` → Observability 查看。远程脚本 settings API 的 `observability` 字段也会返回当前生效配置。

## 9. 发布后验收

按顺序完成：

1. 两位成员分别使用邮箱和密码登录。
2. `/api/auth/me` 返回正确昵称与共享账本；未登录返回 401。
3. 新增一笔支出和一笔收入，确认创建人。
4. 编辑金额、备注和日期，刷新后保持。
5. 删除账单，确认列表和概览同步变化。
6. 新建类型、停用类型；删除已用类型后，原账单归入同方向「其他」。
7. 检查概览、趋势、分类占比、环比同比和手动月份对比。
8. 切换亮色、暗色、跟随系统，刷新无闪烁。
9. 在 320px、390px 和桌面宽度检查无横向滚动。
10. 安装 PWA，断网后确认仅能读取已缓存快照，写操作返回 `OFFLINE`。
11. 下载 JSON 备份，并在独立 SQLite 中恢复后检查 `PRAGMA foreign_key_check`。

常用运维命令：

```bash
npx wrangler tail tuanzi-ledger
npx wrangler d1 list
npx wrangler d1 info tuanzi-ledger
```

日志不应记录 Cookie、密码或完整备注；不要把日志贴到公开 issue。

## 10. 备份与回滚

### 10.1 备份

应用内：「我的」→「下载 JSON 备份」。

命令行导出 D1：

```bash
npm run backup:export:d1 -- \
  tuanzi-ledger \
  --remote \
  --output backups/tuanzi-remote.sql
```

导出独立 SQLite：

```bash
npm run backup:export:sqlite -- \
  --input migration/out/tuanzi-migration-test.sqlite3 \
  --output backups/tuanzi.sqlite3
```

恢复 JSON：

```bash
npm run backup:restore -- \
  --input backups/tuanzi-backup-2026-11-30.json \
  --output-sqlite backups/restored.sqlite3
```

恢复脚本拒绝覆盖已有文件，使用临时数据库写入后原子替换，并检查外键、数量、分类方向和用户映射。

### 10.2 回滚

1. 停止新的数据写入。
2. 使用最近一次 D1 导出或 JSON 备份创建新 D1。
3. 重新应用 `db/migrations/*.sql`。
4. 导入备份 SQL/JSON。
5. 核对账单数、金额、外键、分类方向和两位用户。
6. 将 Worker 的 D1 绑定切换到验证后的新库。
7. 重新部署并完成第 9 节验收。

不要直接在生产库上删除迁移记录来“回滚”；先备份，再切换数据库或执行可逆的数据修复。

## 11. PWA 与离线注意事项

- 首次在线访问后，Service Worker 预缓存应用外壳。
- 已访问的 API GET 按用户缓存；没有 `X-Tuanzi-Cache-Scope` 的请求不会写入共享缓存。
- 离线时只显示最近快照；POST 不缓存、不排队、不重放。
- 登出会先清空当前用户缓存和认证快照，再回到登录页。
- 浏览器可能回收 Cache Storage；离线快照不能替代 JSON/D1 备份。
- 正常情况下，发布后页面重新可见或每小时检查到新 `sw.js` 时会自动更新并刷新；只有调试旧缓存时才需要强制刷新。

## 12. 常见问题

### 登录提示“邮箱或密码不正确”

为了避免枚举账号，密码错误、邮箱不存在、用户已停用、邮箱未绑定 `user_identities` 或用户不属于账本都会返回同一提示。检查：

```bash
npx wrangler d1 execute tuanzi-ledger --remote --command "
SELECT provider, subject, user_id FROM user_identities ORDER BY subject;
SELECT id, legacy_id, nickname, disabled FROM users ORDER BY legacy_id;
SELECT ledger_id, user_id, role FROM ledger_members;
"
npx wrangler secret list
```

确认五个登录 secrets 存在、登录邮箱已转小写、用户未停用且拥有共享账本成员关系。

### 429：登录失败次数过多

同一邮箱和客户端 IP 在 1 分钟内失败超过 5 次会被临时限流。等待窗口结束再试；不要通过删除限流表绕过生产保护。

### 500：登录尚未配置

说明 `SESSION_SECRET`、两个邮箱或两个密码 secret 没有完整设置。执行：

```bash
npm run auth:setup-secrets -- \
  --user1-email 'one@example.com' \
  --user2-email 'two@example.com'
```

或手动补齐五个 Wrangler secrets，然后重新部署。

### D1 database not found 或绑定错误

检查 `wrangler.jsonc` 的 `database_id` 是否为真实 ID、`binding` 是否为 `DB`、当前 Wrangler 账号是否有该数据库权限。

### 页面数据正常但静态资源仍旧

执行：

```bash
npm run build
npx wrangler deploy
```

然后确认 `sw.js` 版本和浏览器缓存。不要只重新启动本地 dev server 就认为生产已更新。

### 迁移数量或金额不一致

停止 D1 写入，重新执行 dry-run，检查 `report.json` 和 `issues.csv`。禁止用“补几条账单”掩盖差异；先确认源 dump、基准日、重复口径和分类映射。

### 生产误用了开发身份

确认生产变量中没有可用的 `DEV_USER_LEGACY_ID`，并且 `ENVIRONMENT` 为 `production`。开发认证在服务端会再次拒绝非 local 环境。

## 13. 安全清单

- 不提交 `.dev.vars`、迁移输出、D1 导出、备份和 Lighthouse 报告。
- 不把会话 Cookie、登录密码、`SESSION_SECRET` 或完整备注写入日志或 issue。
- 生产密码只通过 Wrangler secrets 设置；不要把明文密码写进仓库或部署文档。
- 生产 D1 写入前先导出备份。
- D1 迁移、存量导入和身份播种都使用明确的数据库名与账号。
- 两位用户共享同一账本，但创建人归属必须保留。
- 不公开分享包含个人财务数据的 JSON、SQL 或 CSV。
- 未经用户明确授权，不执行生产部署或覆盖生产数据。
