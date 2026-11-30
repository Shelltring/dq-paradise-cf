# 团子记账存量数据迁移

## 1. 安全边界

- 输入是 MySQL dump，不是 SQLite 文件；只读取 `dq_couple`、`dq_user`、`dq_bill_type`、`dq_bill`。
- 默认只执行 dry-run。只有显式传入 `--apply-sqlite` 或 `--apply-d1` 才写入目标。
- D1 是远程生产写入，必须同时提供 `--apply-d1 DATABASE --confirm PRODUCTION`。
- 旧密码、盐、手机号、邮箱、头像和用户日志不进入规范化输出；登录身份在部署时另行配置。
- `migration/out/` 已加入 `.gitignore`。其中 `normalized.json`、SQL 和问题报告包含个人财务数据，不得公开分享或提交。

## 2. 执行命令

前置条件：Node.js 22、Python 3、已安装 npm 依赖。所有命令均在仓库根目录执行。

### Dry-run

```bash
npm run migrate:dry-run -- \
  --input '/Users/dq/Desktop/dq环境/dq_paradise.sql' \
  --output-dir migration/out
```

可用 `--reference-date YYYY-MM-DD` 固定未来日期判断基准；缺省为 `Asia/Shanghai` 当天日期。

### 应用到隔离 SQLite

```bash
npm run migrate:apply:sqlite -- \
  --input '/Users/dq/Desktop/dq环境/dq_paradise.sql' \
  --output-dir migration/out \
  --apply-sqlite migration/out/tuanzi-migration-test.sqlite3
```

脚本会按文件名应用 `db/migrations/*.sql`，因此新库和已完成 schema 的库都可使用。目标库已有非本迁移业务账单时立即中止；已有本迁移 `legacy_id` 必须逐字段一致。每批 500 条单独提交，失败保留已完成批次和 `migration_runs.failed` 详情，修复后可重跑。

### 应用到远程 D1

```bash
npm run migrate:apply:d1 -- \
  --input '/Users/dq/Desktop/dq环境/dq_paradise.sql' \
  --output-dir migration/out \
  --apply-d1 tuanzi-ledger \
  --confirm PRODUCTION
```

脚本先应用 D1 schema 迁移，再预检账单，随后按 `base.sql`、`batches/*.sql` 顺序调用 Wrangler，不并发写批次。完成后重新读取账单并核对数量、金额、逐行内容和外键。执行前应确认 Wrangler 已登录正确 Cloudflare 账号，并已备份目标 D1。

## 3. 字段映射

| 旧字段 | 新字段或规则 |
| --- | --- |
| `dq_couple.id` | 固定共享账本 `00000000-0000-4000-8000-000000000001` |
| `dq_user.id` | `users.legacy_id` 文本，并映射账单创建人 |
| `dq_bill_type.id` | `categories.legacy_id` 文本，并映射账单分类 |
| `dq_bill.id` | `bills.legacy_id` 文本，保留 19 位雪花 ID |
| `amount_type=0/1` | `expense/income` |
| `amount` | 使用 `Decimal` 转整数分，最多两位小数 |
| `date` | 原样保存为 `occurred_on`，格式 `YYYY-MM-DD` |
| `detail` | 去首尾空格；精确占位值转 `NULL` |
| `pay_channel` | 原样保留，最长 10 字 |
| `recycled=1` | 排除并写入问题报告 |
| `create_time/update_time` | 旧 `DATETIME` 按 `+08:00` 转 UTC ISO 8601 |
| 分类 `deleted` | 反转为 `is_active` |
| 颜色名或十六进制 | 映射到统一八色色板 |
| 新 ID | `uuid5(NAMESPACE_URL, 'tuanzi-ledger:<table>:<legacy_id>')` |

账本和两个系统「其他」使用固定 UUID；旧「其他」分类直接复用对应方向的系统分类。

## 4. 保守清洗规则

- 分类名去首尾空格并移除内部空白，例如“交 通”合并为“交通”。
- 同方向重名分类合并；任一源分类启用时合并结果启用，排序取源分类顺序，报告保留旧 ID 映射。
- 备注仅将精确占位值 `-`、`--`、`无`、`测试`、`as`、`zx` 转空，其他备注不改写。
- 疑似重复组合为 `cid,type,amount_type,amount,date,detail,pay_channel,creator`；先排除回收站，再统计有效账单的重复 excess，所有重复均保留。
- 未来日期原样保留并写入报告，不自动修改。
- 分类缺失、方向相反或账本作用域不一致时，账单保留并归入同方向系统「其他」。
- 未知创建人、非法金额或非法日期在写入前失败，不产生部分业务数据。

## 5. 输出文件

| 文件 | 用途 |
| --- | --- |
| `report.json` | 源文件 SHA-256、基准日、数量、金额、问题汇总和批次清单 |
| `issues.csv` | 固定列 `issue_type,table,legacy_id,field,value,action` |
| `normalized.json` | 脱敏后的规范化记录、映射和问题明细 |
| `base.sql` | 账本、用户、成员、身份和分类的可移植 SQLite SQL |
| `import.sql` | 包含全部账单的单文件 SQLite SQL，供审阅或独立库导入 |
| `batches/bills-*.sql` | 每批最多 500 条账单，D1 顺序写入使用 |

`report.json` 不包含 row-level 财务明细；需要逐条核验时使用受保护的 `issues.csv` 和 `normalized.json`。

## 6. 真实 dump 脱敏基线

2026-11-30 对源文件执行 dry-run，SHA-256 为 `85ee1d776e0a59077119c80929bc14e9422db33a70e9dd70d3ae18e73cb5d436`：

| 项目 | 结果 |
| --- | ---: |
| 旧账单总数 | 3,233 |
| 有效账单 | 3,064 |
| 有效支出 | 2,996 |
| 有效支出合计 | ¥886,822.75 |
| 有效收入 | 68 |
| 有效收入合计 | ¥930,238.62 |
| 回收站排除 | 169 |
| 有效账单重复 excess | 8 |
| 占位备注 | 15 |
| 旧分类 | 38 |
| 旧停用分类 | 7 |
| 规范化分类（含两个系统「其他」） | 40 |
| 分类作用域问题 | 1 |

未来日期数量随基准日变化；本次为 0，设计文档中的“样本未来日期 2”是历史样本口径，不是固定验收值。

隔离 SQLite 首次应用和同命令重跑均得到 3,064 条账单，金额合计不变，`PRAGMA foreign_key_check` 为空。冲突测试会修改同一 `legacy_id` 的内容，脚本必须拒绝重跑。
