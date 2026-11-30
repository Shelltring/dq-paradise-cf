# 团子记账系统 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 构建可部署到 Cloudflare 免费架构的团子记账系统，包含双用户共享账本、账单与类型管理、统计对比、温暖响应式 UI、PWA 离线只读和可核验的数据迁移。

**Architecture:** React/Vite SPA 与同源 Hono Worker 部署在 Cloudflare，D1 使用标准 SQLite SQL。handler、service、repository 分层，认证通过 AuthProvider 适配，默认接入 Cloudflare Access。迁移与备份脚本独立于运行时，保证数据可迁移到本地 SQLite。

**Tech Stack:** TypeScript、React、Vite、React Router、TanStack Query、Hono、Zod、Cloudflare Workers/D1、Vitest、better-sqlite3、Playwright、vite-plugin-pwa、Python 3 标准库。

**Spec:** `docs/superpowers/specs/2026-11-26-ledger-system-design.md`

## Global Constraints

- 产品名统一为「团子记账」；应用图标为原创可爱饭团矢量图形。
- 一个共享账本、两位白名单用户；不提供注册、邀请、多账本或复杂角色权限。
- API 只使用 GET/POST；所有请求返回 `traceId` 与 `X-Trace-Id`，错误码集中定义。
- 金额存整数分；旧雪花 ID 全链路按文本处理；账单日期使用 `YYYY-MM-DD`。
- schema 与统计 SQL 仅使用标准 SQLite 语法，不使用 Cloudflare 专有函数。
- 函数尽量不超过 80 行、参数不超过 5 个；列表分页最大 100，迁移每批 500 条。
- SQL 参数化并避免 N+1；统计由数据库聚合，事务只包含数据库操作，独立 I/O 有界并发。
- 亮色使用「清泉自然」，暗色使用「夜间森林」；WCAG 2.2 AA 基础目标。
- 手机使用四项底部导航与右下悬浮记账按钮；320px 起无横向溢出。
- PWA 只支持离线只读；POST 永不缓存，离线写操作明确禁用。
- 存量迁移保守处理：不自动删重、不修改未来日期、回收站记录排除并报告。
- Node.js 22、Python 3；生产默认 Cloudflare Access，开发身份不得在生产启用。
- Git 已初始化 `main`；未经用户明确要求不得自动提交。

## Review Focus

1. MySQL 字符串含逗号、引号、反斜杠且旧 ID 超出 JS 安全整数：Task 7 使用真实转义 fixture，断言解析行数、ID 文本和金额无损。
2. 对比基期为 0、当前月未结束、两个月相同：Task 6 断言 `percentage=null`、上月截至同日、同月返回 400。
3. 删除已使用类型时部分账单更新失败：Task 4 用 SQLite 事务故障断言全部回滚，且系统「其他」不可删除。
4. 切换用户或离线后泄露另一用户缓存、离线 POST 被重放：Task 13 断言缓存命名空间隔离、登出清空、POST 仅返回离线错误。
5. 相同金额/日期/分类的真实消费与未来日期被误清洗：Task 7 断言重复记录全部保留、未来日期原样保留并进入报告。

## File Structure

| 路径 | 职责 |
| --- | --- |
| `package.json`, `tsconfig.base.json`, `vitest.config.ts`, `playwright.config.ts` | 工作区、脚本、测试配置 |
| `wrangler.jsonc`, `.gitignore`, `.dev.vars.example` | Cloudflare 绑定与本地安全配置 |
| `packages/shared/src/` | API 类型、错误码、金额/日期/分类校验 |
| `apps/worker/src/http/` | traceId、统一响应、错误与 Origin 中间件 |
| `apps/worker/src/auth/` | AuthProvider、Access、本地开发实现 |
| `apps/worker/src/routes/` | auth、categories、bills、stats、backup 路由 |
| `apps/worker/src/services/` | 业务规则、事务与统计编排 |
| `apps/worker/src/repositories/` | 参数化 SQL 与分页 |
| `apps/worker/src/db/` | Database 接口、D1 与 SQLite 适配 |
| `db/migrations/` | 标准 SQLite schema、基础种子与索引 |
| `apps/web/src/styles/` | 设计 token、全局样式、主题 |
| `apps/web/src/components/` | 布局、弹层、表单、图表、状态组件 |
| `apps/web/src/pages/` | 概览、账单、统计、类型、我的 |
| `apps/web/src/lib/` | API 客户端、Query、主题、离线状态 |
| `apps/web/src/sw.ts`, `apps/web/public/` | Service Worker、manifest、饭团图标 |
| `scripts/migration/` | MySQL dump 解析、dry-run、SQL 生成与 SQLite/D1 应用 |
| `scripts/backup/`, `scripts/generate-icons.mjs` | 备份恢复与图标生成 |
| `tests/unit/`, `tests/integration/`, `tests/e2e/`, `tests/fixtures/` | 分层测试与脱敏 fixture |
| `docs/deployment.md`, `docs/migration.md`, `docs/design-system.md`, `docs/acceptance.md` | 部署、迁移、设计 token 与验收说明 |

## Shared Interfaces

Task 1 创建 `packages/shared/src/types.ts`，后续任务只使用以下名称；所有金额字段均为整数分，`CompareValue` 与 `PeriodMetric` 也表示整数分。

