# 团子记账设计系统

## 1. 视觉方向

- 亮色「清泉自然」：雾绿背景、近白纸面、青绿主色、陶土支出色。
- 暗色「夜间森林」：深森林背景、墨绿纸面、浅青绿主色。
- 整体气质：温暖、清爽、有生活感，不使用后台表格和工具型密集布局。
- 饭团图标：圆润三角白米饭、深绿海苔与笑脸，配暖绿背景。源文件 `apps/web/public/icons/onigiri.svg`。

## 2. 颜色 Token

| Token | 亮色 | 暗色 | 用途 |
| --- | --- | --- | --- |
| `--color-bg` | `#f2f7f4` | `#101914` | 页面背景 |
| `--color-surface` | `#fbfefc` | `#141f19` | 卡片/弹层 |
| `--color-surface-alt` | `#e4eee8` | `#1a2921` | 次级表面 |
| `--color-text` | `#263c36` | `#e8f1eb` | 正文 |
| `--color-muted` | `#576b61` | `#93a89c` | 次要文字 |
| `--color-primary` | `#2d7765` | `#91ceb2` | 主操作 |
| `--color-primary-soft` | `#d5e6dc` | `#294337` | 主色浅底 |
| `--color-income` | `#287461` | `#91ceb2` | 收入 |
| `--color-expense` | `#a6533c` | `#e8a286` | 支出 |
| `--color-border` | `#d7e3dc` | `#294137` | 边框 |
| `--color-danger` | `#a9433a` | `#f0a39a` | 危险 |
| `--color-warning` | `#8f5a18` | `#e7be7a` | 警告/停用 |

分类八色：`sage`、`teal`、`blue`、`amber`、`terracotta`、`plum`、`rose`、`slate`。亮暗主题分别定义，分类只保存色键。

## 3. 间距、圆角与阴影

- 间距：4 / 8 / 12 / 16 / 20 / 24 / 32 / 40 px。
- 圆角：10 / 14 / 20 / 28 px。
- 卡片阴影：亮色轻微绿色投影；暗色使用深色投影。
- 悬浮按钮阴影更大，但不超过页面层级需要的强度。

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

- 只用于状态切换和图表出现，时长约 180ms。
- `prefers-reduced-motion: reduce` 时关闭动画和过渡。
