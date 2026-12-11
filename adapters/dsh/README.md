# Know-Fit DeepSeek Harness (DSH) Plugin Adapter

本目录提供适用于 DeepSeek Harness（`@deepseek-ai/dsh >=0.2.0 <0.3.0`）的静态插件市场索引（`plugin-index.json`）以及双半插件包 `@know-fit/dsh-plugin`（位于 `packages/dsh-plugin/`）的安装、配置与使用指南。

## 功能概览

`@know-fit/dsh-plugin` 是一个标准 DSH 双半组合包（同时声明 `dsh.bundle` 与 `dsh.client`）：

- **Host 侧（Node / Cordis）**：
  - 注册 4 个原生工具：`knowfit_log_workout`、`knowfit_get_stats`、`knowfit_assess_session`、`knowfit_manage_profile`（直接复用 `@know-fit/core`，零心算、本地 Markdown/JSON 持久化）；
  - 通过 `ctx.systemPrompt.section()` 注入精简教练规则段（禁止心算指标、伤病/用药医疗红线拒答、技术与计划问题优先检索远程知识库 MCP）；
  - 当挂载 `webServer` 时注册 `/api/knowfit/*` 路由（继承 DSH `connection.requestRejection` 同源与登录鉴权），向 Web Client 暴露统计、月历、训练编辑与设置读写；
  - `cordis.patch.yml` 内置可选 `@deepseek-ai/dsh-mcp-client` 行，在未配置 `KNOWFIT_MCP_URL` 时自动 `disabled`，确保离线启动零报错。
- **Client 侧（Web React 三件套）**：
  1. **右侧可停靠/浮窗 Sidebar 仪表盘**（`ctx.sidebarRightTabs` + `sidebar.right.pane.tab`）：
     - 「概览与热力图」：本周 / 本月 / 近 30 天切换、总有效组与环比卡片、20 区正背面 SVG 肌肉热力图、9 展示组进度条与体重折线图；
     - 「日历与训练明细」：月历展示 `trained` / `rest` / `unlogged` 状态、单日训练明细查看与快速编辑保存（写回本地 `workouts/*.md`）、休息日标记。
  2. **对话流富卡片**（`tool.call.toolview`）：针对 `knowfit_log_workout`、`knowfit_get_stats`、`knowfit_assess_session` 渲染结构化训练卡、9 展示组区间进度卡与多信号评估卡。
  3. **插件详情设置页卡片**（`plugins.bundle.config`）：可视化配置 `KNOWFIT_DATA_DIR`、`KNOWFIT_MCP_URL`、`KNOWFIT_MCP_TOKEN`（密钥脱敏展示 + 一键“测试连通性”）、默认 RPE（7–10）与个人训练档案。

## 安装方式

### 方式 1：本地源码目录安装（推荐开发与联调）

先在仓库根目录构建产物：

```bash
pnpm install
pnpm build
```

然后安装至指定 DSH profile（示例使用 `knowfit`）：

```bash
dsh plugin --profile knowfit add ./packages/dsh-plugin
dsh --profile knowfit --dump-config
```

如需同时启用 Web UI，可基于 `web` 默认模板创建 profile 后再添加插件：

```bash
dsh --profile knowfit-web --from-default-profile web --help
dsh plugin --profile knowfit-web add ./packages/dsh-plugin
dsh --profile knowfit-web
```

### 方式 2：通过静态插件索引发现（Plugin Market）

在 DSH Web「插件 → 发现」中添加以下静态索引地址（格式版本 1）：

```text
https://raw.githubusercontent.com/Garcia456/know-fit-skills/main/adapters/dsh/plugin-index.json
```

或使用 Git 仓库索引源：

```text
git+https://github.com/Garcia456/know-fit-skills.git?path=adapters%2Fdsh%2Fplugin-index.json&ref=main
```

## 环境变量与远程 MCP 配置

```bash
export KNOWFIT_DATA_DIR=~/know-fit-data
export KNOWFIT_MCP_URL=https://your-know-fit-host.example.com/mcp
export KNOWFIT_MCP_TOKEN=your-bearer-token-here
```

- 未设置 `KNOWFIT_MCP_URL` 时，`cordis.patch.yml` 中的 `knowfit-mcp` 行会自动禁用，不影响本地训练记录、统计与评估。
- 在 DSH Web 的「插件 → `@know-fit/dsh-plugin`」详情页中，也可直接修改数据目录、远程 MCP 地址/密钥并点击“测试连通性”，无需手改配置文件。
