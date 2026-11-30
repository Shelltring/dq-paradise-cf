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

生产环境需要明确设置：

```text
ENVIRONMENT=production
```

推荐在 Cloudflare Dashboard 设置：

1. Workers & Pages → `tuanzi-ledger` → Settings → Variables and Secrets。
2. 新增普通变量 `ENVIRONMENT=production`。
3. 不要设置可用的 `DEV_USER_LEGACY_ID`。生产环境不应使用开发身份。
4. 保存后重新部署 Worker。

也可以写入 `wrangler.jsonc`：

```jsonc
"vars": {
  "ENVIRONMENT": "production"
}
```

本地开发时通过 `.dev.vars` 覆盖为：

```text
ENVIRONMENT=local
DEV_USER_LEGACY_ID=10001
```

`.dev.vars` 不得提交，也不得把本地开发身份配置到生产。

## 4. 创建 schema

```bash
npm run db:migrate:remote
```

该命令执行 `db/migrations/*.sql`，创建：

- 固定共享账本。
- 两位用户与成员关系表。
- 两个系统「其他」分类。
- 账单、分类、统计索引和 `migration_runs`。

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

## 6. 绑定 Cloudflare Access 身份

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

旧密码、盐、手机号、邮箱、头像不迁移；这里的邮箱只用于 Access 身份映射。

## 7. 配置 Cloudflare Access

### 7.1 先部署或先准备域名

Access 需要一个已绑定到 Worker 的域名。可以先完成第 8 节的首次部署，再绑定自定义域名，然后回来创建 Access 应用。

推荐使用独立子域名，例如：

```text
ledger.example.com
```

在 Workers & Pages → `tuanzi-ledger` → Settings → Domains & Routes 添加 Custom Domain，并等待证书生效。

### 7.2 创建 Self-hosted 应用

1. 打开 Cloudflare Zero Trust。
2. 进入 Access → Applications。
3. 选择 Add an application → Self-hosted。
4. Application name 填写 `团子记账`。
5. 域名填写第 7.1 节的完整域名。
6. 添加 Allow 策略，只允许两位成员邮箱。
7. Session duration 设置为 7 天。
8. 保存并确认应用状态为 Enabled。

Access 放行后，Worker 才能从 `executionCtx.access.getIdentity()` 取得邮箱。应用内 `/api/auth/me` 会再校验邮箱是否映射到用户和共享账本成员。

### 7.3 验证登录边界

- 未登录访问 `/api/auth/me` 应被 Access 重定向到登录页，而不是返回账本数据。
- 登录后 `/api/auth/me` 应返回当前用户和共享账本 ID。
- 未加入白名单的邮箱即使能进入 Access 登录页，也不应获得应用数据。
- `/cdn-cgi/access/logout` 用于登出。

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

发布前确认：

- `wrangler.jsonc` 中的 `database_id` 已替换。
- `apps/web/dist` 和 `apps/web/dist/sw.js` 存在。
- 生产变量 `ENVIRONMENT=production` 已设置。
- Access 应用域名与实际访问域名一致。
- 当前 Wrangler 账号不会写到错误账号。

## 9. 发布后验收

按顺序完成：

1. 两位成员分别通过 Access 登录。
2. `/api/auth/me` 返回正确昵称与共享账本。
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

日志不应记录 Cookie、Access 令牌、密码或完整备注；不要把日志贴到公开 issue。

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
- 登出会先清空当前用户缓存和认证快照，再跳转 Access 登出。
- 浏览器可能回收 Cache Storage；离线快照不能替代 JSON/D1 备份。
- 发布新版本后，若浏览器仍显示旧资源，先确认 `sw.js` 已更新，再刷新或重新打开 PWA。

## 12. 常见问题

### 403：当前身份尚未绑定账本成员

Access 已放行，但邮箱没有对应 `user_identities`，或用户没有 `ledger_members`。检查：

```bash
npx wrangler d1 execute tuanzi-ledger --remote --command "
SELECT provider, subject, user_id FROM user_identities ORDER BY subject;
SELECT ledger_id, user_id, role FROM ledger_members;
"
```

确认邮箱已转小写、`legacy_id` 与用户匹配、共享账本 ID 为固定账本 ID。

### 401：没有 Access 身份

检查 Access 应用是否启用、域名是否与访问域名一致、Worker 是否部署在 Access 保护的域名下，以及请求是否绕过 Access 直接访问 Worker。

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
- 不把 Access 令牌、Cookie、密码、完整备注写入日志或 issue。
- 生产 D1 写入前先导出备份。
- D1 迁移、存量导入和身份播种都使用明确的数据库名与账号。
- 两位用户共享同一账本，但创建人归属必须保留。
- 不公开分享包含个人财务数据的 JSON、SQL 或 CSV。
- 未经用户明确授权，不执行生产部署或覆盖生产数据。