```ts
type BillKind = 'expense' | 'income';
type IsoDate = string;
type HigherSide = 'a' | 'b' | 'tie';
type PeriodHigherSide = 'current' | 'previous' | 'tie';
type ThemePreference = 'system' | 'light' | 'dark';
type ErrorCode = 'UNAUTHORIZED' | 'FORBIDDEN' | 'VALIDATION_ERROR' | 'NOT_FOUND' | 'CONFLICT' | 'RATE_LIMITED' | 'OFFLINE' | 'INTERNAL_ERROR';

interface UserSummary { id: string; nickname: string; legacyId: string | null }
interface Category { id: string; legacyId: string | null; kind: BillKind; name: string; colorKey: string; iconKey: string; isActive: boolean; isSystem: boolean; sortOrder: number; billCount: number }
interface CategoryInput { kind: BillKind; name: string; colorKey: string; iconKey: string; sortOrder?: number }
interface Bill { id: string; legacyId: string | null; kind: BillKind; categoryId: string; amountCents: number; occurredOn: IsoDate; note: string | null; payChannel: string | null; creator: UserSummary; createdAt: string; updatedAt: string }
interface CreateBillInput { kind: BillKind; categoryId: string; amount: string; occurredOn: IsoDate; note?: string; payChannel?: string; confirmFuture?: boolean }
interface UpdateBillInput extends CreateBillInput { id: string }
interface BillListQuery { month?: string; kind?: BillKind; categoryId?: string; creatorId?: string; page?: number; pageSize?: number }
interface BillListResult { items: Bill[]; total: number; page: number; pageSize: number }
interface Principal { userId: string; identityId: string; ledgerIds: string[] }
interface AuthMe { user: UserSummary; ledgerIds: string[] }
interface LogoutResult { logoutUrl: string }
interface ApiResponse<T> { data: T | null; error: { code: ErrorCode; message: string } | null; traceId: string }
interface DateRange { start: IsoDate; end: IsoDate }
interface CompareValue { a: number; b: number; difference: number; higher: HigherSide; percentage: number | null }
interface MonthCompare { monthA: string; monthB: string; kind: BillKind; totals: Record<'income' | 'expense' | 'balance', CompareValue>; categories: Array<{ category: Category; value: CompareValue }> }
interface TrendQuery { granularity: 'day' | 'month' | 'year'; startDate: IsoDate; endDate: IsoDate; kind?: BillKind }
interface TrendPoint { date: string; incomeCents: number; expenseCents: number; balanceCents: number }
interface CategoryStatsQuery { startDate: IsoDate; endDate: IsoDate; kind: BillKind }
interface CategoryStat { category: Category; amountCents: number; percentage: number }
interface MonthCompareQuery { monthA: string; monthB: string; kind: BillKind }
interface PeriodCompareQuery { granularity: 'month' | 'year' }
interface PeriodMetric { current: number; previous: number; difference: number; higher: PeriodHigherSide; percentage: number | null }
interface PeriodCompare { granularity: 'month' | 'year'; currentPeriod: string; previousPeriod: string; currentRange: DateRange; previousRange: DateRange; totals: Record<'income' | 'expense' | 'balance', PeriodMetric> }
interface DashboardSummary { month: string; incomeCents: number; expenseCents: number; balanceCents: number; trend: TrendPoint[]; recentBills: Bill[] }
```

Task 2 创建 `packages/shared/src/db.ts`：

```ts
type SqlValue = string | number | null;
interface SqlStatement { sql: string; params?: SqlValue[] }
interface Database {
  run(sql: string, params?: SqlValue[]): Promise<{ changes: number }>;
  get<T>(sql: string, params?: SqlValue[]): Promise<T | null>;
  all<T>(sql: string, params?: SqlValue[]): Promise<T[]>;
  batch(statements: SqlStatement[]): Promise<unknown[]>;
}
```

Task 3 创建 `apps/worker/src/auth/provider.ts`：

```ts
interface AuthContext { request: Request; env: WorkerEnv; executionCtx: ExecutionContext }
interface AuthProvider {
  getPrincipal(context: AuthContext): Promise<Principal | null>;
  getLogoutUrl(): string;
}
```

---

### Task 1: 工作区、产品外壳、设计 token 与饭团图标

**Files:**
- Create: `package.json`, `tsconfig.json`, `tsconfig.base.json`, `vitest.config.ts`, `playwright.config.ts`, `wrangler.jsonc`, `.gitignore`, `.dev.vars.example`
- Delete: `.gitingore`（现有空文件拼写错误，由 `.gitignore` 替代）
- Create: `apps/web/package.json`, `apps/web/tsconfig.json`, `apps/web/vite.config.ts`
- Create: `apps/worker/package.json`, `apps/worker/tsconfig.json`, `apps/worker/src/index.ts`（占位导出）, `packages/shared/package.json`, `packages/shared/tsconfig.json`
- Create: `packages/shared/src/types.ts`, `packages/shared/src/index.ts`
- Create: `apps/web/src/styles/tokens.css`, `apps/web/src/styles/global.css`
- Create: `apps/web/public/icons/onigiri.svg`, `apps/web/public/manifest.webmanifest`, `scripts/generate-icons.mjs`
- Create: `apps/web/src/main.tsx`, `apps/web/src/App.tsx`, `apps/web/index.html`
- Create: `apps/web/src/pages/DashboardPage.tsx`, `BillsPage.tsx`, `StatsPage.tsx`, `ProfilePage.tsx`（占位页）
- Test: `tests/unit/theme.test.ts`, `tests/unit/icons.test.ts`

**Interfaces:**
- Consumes: 已初始化的 `main` 分支与设计文档第 7.1 节。
- Produces: 第 2–13 任务使用的共享类型、npm scripts、可构建的 Web 外壳、设计 token 与产品图标。

- [ ] **Step 1: 初始化 npm workspaces 与脚本**
  建立 `apps/web`、`apps/worker`、`packages/shared` 及根 TypeScript project references。定义 `dev:web`、`dev:worker`、`dev`、`build`、`typecheck`、`test:unit`、`test:integration`、`test:migration`、`test:backup`、`test:e2e`、`check:bundle`；`dev` 用 concurrently 同时启动 Vite 与 Wrangler，Vite 将 `/api` 代理到 `127.0.0.1:8787`；Python 测试分别使用 unittest discovery。安装 sharp 与 concurrently 作为开发依赖并保留 `package-lock.json`。用 `.gitignore` 忽略 `.DS_Store`、`.superpowers/`、`node_modules/`、`dist/`、`.wrangler/`、`.dev.vars`、`migration/out/`、`backups/` 和测试产物。

- [ ] **Step 2: 写共享类型、token 与图标失败测试**
  `theme.test.ts` 断言亮色 `muted/expense/warning/danger` 对 `bg/surface/surface-alt` 对比度 ≥4.5:1，暗色对应文字对 `bg/surface` ≥4.5:1；`icons.test.ts` 断言五个 PNG 尺寸为 32/192/512/512/180，SVG 含可访问标题，maskable 前景位于中心 80% 安全区。

- [ ] **Step 3: 运行测试确认失败**
  Run: `npm run test:unit -- tests/unit/theme.test.ts tests/unit/icons.test.ts`
  Expected: FAIL，类型/token/图标尚未实现。

- [ ] **Step 4: 实现共享类型与 token**
  按 Shared Interfaces 创建类型；token 值严格使用设计文档第 7.1 节，包括修正后的 `#576B61`、`#A6533C`、`#A9433A`、`#8F5A18`。

- [ ] **Step 5: 实现饭团 SVG 与图标生成**
  绘制圆润三角白米饭、深绿海苔、笑脸和暖绿背景；生成 `favicon-32.png`、`icon-192.png`、`icon-512.png`、`maskable-512.png`、`apple-touch-icon-180.png`。maskable 版本将前景缩放到画布中心 60%，重要内容保持在中心 80% 安全圆内。

