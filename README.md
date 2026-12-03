# 团子记账

一个部署在 Cloudflare 上的轻量共享记账系统：

- React + Vite + TypeScript 前端
- Cloudflare Worker + Hono API
- Cloudflare D1 / 标准 SQLite 数据层
- 双账号共享账本、账单与类型管理
- 趋势、分类占比、环比同比和手动月份对比
- 亮色「清泉自然」、暗色「夜间森林」
- PWA 可安装与离线只读

## 本地启动

### 1. 环境要求

- Node.js `>=22.12 <23`
- npm
- Python 3（迁移、备份测试和脚本需要）

```bash
node --version
npm --version
python3 --version
```

### 2. 安装依赖

```bash
npm install
```

### 3. 创建本地开发配置

```bash
cp .dev.vars.example .dev.vars
```

`.dev.vars` 默认内容：

```text
ENVIRONMENT=local
DEV_USER_LEGACY_ID=10001
```

该文件只用于本地开发，已被 `.gitignore` 忽略。不要在生产环境启用开发身份。

### 4. 初始化本地 D1

```bash
npm run db:migrate:local
npm run db:seed:local
```

第一条命令创建 schema、固定共享账本和系统「其他」类型；第二条写入两位开发用户：

| 用户 | legacy ID | 测试邮箱身份 |
| --- | --- | --- |
| 测试用户 A | `10001` | `one@example.test` |
| 测试用户 B | `10002` | `two@example.test` |

本地开发通过开发认证直接使用用户 A，不需要密码。生产环境使用应用内邮箱+密码登录。需要切换本地用户时，修改 `.dev.vars`：

```text
DEV_USER_LEGACY_ID=10002
```

然后重启 Worker。

### 5. 启动开发环境

```bash
npm run dev
```

该命令同时启动：

| 服务 | 地址 | 用途 |
| --- | --- | --- |
| Vite | http://localhost:5173 | 前端页面 |
| Wrangler | http://localhost:8787 | Worker API 与本地 D1 |

浏览器打开：

```text
http://localhost:5173
```

Vite 会把 `/api/*` 代理到 `http://127.0.0.1:8787`。

验证 API：

```bash
curl http://127.0.0.1:5173/api/auth/me
```

正常应返回 `data.user.nickname = "测试用户 A"`、`ledgerIds` 和一个 `traceId`。

### 6. 停止

在运行 `npm run dev` 的终端按 `Ctrl+C`。`concurrently -k` 会同时结束 Vite 和 Wrangler。

## 常用命令

```bash
# 类型检查
npm run typecheck

# 单元测试
npm run test:unit

# API 集成测试
npm run test:integration

# MySQL 迁移测试
npm run test:migration

# 备份恢复测试
npm run test:backup

# 浏览器端到端测试
npm run test:e2e

# 生产构建
npm run build

# 首屏包体检查
npm run check:bundle

# 重新生成饭团图标
npm run icons:generate
```

E2E 使用 Playwright；当前配置使用本机 Google Chrome。若机器没有 Chrome，需要安装 Chrome 或调整 `playwright.config.ts` 的 `channel`。

## 项目结构

```text
apps/web              React/Vite 前端与 PWA
apps/worker           Hono Worker、路由、服务和仓储
packages/shared       共享类型、Zod 校验和工具
db/migrations         SQLite schema 与索引
scripts/migration     MySQL dump 保守迁移
scripts/backup        JSON/SQLite 备份恢复
tests                 单元、集成、迁移、备份和 E2E
docs                  部署、迁移、设计和验收文档
```

## 本地数据说明

- 本地 D1 状态保存在 `.wrangler/`，该目录不提交。
- 迁移输出在 `migration/out/`，包含个人财务数据，不提交。
- 备份文件输出到 `backups/`，不提交。
- `.dev.vars`、`migration/out/`、`backups/`、`test-results/` 均已被忽略。

## 下一步

- Cloudflare 部署：[docs/deployment.md](docs/deployment.md)
- 存量 MySQL 迁移：[docs/migration.md](docs/migration.md)
- 设计系统：[docs/design-system.md](docs/design-system.md)
- 验收记录：[docs/acceptance.md](docs/acceptance.md)

未经明确授权，不要执行生产 D1 写入或 `wrangler deploy`。
