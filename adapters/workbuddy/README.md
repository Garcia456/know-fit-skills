# Know-Fit WorkBuddy Adapter

本目录提供适用于 WorkBuddy / CodeBuddy 的兼容插件清单（`.workbuddy-plugin/plugin.json`）及路径安装说明。

## 技能目录约定

- **项目级安装**（推荐，跟随当前工作区）：
  - 规范副本：`<project>/.agents/skills/{know-fit,know-fit-review}`
  - WorkBuddy / CodeBuddy 识别目录：`<project>/.codebuddy/skills/{know-fit,know-fit-review}`
- **用户级安装**（跨项目全局可用）：
  - 规范副本：`~/.agents/skills/{know-fit,know-fit-review}`
  - WorkBuddy 识别目录：`~/.workbuddy/skills/{know-fit,know-fit-review}`

## 快速安装

在仓库根目录执行：

```bash
# 项目级安装（默认优先软链，Windows 无管理员权限自动回退拷贝）
node adapters/install.mjs --target workbuddy --scope project --project-dir /path/to/your-workspace

# 用户级安装
node adapters/install.mjs --target workbuddy --scope user

# 如需强制物理拷贝（不使用软链/联接）
node adapters/install.mjs --target workbuddy --scope project --copy
```

## 远程知识库 MCP 配置

如需启用远程健身知识库检索（`search_knowledge` / `get_source_context` / `list_knowledge_sources`），请参考仓库根目录 `.mcp.json` 与 `.env.example` 配置以下环境变量：

- `KNOWFIT_MCP_URL`
- `KNOWFIT_MCP_TOKEN`
- `KNOWFIT_DATA_DIR`（可选，默认 `~/know-fit-data`）

未配置远程 MCP 时，本地训练日志记录、有效组与容量统计、单次评估及周/月复盘依然完全离线可用。