- [ ] **Step 6: 创建产品外壳并验证**
  页面标题、manifest 名称和可见 Logo 均为「团子记账」；manifest 设置 `name/short_name=团子记账`、`start_url=/`、`display=standalone`、`lang=zh-CN`、192/512/maskable 图标与亮暗主题色；建立概览、账单、统计、我的四个懒加载路由占位页；创建最小 Vite 配置，确保此时即可构建。运行 `npm run typecheck && npm run build && npm run test:unit`，全部通过。

- [ ] **Step 7: Checkpoint**
  运行 `git diff --check` 与 `git status --short`；不自动提交。

### Task 2: SQLite schema、基础种子与 Database 适配

**Files:**
- Create: `db/migrations/0001_init.sql`, `db/migrations/0002_indexes.sql`
- Create: `packages/shared/src/db.ts`, `apps/worker/src/db/d1.ts`, `apps/worker/src/db/sqlite.ts`, `apps/worker/src/db/migrate.ts`
- Modify: `packages/shared/src/index.ts`
- Create: `tests/integration/helpers.ts`, `tests/fixtures/dev-seed.sql`
- Modify: `package.json`, `wrangler.jsonc`
- Test: `tests/integration/schema.test.ts`

**Interfaces:**
- Consumes: Task 1 的 npm/Vitest 配置。
- Produces: `Database`、`applyMigrations(database: Database): Promise<void>`、`createTestDatabase(): Promise<Database>`、`seedTwoMemberLedger(database: Database): Promise<{ ledgerId: string; userAId: string; userBId: string }>`。
- 固定 ID：账本 `00000000-0000-4000-8000-000000000001`，支出「其他」`00000000-0000-4000-8000-000000000002`，收入「其他」`00000000-0000-4000-8000-000000000003`；测试用户 A/B 为 `00000000-0000-4000-8000-000000000010/011`，旧 ID 为 `10001/10002`，Access subject 为 `one@example.test/two@example.test`。

- [ ] **Step 1: 写 schema 与测试夹具失败测试**
  `schema.test.ts` 断言外键开启、`amount_cents=0` 与非整数金额被拒绝、超出 64 位整数被拒绝、非法 kind 被拒绝、同方向重复 `name_key` 被拒绝、不同方向允许同名、两个系统「其他」存在且 `is_system=1`、重复执行迁移不重复播种。

- [ ] **Step 2: 运行测试确认失败**
  Run: `npm run test:integration -- tests/integration/schema.test.ts`
  Expected: FAIL，迁移或表不存在。

- [ ] **Step 3: 实现迁移 SQL**
  创建 `ledgers`、`users`、`user_identities`、`ledger_members`、`categories`、`bills`、`migration_runs`；使用文本主键、整数分、日期字符串和 `CHECK` 约束。播种固定账本与两个固定 UUID 的系统「其他」；各业务表 `legacy_id` 允许空且表内唯一，DDL 与种子支持幂等重跑。

- [ ] **Step 4: 实现 Database 适配、迁移执行器与集成夹具**
  D1 适配直接映射 `run/get/all/batch`；better-sqlite3 适配开启外键并将 `batch` 包在单一事务中；`applyMigrations` 按文件名顺序执行幂等 SQL，不把 schema 版本混入数据导入用的 `migration_runs`。`seedTwoMemberLedger` 与 `dev-seed.sql` 写入相同的两位测试用户、Access 身份与共享成员关系。Wrangler 配置 `migrations_dir=db/migrations`，根脚本定义 `db:migrate:local`、`db:migrate:remote`、`db:seed:local`。

- [ ] **Step 5: 验证外键、索引与迁移幂等**
  运行 schema 测试；执行 `PRAGMA foreign_key_check` 返回空；验证账单、分类、成员和迁移记录索引存在。

- [ ] **Step 6: Checkpoint**
  运行 `git diff --check`；不自动提交。

### Task 3: Hono HTTP 框架、traceId 与认证适配

**Files:**
- Modify: `apps/worker/src/index.ts`
- Create: `apps/worker/src/env.ts`
- Create: `apps/worker/src/http/trace.ts`, `apps/worker/src/http/errors.ts`, `apps/worker/src/http/origin.ts`, `apps/worker/src/http/validate.ts`, `apps/worker/src/http/app.ts`
- Create: `apps/worker/src/auth/provider.ts`, `apps/worker/src/auth/access.ts`, `apps/worker/src/auth/dev.ts`, `apps/worker/src/auth/service.ts`
- Create: `apps/worker/src/routes/auth.ts`
- Test: `tests/integration/http-auth.test.ts`

**Interfaces:**
- Consumes: `Database`、`Principal`、`ApiResponse<T>`、Task 2 测试夹具。
- Produces: `createApp(deps: { database: Database; auth: AuthProvider; env: WorkerEnv }): Hono`、`createAccessAuth(database: Database): AuthProvider`、`createDevAuth(database: Database): AuthProvider`、`requirePrincipal(c: Context): Promise<Principal>`、`HttpError`。
- `WorkerEnv` 定义为 `{ DB: D1Database; ASSETS: Fetcher; ENVIRONMENT: 'local' | 'production'; DEV_USER_LEGACY_ID: string }`；Hono 变量为 `{ principal: Principal; traceId: string }`。
- `GET /api/auth/me` 返回 `AuthMe`；`POST /api/auth/logout` 返回 `LogoutResult`。Access 的登出地址为 `/cdn-cgi/access/logout`，开发实现返回 `/`。

- [ ] **Step 1: 写 HTTP/认证失败测试**
  断言缺少 `X-Request-Id` 时生成 UUID；非法请求头被替换；PUT/PATCH/DELETE 返回 405；未认证返回 401；已认证但身份未映射或用户被禁用返回 403；生产环境使用开发身份返回 403；跨源 POST 返回 403；两位测试身份均能取得同一账本。

- [ ] **Step 2: 运行测试确认失败**
  Run: `npm run test:integration -- tests/integration/http-auth.test.ts`
  Expected: FAIL，应用尚未实现。

- [ ] **Step 3: 实现统一 HTTP 中间件**
  使用 Hono 扩展统一包装响应；错误码使用枚举；记录 JSON 日志 `{traceId, method, path, status, durationMs}`，不记录 Cookie、令牌或请求体。`HttpError` 携带 `status` 与 `code`，统一映射为 `ApiResponse` 和 `X-Trace-Id`。

- [ ] **Step 4: 实现认证适配与路由**
  Access 实现只从 `ctx.access.getIdentity()` 取身份，规范化邮箱后联接 `user_identities`、用户与成员关系并拒绝禁用用户；开发实现仅在 `ENVIRONMENT=local` 读取 `X-Dev-User-Legacy-Id`，缺省时使用 `DEV_USER_LEGACY_ID`。实现 auth/me 与 auth/logout，后者返回 `getLogoutUrl()`。

