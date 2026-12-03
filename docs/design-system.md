# 团子记账设计系统

## 1. 视觉方向

- 亮色「清泉自然」：雾绿背景、近白纸面、青绿主色、陶土支出色。
- 暗色「夜间森林」：深森林背景、墨绿纸面、浅青绿主色。
- 整体气质：温暖、清爽、有生活感，不使用后台表格和工具型密集布局。
- 饭团图标：更圆润的三角白米饭、圆角深绿海苔、圆点眼睛、微笑和腮红；背景为柔和的浅薄荷渐变。源文件 `apps/web/public/icons/onigiri.svg`，PNG 由 `npm run icons:generate` 生成。

## 2. 颜色 Token

| Token | 亮色 | 暗色 | 用途 |
| --- | --- | --- | --- |
| `--color-bg` | `#f7f8fa` | `#07080a` | 页面背景 |
| `--color-surface` | `#ffffff` | `#0d0f13` | 卡片/弹层 |
| `--color-surface-alt` | `#f0f2f5` | `#13161c` | 次级表面 |
| `--color-text` | `#171a20` | `#f2f4f8` | 正文 |
| `--color-muted` | `#5c6470` | `#a3a9b4` | 次要文字 |
| `--color-primary` | `#246b59` | `#8be0c4` | 主操作 |
| `--color-primary-soft` | `#dce8e3` | `#16332b` | 主色浅底 |
| `--color-income` | `#246b59` | `#8be0c4` | 收入 |
| `--color-expense` | `#9d4e39` | `#f2a17f` | 支出 |
| `--color-border` | `#e2e5ea` | `#242832` | 细线边框 |
| `--color-danger` | `#a33d3d` | `#ff9b9b` | 危险 |
| `--color-warning` | `#855700` | `#f0c674` | 警告/停用 |

主题默认跟随系统，用户可手动切换亮色或暗色；暗色采用 Linear 风格的近黑背景、细线边框和主色微发光。

分类十八色：`sage`、`teal`、`mint`、`blue`、`ocean`、`violet`、`amber`、`sand`、`terracotta`、`plum`、`rose`、`slate`、`yellow`、`orange`、`red`、`lime`、`cyan`、`cocoa`。亮暗主题分别定义，分类只保存色键。提供 18 个线性 SVG 图标（含运动、美妆、服饰、VIP），创建和编辑类型时以可视网格选择颜色与图标；移动端色板三行。

金额统一显示为 `¥1234.56`，固定两位小数，不使用千分位逗号。分类排行超过 6 类时默认折叠，由用户手动展开。

## 3. 间距、圆角与阴影

- 间距：4 / 8 / 12 / 16 / 20 / 24 / 32 / 40 px。
- 圆角：全局统一 `12px`，通过 `--radius-sm/md/lg/xl` 统一使用；圆形头像、色点和环图是唯一例外。
- 卡片使用 1px 细线边框和轻微阴影；暗色主操作、输入焦点和激活导航使用克制的微发光。
- 悬浮按钮使用更深的浮层阴影和主色微发光。

## 4. 字体与排版

- 字体栈：`PingFang SC`、`Hiragino Sans GB`、`Microsoft YaHei`、sans-serif。
- 页面标题使用紧凑字距与 1.25 左右行高。
- 金额使用等宽数字特性 `tabular-nums`。
- 眉题（eyebrow）使用大写英文 + 中文，字距 0.15em，建立轻编辑感。

## 5. 布局

- 手机：四项底部导航、右下悬浮「记一笔」、内容单列。
- ≥1024px：232px 左侧导航，内容最大 1184px。
- 触控目标至少 44px；320px 起不得横向溢出。
- 弹层使用原生 `<dialog>`，支持 ESC、焦点回归和背景遮罩。

## 6. 组件状态

- 加载：Skeleton，保持布局稳定。
- 空状态：说明为什么空、下一步做什么。
- 错误：显示友好消息与 traceId，可重试。
- 成功：Toast `aria-live="polite"`，约 3.2 秒自动消失。
- 删除：二次确认，明确说明影响范围。
- 离线：顶部「离线快照」标记，写操作禁用或返回 `OFFLINE`。

## 7. 主题与首屏

- 偏好键：`tuanzi.theme.v1`，值 `system/light/dark`。
- `index.html` 在样式加载前内联设置 `data-theme` 与 `color-scheme`，避免闪烁。
- 亮暗 `theme-color` 元数据由浏览器媒体查询选择。

## 8. 对比度

`tests/unit/theme.test.ts` 校验：

- 亮色 `muted/expense/warning/danger` 对 `bg/surface/surface-alt` ≥ 4.5:1。
- 暗色 `text/muted/expense/warning/danger` 对 `bg/surface/surface-alt` ≥ 4.5:1。
- 激活的底部导航文字对背景 ≥ 4.5:1。

## 9. 动效

- 只使用 150–300ms 的过渡，当前统一为 180ms。
- 用于边框/背景/发光的状态切换和统计 Tooltip 出现，不用于装饰性循环动画。
- `prefers-reduced-motion: reduce` 时关闭动画和过渡。

## 10. 数据组件

- 账单默认按最近 30 天的自然日区间查询，默认方向为支出。
- 统计趋势默认按年展示月份，标签只显示月份；非当前年份才附加年份。
- 趋势具体金额默认隐藏，仅 hover、聚焦或点击柱状图时以 Tooltip 展示。
