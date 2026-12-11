---
name: know-fit-review
description: 执行力量训练周报、月报、薄弱与超量肌群排查、未归类动作清查及平台期系统诊断，并可输出标准复盘 Markdown 报告至本地 reviews/ 目录。周期性复盘与中长期计划调整使用本 Skill；日常单次训练记录、体重打卡与即时问答请改用 know-fit。
license: MIT
compatibility: Node.js >=22.22.0; local filesystem storage; optional remote Know-Fit MCP server over Streamable HTTP
metadata:
  author: Garcia456
  version: "0.1.0"
  category: fitness-review
  repository: https://github.com/Garcia456/know-fit-skills
---

# Know-Fit 周期复盘与薄弱肌群诊断

本 Skill 用于对一周、四周或月度力量训练数据进行系统复盘，识别薄弱/超量肌群、核查未归类动作与平台期信号，并结合远程知识库给出下一周期调整建议。日常单次训练记录与即时问答请改用 `know-fit`。

## 核心纪律

1. **严禁心算**：所有训练天数、有效组、9 展示组 / 20 肌群分摊、环比变化与体重趋势必须由内置 CLI 确定性计算：
   ```bash
   node <skill_dir>/scripts/knowfit.mjs <command> [options]
   ```
2. **默认数据目录**：`~/know-fit-data/`（支持 `--dir` 与 `KNOWFIT_DATA_DIR`）。若目录未初始化或区间内无训练记录，如实汇报并建议先用 `know-fit` 记录。
3. **医疗红线**：涉及伤病诊断、持续疼痛原因判断、药物或极端节食时，直接拒答并建议就医。
4. **远程知识库与无源降级**：针对薄弱项与平台期优先调用远程 MCP `search_knowledge` 与 `get_source_context`，附博主名与带时间戳原片链接；若 MCP 未配置或不可达，如实告知并优雅降级，严禁编造博主引用。

## 复盘编排流程

### 第 1 步：确定复盘窗口并拉取确定性数据
确定起止日期 `FROM` 与 `TO`（默认近 7 天或目标自然周/自然月），依次执行：
```bash
node <skill_dir>/scripts/knowfit.mjs profile get
node <skill_dir>/scripts/knowfit.mjs stats --from <FROM> --to <TO>
node <skill_dir>/scripts/knowfit.mjs weight history --from <FROM> --to <TO>
node <skill_dir>/scripts/knowfit.mjs day states --from <FROM> --to <TO>
```
若需下钻重点分化日或排查主项力量停滞，补充执行 `workout list --from <FROM> --to <TO>` 并对关键场次运行 `assess --session <workout_id>`。

### 第 2 步：对照 9 展示组区间筛查薄弱项、超量项与数据缺口
参考 `references/muscle-weekly-targets.md` 与 `stats` 返回的 `muscle_groups`：
- **7 天窗口**：直接对照 `weekly_low` / `weekly_high`；
- **非 7 天窗口（如 14 天、28 天、自然月）**：对照 CLI 按天数折算好的 `prorated_low` / `prorated_high`；
- 划分三类状态：**偏低（< low）**、**达标（low..high）**、**偏高（> high）**；
- 检查 `unclassified`（`by_region` 与 `unrecognized_hard_sets` / `exercises`）以及 `inferred_hard_sets`、`day states` 中的 `unknown_days`，提醒用户哪些记录存在未归类或推断数据，避免误判薄弱肌群；
- 结合 `previous`（上一等长周期有效组环比）、`weight history`（体重 `delta_kg` 与增肌/减脂目标是否一致）以及 `assess` 的 e1RM 信号，识别潜在平台期或恢复不足信号。

### 第 3 步：检索远程知识库制定调整方案
针对识别出的 1–3 个核心问题（薄弱肌群补量、超量减载、主项平台期突破），调用远程 MCP `search_knowledge` 检索对应策略；跨切片需要完整上下文时补调 `get_source_context`。记录博主来源与带时间戳原片链接；无 MCP 时明确降级说明。

### 第 4 步：输出并可选落盘复盘报告
按照 `references/review-template.md` 组织结构化报告。若用户希望保存复盘档案，将 Markdown 报告写入：
- 周复盘：`~/know-fit-data/reviews/YYYY-Wxx.md`（若设置了 `KNOWFIT_DATA_DIR` 则写入 `$KNOWFIT_DATA_DIR/reviews/`）
- 月复盘：`~/know-fit-data/reviews/YYYY-MM.md`

## 按需参考文档

- 标准周/月复盘 Markdown 模板：`references/review-template.md`
- 9 展示组周有效组参考区间与 20 肌群映射：`references/muscle-weekly-targets.md`