- [ ] **Step 5: 验证方法与 Origin 守卫**
  只允许 GET/POST；POST 校验 `application/json`、32KB 上限和同源 Origin；Worker 入口按环境选择认证实现，非 API 请求回退到静态资源。运行 HTTP/auth 测试与 typecheck，Expected: PASS。

- [ ] **Step 6: Checkpoint**
  运行 `git diff --check`；不自动提交。

### Task 4: 账单类型管理

**Files:**
- Create: `packages/shared/src/schemas.ts`, `apps/worker/src/repositories/categories.ts`, `apps/worker/src/services/categories.ts`, `apps/worker/src/routes/categories.ts`
- Modify: `packages/shared/src/index.ts`, `apps/worker/src/http/app.ts`
- Test: `tests/integration/categories.test.ts`

**Interfaces:**
- Consumes: `Database`、`Principal`、`Category`、`CategoryInput`、`BillKind`。
- Produces: `CategoryService.list(principal, kind?: BillKind, includeInactive?: boolean): Promise<Category[]>`、`create(principal, input): Promise<Category>`、`update(principal, id, input): Promise<Category>`、`setActive(principal, id, isActive): Promise<Category>`、`remove(principal, id): Promise<{ movedBillCount: number }>`、`CATEGORY_COLOR_KEYS`、`CATEGORY_ICON_KEYS`。
- 端点：`GET /api/categories/list`；`POST /api/categories/create` 接收 `CategoryInput`；update 接收 `CategoryInput & { id: string }`；set-active 接收 `{ id: string; isActive: boolean }`；delete 接收 `{ id: string }`。
- `CATEGORY_COLOR_KEYS = ['sage','teal','blue','amber','terracotta','plum','rose','slate'] as const`；`CATEGORY_ICON_KEYS = ['utensils','home','transport','shopping','gift','salary','coffee','more'] as const`；`sortOrder` 缺省为同方向最大值加 1。

- [ ] **Step 1: 写类型业务失败测试**
  断言名称去首尾空格、合并重复空格后同方向重复返回 409；空名、超过 32 字、非法色板/图标或 `sortOrder` 超出 0–9999 返回 400；类型创建后不可改变 kind；停用类型仍可查询但不可新增账单；删除未使用类型成功；删除已使用类型将账单改为同方向「其他」并返回影响数量；系统「其他」不可改名、停用或删除；模拟第二条 UPDATE 失败时整个 `batch` 回滚。

- [ ] **Step 2: 运行测试确认失败**
  Run: `npm run test:integration -- tests/integration/categories.test.ts`
  Expected: FAIL，类型服务尚未实现。

- [ ] **Step 3: 实现 repository 与 service**
  repository 只做参数化 SQL，列表通过一次聚合同时返回 `billCount`；service 校验账本、kind、`name_key`、系统类型和使用数量，更新时要求 kind 与原值一致。删除已使用类型时在同一个原子 `batch` 中先迁移账单再删除类型。

- [ ] **Step 4: 实现路由**
  挂载五个 `/api/categories/*` 端点；不需要分页，返回当前账本全部类型并按 `sort_order`、`name` 排序。handler 使用 shared Zod schema 校验，service 再次校验业务归属。

- [ ] **Step 5: 验证测试与错误码**
  Run: `npm run test:integration -- tests/integration/categories.test.ts`
  Expected: PASS，包含事务回滚与影响数量用例。

- [ ] **Step 6: Checkpoint**
  运行 `git diff --check`；不自动提交。

### Task 5: 账单新增、查看、编辑与删除

**Files:**
- Modify: `packages/shared/src/schemas.ts`, `packages/shared/src/index.ts`
- Create: `packages/shared/src/validation.ts`
- Create: `apps/worker/src/repositories/bills.ts`, `apps/worker/src/services/bills.ts`, `apps/worker/src/routes/bills.ts`
- Modify: `apps/worker/src/http/app.ts`
- Test: `tests/integration/bills.test.ts`

**Interfaces:**
- Consumes: `Database`、`Principal`、`Bill`、`CreateBillInput`、`UpdateBillInput`、`BillListQuery`、`BillListResult`。
- Produces: `BillService.list(principal, query?: BillListQuery): Promise<BillListResult>`、`create(principal, input: CreateBillInput): Promise<Bill>`、`update(principal, input: UpdateBillInput): Promise<Bill>`、`remove(principal, id: string): Promise<void>`；`parseAmountToCents(amount: string): number`、`isIsoDate(value: string): boolean`、`todayInShanghai(): IsoDate`。
- `GET /api/bills` 查询参数为 `month/kind/category_id/creator_id/page/page_size`，handler 映射为 `BillListQuery`；create/update 接收对应 shared 输入，delete 接收 `{ id: string }`。

- [ ] **Step 1: 写账单失败测试**
  断言 `0`、负数、三位小数、科学计数法、`.5`、非法日期、备注超过 255 字或渠道超过 10 字返回 400；停用或反向分类返回 409；未来日期需要显式 `confirmFuture=true`；创建人取 Principal；列表支持月份/方向/分类/创建人和分页；19 位旧 ID 按文本返回；删除不存在返回 404。

- [ ] **Step 2: 运行测试确认失败**
  Run: `npm run test:integration -- tests/integration/bills.test.ts`
  Expected: FAIL，账单服务尚未实现。

- [ ] **Step 3: 实现金额与日期校验**
  金额接受 `^\d{1,9}(?:\.\d{1,2})?$` 且转换后大于 0，用字符串拆分转整数分，禁止浮点运算；日期校验真实 Gregorian 日期与 `YYYY-MM-DD`，未来日期按 `Asia/Shanghai` 判断。前端与服务端复用，服务端不信任客户端金额。

- [ ] **Step 4: 实现 repository、service 与路由**
  列表默认日期倒序，未传月份时跨月查询；`page` 默认 1、`page_size` 默认 20 且范围 1–100；更新校验原账单属于当前账本且分类仍有效；删除为物理删除。空备注/渠道存 `null`，时间戳使用 UTC ISO 8601，新账单 `source='manual'`。

- [ ] **Step 5: 验证测试**
  Run: `npm run test:integration -- tests/integration/bills.test.ts`
  Expected: PASS。

- [ ] **Step 6: Checkpoint**
  运行 `git diff --check`；不自动提交。

### Task 6: 趋势、分类占比、环比同比与手动月份对比

**Files:**
- Create: `apps/worker/src/repositories/stats.ts`, `apps/worker/src/services/stats.ts`, `apps/worker/src/routes/stats.ts`, `apps/worker/src/services/dashboard.ts`, `apps/worker/src/routes/dashboard.ts`
- Modify: `apps/worker/src/http/app.ts`
- Test: `tests/integration/stats.test.ts`

**Interfaces:**
- Consumes: `Database`、`Principal`、`MonthCompare`、`CompareValue`、`TrendQuery`、`CategoryStatsQuery`、`MonthCompareQuery`、`PeriodCompareQuery`。
- Produces: `StatsService.trend(principal, query: TrendQuery): Promise<TrendPoint[]>`、`categories(principal, query: CategoryStatsQuery): Promise<CategoryStat[]>`、`compare(principal, query: MonthCompareQuery): Promise<MonthCompare>`、`periodCompare(principal, query: PeriodCompareQuery): Promise<PeriodCompare>`、`DashboardService.get(principal, month: string): Promise<DashboardSummary>`。
- 端点：`GET /api/dashboard?month=YYYY-MM`；trend 使用 `start_date/end_date/granularity/kind`；categories 使用 `start_date/end_date/kind`；compare 使用 `month_a/month_b/kind`；period-compare 使用 `granularity=month|year`。`currentPeriod/previousPeriod` 在月度为 `YYYY-MM`、年度为 `YYYY`。

- [ ] **Step 1: 写统计失败测试与固定 fixture**
  A 月收入 10000、支出 3000，B 月收入 12000、支出 2500；餐饮 A=1500、B=500，工资 A=10000、B=12000。断言餐饮 `higher=a`、工资 `higher=b`、`difference=a-b`、百分比以 B 为基期；分类按金额降序，占比合计 100% ±0.01。

- [ ] **Step 2: 补充边界与期间口径失败测试**
  断言 B=0 时 `percentage=null` 且 `higher=a`；相同月份返回 400；当前月未结束时上月只统计到同日，日期超出上月最后一天时取月末；年度同比使用相同月日范围并处理闰日；趋势缺失桶补零；无数据返回空分类与零总额。

- [ ] **Step 3: 运行测试确认失败**
  Run: `npm run test:integration -- tests/integration/stats.test.ts`
  Expected: FAIL，统计服务尚未实现。

- [ ] **Step 4: 实现 SQL 聚合与 service**
  日/月/年使用 `substr(occurred_on, ...)` 分组，每次查询均由数据库聚合；手动对比固定使用两个完整自然月，计算 `difference=a-b`、`higher`，`percentage = b === 0 ? null : round((a-b)/b*100, 2)`。环比/同比按 `Asia/Shanghai` 当前日期生成同口径区间。

- [ ] **Step 5: 实现概览与统计路由**
  挂载 dashboard 与四个 stats 端点；月份、日期和 granularity 白名单校验，所有区间限制在 5 年内。概览返回本月收入/支出/结余、最近 7 天趋势与最近 5 笔账单。

- [ ] **Step 6: 验证测试**
  Run: `npm run test:integration -- tests/integration/stats.test.ts`
  Expected: PASS。

- [ ] **Step 7: Checkpoint**
  运行 `git diff --check`；不自动提交。

### Task 7: MySQL dump 保守迁移与真实数据核验

**Files:**
- Create: `scripts/migration/import_mysql_dump.py`, `scripts/migration/normalize.py`, `scripts/migration/report.py`, `scripts/migration/apply.py`
- Create: `tests/fixtures/mysql_dump_min.sql`, `tests/migration/test_import.py`
- Create: `docs/migration.md`
- Modify: `package.json`

**Interfaces:**
- Consumes: `db/migrations/*.sql`、设计文档第 8 节基线。
- Produces: `migration/out/report.json`、`issues.csv`、`normalized.json`、`import.sql` 与 500 条一批的 `batches/*.sql`。
- CLI：`--input PATH --output-dir DIR [--reference-date YYYY-MM-DD] [--apply-sqlite PATH | --apply-d1 DATABASE] [--confirm PRODUCTION]`；基准日默认 `Asia/Shanghai` 今天，两种 apply 互斥，未指定时只 dry-run。D1 apply 顺序调用 Wrangler，不并发写批次，且必须同时提供 `--confirm PRODUCTION`。

- [ ] **Step 1: 写迁移失败测试**
  fixture 包含带逗号/单引号/反斜杠备注、19 位 ID、回收站、未来日期、重复 excess、占位备注、停用类型、规范化后重名分类和反向无效引用。断言有效记录全保留、旧 ID 为字符串、金额精确到分、重名分类合并后账单重映射、反向引用归入同方向「其他」、问题分类完整；未知创建人或非法金额/日期在写入前失败。

- [ ] **Step 2: 运行测试确认失败**
  Run: `npm run test:migration`
  Expected: FAIL，迁移脚本尚未实现。

- [ ] **Step 3: 实现解析与规范化**
  用 SQLite `:memory:` 执行 INSERT，staging 表所有列声明为 `TEXT`，确保 19 位 ID 与十进制金额在解析阶段不损失精度；只读四张目标表，`dq_couple` 映射固定共享账本，`recycled=1` 排除并报告。实现 `amount_type` 映射、Decimal 转分、分类名/备注/颜色清洗、默认「其他」复用、创建人映射和 UTC 时间转换；旧 `DATETIME` 按 `+08:00` 处理，旧分类 `deleted` 反转为 `is_active`，备注仅将 `-`、`--`、`无`、`测试`、`as`、`zx` 精确值转空。旧密码、盐、手机号、邮箱等敏感字段不进入规范化输出。分类规范化后同方向重名合并，至少一个源分类启用时保留启用，排序取最小值，并在报告中记录旧 ID 映射；账单的分类引用缺失、方向相反或账本不一致时，保留账单并归入同方向「其他」，同时写入问题报告。

- [ ] **Step 4: 实现报告、SQL 生成与幂等应用**
  记录源 SHA-256；重复组合为 `cid,type,amount_type,amount,date,detail,pay_channel,creator`；问题 CSV 列为 `issue_type,table,legacy_id,field,value,action`。ID 使用 `uuid5(NAMESPACE_URL, 'tuanzi-ledger:<table>:<legacy_id>')`。apply 先校验目标库，存在非本迁移业务账单时中止，已有 `legacy_id` 必须逐字段一致；每批 500 条，失败保留已完成批次与错误详情，成功后核对数量、金额、外键、分类方向和用户映射，再写完成状态的 `migration_runs`。根脚本定义 `migrate:dry-run`、`migrate:apply:sqlite`、`migrate:apply:d1`。

- [ ] **Step 5: 运行迁移测试确认通过**
  Run: `npm run test:migration`
  Expected: PASS，包含失败后重跑不重复与同 ID 不同内容拒绝用例。

- [ ] **Step 6: 对真实 dump 执行 dry-run**
  Run: `npm run migrate:dry-run -- --input '/Users/dq/Desktop/dq环境/dq_paradise.sql' --output-dir migration/out`
  Expected: 3,233 总账单、3,064 有效、2,996 支出、68 收入，金额与设计基线一致；报告包含重复、按基准日判断的未来日期、占位备注、回收站和分类作用域问题。

- [ ] **Step 7: 应用到隔离 SQLite 并核验**
  Run: `npm run migrate:apply:sqlite -- --input '/Users/dq/Desktop/dq环境/dq_paradise.sql' --output-dir migration/out --apply-sqlite migration/out/tuanzi-migration-test.sqlite3`
  Expected: 外键检查为空，数量与金额一致；再次执行同一命令不增加账单，同 ID 不同内容测试被拒绝。

- [ ] **Step 8: 编写迁移说明并 Checkpoint**
  `docs/migration.md` 记录 dry-run、SQLite/D1 apply 命令、字段映射、清洗规则、基线、幂等与报告字段；`migration/out/` 不提交。运行 `git diff --check`，不自动提交。

### Task 8: JSON 备份、D1/SQLite 导出与命令行恢复

**Files:**
- Create: `apps/worker/src/services/backup.ts`, `apps/worker/src/routes/backup.ts`
- Modify: `apps/worker/src/http/app.ts`
- Create: `scripts/backup/restore_json.py`, `scripts/backup/export_sqlite.py`
- Modify: `package.json`
- Test: `tests/integration/backup.test.ts`, `tests/backup/test_restore.py`

**Interfaces:**
- Consumes: `Database`、schema 版本 `1`。
- Produces: `BackupService.export(principal): Promise<BackupPayload>` 与 `GET /api/backup` 统一响应；恢复 CLI `--input PATH (--output-sqlite PATH | --output-sql PATH)`，两个输出参数必须且只能提供一个。
- `BackupPayload` 包含 `schemaVersion`、`exportedAt`、`ledger`、`members`、`categories`、`bills`、`identities`；账单使用原始表字段，分类不包含运行时 `billCount`，身份仅含 `provider/subject/userId`。

- [ ] **Step 1: 写备份失败测试**
  断言包含 ledger、members、categories、bills、user_identities 与 schemaVersion；不包含 session、Cookie、Access 令牌；恢复脚本拒绝覆盖已存在文件；非法 JSON、结构错误或版本不兼容时失败快速；`--output-sqlite` 与 `--output-sql` 均可恢复且外键检查通过。

- [ ] **Step 2: 运行测试确认失败**
  Run: `npm run test:integration -- tests/integration/backup.test.ts && npm run test:backup`
  Expected: FAIL，备份端点与恢复脚本尚未实现。

- [ ] **Step 3: 实现备份端点与恢复脚本**
  备份 service 仅查询当前账本，使用有界并发读取五类数据；前端后续将 `data` 下载为 JSON。恢复脚本先创建新 SQLite、应用迁移、按依赖顺序写入并运行外键、金额与分类方向校验。

- [ ] **Step 4: 实现导出命令**
  根脚本 `backup:export:d1` 调用 `wrangler d1 export`；`backup:export:sqlite` 调用 `export_sqlite.py --input PATH --output PATH`，使用 Python `sqlite3` backup API；`backup:restore` 调用 `restore_json.py`；输出目录默认 `backups/`。

- [ ] **Step 5: 验证测试**
  Run: `npm run test:integration -- tests/integration/backup.test.ts && npm run test:backup`
  Expected: PASS。

- [ ] **Step 6: Checkpoint**
  运行 `git diff --check`；不自动提交。

### Task 9: Web 设计系统、API 客户端与应用布局

**Files:**
- Modify: `apps/web/vite.config.ts`, `apps/web/src/App.tsx`, `apps/web/index.html`, `playwright.config.ts`
- Create: `tests/e2e/setup.ts`
- Create: `apps/web/src/lib/api.ts`, `apps/web/src/lib/query.ts`, `apps/web/src/lib/auth.tsx`, `apps/web/src/lib/theme.tsx`, `apps/web/src/lib/offline.ts`
- Create: `apps/web/src/components/layout/AppShell.tsx`, `BottomNav.tsx`, `SideNav.tsx`, `AddButton.tsx`
- Create: `apps/web/src/components/ui/Button.tsx`, `Dialog.tsx`, `Field.tsx`, `Toast.tsx`, `EmptyState.tsx`, `ErrorState.tsx`, `Skeleton.tsx`
- Test: `tests/unit/web/api.test.ts`, `tests/unit/web/dialog.test.tsx`

**Interfaces:**
- Consumes: Shared API 类型、Task 1 token、Task 3 API。
- Produces: `AppShell`、`AuthProvider`/`useAuth()`、`useTheme()`、`useOnlineStatus()`、`apiClient`、`createQueryKeys(userId)`、UI primitives。
- `apiClient.get<T>(path, query?: QueryParams, signal?: AbortSignal)` 与 `post<T>(path, body: unknown, signal?: AbortSignal)` 返回解包后的 `T`，失败抛出 `ApiError { code, status, traceId }`；`QueryParams` 值为 `string | number | boolean | undefined`。
- `useAuth()` 返回 `{ user: UserSummary | null; ledgerIds: string[]; loading: boolean; logout: () => Promise<void> }`；`useTheme()` 返回 `{ preference: ThemePreference; resolvedTheme: 'light' | 'dark'; setPreference: (value: ThemePreference) => void }`。
- `createQueryKeys(userId)` 返回 `auth`、`bills(query)`、`dashboard(month)`、`categories(kind?, includeInactive?)`、`stats(resource, query)`，所有 key 首段均包含 `userId`。

- [ ] **Step 1: 写 API、认证与弹层失败测试**
  断言非 2xx 解析统一错误并显示 traceId；401 清空 Query Cache 并触发重新认证；查询参数正确编码；弹层 ESC 关闭、Tab 焦点不逃逸、关闭后焦点回归；Toast 使用 `aria-live`；主题首屏脚本先于样式设置 `data-theme`。

- [ ] **Step 2: 运行测试确认失败**
  Run: `npm run test:unit -- tests/unit/web`
  Expected: FAIL，Web 基础设施尚未实现。

- [ ] **Step 3: 实现 API/Query/认证/主题**
  TanStack Query 默认 staleTime 30s，GET 失败重试一次，mutation 不自动重试；写操作成功后失效当前用户的 bills/dashboard/stats/categories。`apiClient` 所有请求使用 `credentials='same-origin'`，POST 使用 `cache='no-store'`。`AuthProvider` 加载 auth/me 并提供登出。主题支持 system/light/dark，使用 `localStorage` 键 `tuanzi.theme.v1` 并监听系统主题；`index.html` 内联首屏脚本避免闪烁。离线状态通过 `navigator.onLine` 与事件更新。

- [ ] **Step 4: 实现布局与 UI primitives**
  手机四项底部导航与 44px 悬浮记账按钮；桌面 232px 侧栏、内容最大 1184px；所有弹层使用原生 `<dialog>` 并管理焦点；加载、空、错、成功、删除确认组件统一。组件使用同名 CSS Module，触控目标不小于 44px。Playwright global setup 先运行 local 迁移与 dev seed，webServer 使用根 `dev` 脚本；因共享 local D1，设置 `workers=1` 且 `fullyParallel=false`。

- [ ] **Step 5: 验证构建与组件测试**
  Run: `npm run test:unit -- tests/unit/web && npm run typecheck && npm run build`
  Expected: PASS。

- [ ] **Step 6: Checkpoint**
  运行 `git diff --check`；不自动提交。

### Task 10: 概览与账单页面

**Files:**
- Modify: `apps/web/src/pages/DashboardPage.tsx`, `apps/web/src/pages/BillsPage.tsx`
- Create: `apps/web/src/features/dashboard/api.ts`, `apps/web/src/features/dashboard/hooks.ts`
- Create: `apps/web/src/features/bills/api.ts`, `apps/web/src/features/bills/hooks.ts`
- Create: `apps/web/src/components/bills/BillForm.tsx`, `BillDetail.tsx`, `BillList.tsx`, `BillFilters.tsx`
- Create: `apps/web/src/components/charts/TrendChart.tsx`
- Test: `tests/e2e/bills.spec.ts`

**Interfaces:**
- Consumes: `apiClient`、`createQueryKeys`、`AppShell`、Task 5/6 API、`Bill` 类型。
- Produces: 可操作的概览与账单流程；hooks 统一处理加载、错误重试、空状态与 mutation 后的缓存失效。

- [ ] **Step 1: 写失败 E2E**
  在 390px 视口断言可新增支出/收入、列表显示创建人、编辑后金额更新、删除确认后消失；概览显示本月收入/支出/结余与近 7 天趋势；空列表显示空状态；离线时保存被禁用且不产生请求；支付渠道在下次记账时默认沿用上次选择。

- [ ] **Step 2: 运行测试确认失败**
  Run: `npm run test:e2e -- tests/e2e/bills.spec.ts`
  Expected: FAIL，页面尚未实现。

- [ ] **Step 3: 实现概览**
  月份切换、三张核心指标卡、SVG 趋势图、最近账单；图表使用 `role=img` 与文本摘要，尊重 reduced-motion；无数据显示空状态而非示例数据。

- [ ] **Step 4: 实现账单列表与表单**
  筛选、分页与详情弹层；表单包含方向、金额、分类、日期、备注、支付渠道；金额使用 `inputmode=decimal`；切换方向清空不兼容分类；未来日期二次确认；保存按钮固定底部并避开安全区。支付渠道保存在 `localStorage` 键 `tuanzi.payChannel.v1`。

- [ ] **Step 5: 运行 E2E**
  Run: `npm run test:e2e -- tests/e2e/bills.spec.ts`
  Expected: PASS。

- [ ] **Step 6: Checkpoint**
  运行 `git diff --check`；不自动提交。

### Task 11: 类型管理页面

**Files:**
- Modify: `apps/web/src/App.tsx`, `apps/web/src/pages/BillsPage.tsx`
- Create: `apps/web/src/pages/CategoriesPage.tsx`, `apps/web/src/features/categories/api.ts`, `apps/web/src/features/categories/hooks.ts`
- Create: `apps/web/src/components/categories/CategoryForm.tsx`, `CategoryCard.tsx`, `CategoryIcon.tsx`, `DeleteCategoryDialog.tsx`
- Test: `tests/e2e/categories.spec.ts`

**Interfaces:**
- Consumes: Task 4 API、UI primitives、`Category`、`createQueryKeys`。
- Produces: `/categories` 懒加载路由与收入/支出分区的新增、编辑、停用和删除流程。
- 消费 Task 4 的 `CATEGORY_COLOR_KEYS` 与 `CATEGORY_ICON_KEYS`，由 `CategoryIcon` 将图标键映射为原创线性 SVG。

- [ ] **Step 1: 写失败 E2E**
  断言同方向重名显示字段错误；可切换收入/支出与停用类型；删除已使用类型时显示 `billCount` 影响数量，确认后原账单显示同方向「其他」；系统「其他」无删除/停用按钮；手机端可从账单页进入类型管理。

- [ ] **Step 2: 运行测试确认失败**
  Run: `npm run test:e2e -- tests/e2e/categories.spec.ts`
  Expected: FAIL，类型页面尚未实现。

- [ ] **Step 3: 实现类型页面**
  使用分类卡片而非后台表格；颜色只从八色色板选择，图标从固定线性图标集选择；编辑时禁用收支方向，停用后历史账单仍显示原类型。新增、编辑、停用和删除成功后失效 categories、bills 与 stats 查询。

- [ ] **Step 4: 运行 E2E**
  Run: `npm run test:e2e -- tests/e2e/categories.spec.ts`
  Expected: PASS。

- [ ] **Step 5: Checkpoint**
  运行 `git diff --check`；不自动提交。

### Task 12: 统计与手动月份对比页面

**Files:**
- Modify: `apps/web/src/pages/StatsPage.tsx`
- Create: `apps/web/src/features/stats/api.ts`, `apps/web/src/features/stats/hooks.ts`
- Create: `apps/web/src/components/stats/MonthCompare.tsx`, `CategoryDonut.tsx`, `PeriodCompare.tsx`
- Test: `tests/e2e/stats.spec.ts`

**Interfaces:**
- Consumes: Task 6 API、`MonthCompare`、`CompareValue`、`createQueryKeys`、SVG 图表规范。
- Produces: 趋势、占比、环比/同比和任意月份对比界面。

- [ ] **Step 1: 写失败 E2E**
  默认月份为本月/上月；可改为任意两个自然月并交换；同月显示错误；总额与分类均显示 A/B 金额和差额；餐饮 A 较大时 A 列有 `data-highlighted=true`，工资 B 较大时 B 列高亮；相同金额无高亮；基期为 0 显示「新增」；日/月/年趋势与月度/年度对比均可切换。

- [ ] **Step 2: 运行测试确认失败**
  Run: `npm run test:e2e -- tests/e2e/stats.spec.ts`
  Expected: FAIL，统计页面尚未实现。

- [ ] **Step 3: 实现统计页面**
  日/月/年切换、分类环图与图例、月度/年度对比卡；手机端分类按差额绝对值排序；环图展示前 5 类并合并「其余分类」，同时提供文本列表；所有图表提供文本摘要且不依赖 hover。

- [ ] **Step 4: 实现高亮与动效**
  高亮使用对应方向色系的浅背景、加粗和箭头；不超过 220ms；`prefers-reduced-motion` 时关闭动画。月份输入使用 `type=month`，默认值按 `Asia/Shanghai` 生成本月与上月。

- [ ] **Step 5: 运行 E2E 与窄屏检查**
  Run: `npm run test:e2e -- tests/e2e/stats.spec.ts`
  Expected: PASS，320/390px 无横向滚动。

- [ ] **Step 6: Checkpoint**
  运行 `git diff --check`；不自动提交。

### Task 13: PWA、离线只读、主题与我的页面

**Files:**
- Create: `apps/web/src/sw.ts`, `apps/web/src/lib/cacheScope.ts`
- Modify: `apps/web/vite.config.ts`, `apps/web/src/main.tsx`, `apps/web/src/lib/api.ts`, `apps/web/src/lib/auth.tsx`
- Modify: `apps/web/public/manifest.webmanifest`, `apps/web/src/pages/ProfilePage.tsx`
- Test: `tests/e2e/pwa-offline.spec.ts`, `tests/e2e/theme.spec.ts`

**Interfaces:**
- Consumes: Task 8 备份端点、Task 3 登出、Task 1 图标、Task 9 主题与认证。
- Produces: 可安装 PWA、按用户隔离的只读快照和我的页面；`setCacheScope(userId, profile)`、`getCacheScope()`、`clearCurrentUserCache()`、`getLastSnapshotAt()`。

- [ ] **Step 1: 写失败离线/主题 E2E**
  在线访问后断网刷新仍显示外壳与最近账单及快照时间；离线 POST 不发送、恢复联网后也不重放；登出后缓存清空；切换用户后无法读到旧用户快照；主题刷新后保持且无闪烁；manifest 与 Service Worker 就绪；备份可下载为合法 JSON 且不进入离线缓存。

- [ ] **Step 2: 运行测试确认失败**
  Run: `npm run test:e2e -- tests/e2e/pwa-offline.spec.ts tests/e2e/theme.spec.ts`
  Expected: FAIL，Service Worker 与我的页面尚未实现。

- [ ] **Step 3: 实现 manifest 与 injectManifest Service Worker**
  Service Worker 按构建哈希更新并预缓存应用外壳；静态资源 cache-first；仅对 dashboard/bills/stats/categories 的成功 GET 做 network-first，缓存键包含用户 ID 与完整查询串。离线 GET 返回最近快照并设置 `X-Tuanzi-Snapshot-At`；离线 POST 返回 503 统一 `OFFLINE` 错误，不注册 Background Sync。IndexedDB 保存当前用户与 auth/me 快照，供离线启动使用。

- [ ] **Step 4: 实现我的页面与缓存清理**
  显示当前用户与共享账本、主题三选项、JSON 备份下载、迁移说明入口和登出；备份前提示敏感数据。登出在 `finally` 中清 Cache Storage、IndexedDB、Query Cache，再跳转 Access 登出地址；401 同样清当前用户缓存。PWA 新版本通过 Toast 提示，由用户确认后刷新。

- [ ] **Step 5: 运行 E2E**
  Run: `npm run test:e2e -- tests/e2e/pwa-offline.spec.ts tests/e2e/theme.spec.ts`
  Expected: PASS。

- [ ] **Step 6: Checkpoint**
  运行 `git diff --check`；不自动提交。

### Task 14: 全量验证、性能、部署文档与交付

**Files:**
- Create: `docs/deployment.md`, `docs/design-system.md`, `docs/acceptance.md`
- Create: `scripts/check-bundle.mjs`, `scripts/seed-identities.mjs`
- Modify: `wrangler.jsonc`, `package.json`

**Interfaces:**
- Consumes: 第 1–13 任务全部产物。
- Produces: 可部署项目、D1 本地烟测、脱敏迁移结果说明与验收记录。
- identity CLI：`node scripts/seed-identities.mjs --database NAME --identity LEGACY_ID=EMAIL [--identity LEGACY_ID=EMAIL ...] [--remote] [--confirm PRODUCTION]`；必须恰好两位不同用户，远程写入必须同时提供 `--remote --confirm PRODUCTION`。

- [ ] **Step 1: 运行全量校验**
  Run: `npm run typecheck && npm run test:unit && npm run test:integration && npm run test:migration && npm run test:backup && npm run test:e2e && npm run build`
  Expected: 全部通过，无跳过测试。

- [ ] **Step 2: 验证包体与移动端性能**
  运行 `npm run check:bundle`，按 Vite manifest 递归统计首屏入口 gzip ≤200KB。安装 Lighthouse 开发依赖，执行 `npm run build && npm run dev:worker` 后运行 `npx lighthouse http://127.0.0.1:8787 --only-categories=performance --form-factor=mobile --throttling-method=simulate --output=html --output-path=test-results/lighthouse.html`；要求性能 ≥90、LCP ≤2.5s、CLS ≤0.1。不达标时拆分懒加载入口或移除重复依赖，并重新运行同一命令。

- [ ] **Step 3: 执行 D1 本地烟测**
  依次运行 `npm run db:migrate:local`、`npm run db:seed:local`、`npm run dev:worker`，验证两位开发身份、账单创建、统计和类型删除。用 `npm run backup:export:d1 -- tuanzi-ledger --local --output backups/tuanzi-local.sql` 导出，导入独立 SQLite 后核对行数与 `PRAGMA foreign_key_check`。

- [ ] **Step 4: 完成部署与交付文档**
  `docs/deployment.md` 覆盖 D1 创建、local/remote 迁移、Access 双邮箱与 7 天会话、identity seed、build/deploy、PWA 安装与离线限制、备份与回滚；根脚本定义 `seed:identities`。`docs/design-system.md` 记录最终 token 与饭团图标；`docs/acceptance.md` 记录功能、UI、数据验收结果；`docs/migration.md` 附脱敏基线而不提交含个人信息的 row-level 报告。

- [ ] **Step 5: 浏览器与代码质量复核**
  在 320/375/390px 与桌面宽度检查关键流程、亮暗主题、空错状态、键盘焦点和横向溢出；执行一次完整代码审查，修复高优先级正确性与安全问题，并重跑受影响测试。

- [ ] **Step 6: 最终 Checkpoint**
  运行 `git diff --check && git status --short`；汇总验证证据与未部署项；未经用户明确要求不提交、不部署生产账号。
