---
name: know-fit
description: 记录与修改力量训练日志、打卡体重体脂、标记休息日、查询训练历史与容量/有效组/e1RM 指标、执行单次训练多信号评估，结合远程知识库解答动作技术、分化计划与周期化问题，并开展周/月度训练复盘、薄弱与超量肌群排查、未归类动作清查及平台期系统诊断。
license: MIT
compatibility: Node.js >=22.22.0; local filesystem storage; optional remote Know-Fit MCP server over Streamable HTTP
metadata:
  author: Garcia456
  version: "0.1.0"
  category: fitness
  repository: https://github.com/Garcia456/know-fit-skills
---

# Know-Fit 力量训练记录、评估与周期复盘助手

本 Skill 覆盖日常力量训练记录与修改、单次训练确定性算量与评估、体重体脂与休息日管理、结合远程知识库的动作技术与分化计划问答，以及周/月度系统复盘与薄弱肌群排查。

## 核心纪律（必守）

1. **严禁 LLM 心算任何训练指标**：容量（tonnage）、正式组、有效组（hard sets）、20 肌群 / 9 展示组加权分配、e1RM、环比变化及 multi-signal verdict，**必须**通过本目录内置零依赖确定性脚本执行：
   ```bash
   node <skill_dir>/scripts/knowfit.mjs <command> [options]
   ```
   所有命令向 stdout 输出严格 JSON（`{ "ok": true, "data": ... }` 或 `{ "ok": false, "error": { "code", "message", "hint" } }`）。
2. **默认本地数据目录**：`~/know-fit-data/`（优先级：`--dir <path>` > 环境变量 `KNOWFIT_DATA_DIR` > `~/know-fit-data`）。首次使用或目录未初始化时，先执行 `init`，再按需查看或写入 `profile`。
3. **动作名先归一化，歧义必确认**：录入训练前，先将用户提到的动作列表传给 `normalize`。当某个动作返回 `exercise_id: null`（未命中 64 项标准词典，包括仅命中大区回退 `level: 2` 或完全未识别 `level: 3`）时，**必须向用户确认标准动作名或是否按自定义动作记录，禁止强行猜测替代**。
4. **不完整与推断数据主动提示**：执行 `workout log` / `append` / `edit` 后，检查返回结果：
   - 若 `workout.status === "incomplete"`，列出 `workout.missing_fields` 并邀请用户补全重量或次数；
   - 若任一 set 含 `is_inferred: true`（例如省略单位被默认按 `kg` 推断，或隐含估算），主动提示用户核对数值与单位。
5. **医疗红线**：遇到急性伤病、关节/神经/胸痛诊断、药物或补剂处方、极端节食或病理康复问题，**直接拒绝给出医疗建议并建议尽快就医或咨询执业医师/物理治疗师**。细则见 `references/guardrails.md`。
6. **远程知识库优先与无源降级**：回答动作技术、负荷安排、分化计划、周期化或复盘调整建议时，优先调用远程 MCP 工具：
   - `search_knowledge`：按动作/肌群/目标检索博主知识切片；
   - `get_source_context`：需要跨切片完整上下文时补调；
   - `list_knowledge_sources`：用户询问收录了哪些博主或来源时调用。
   引用知识库内容时，**必须附博主名与带时间戳的原片链接**。若远程 MCP 未配置、鉴权失败或不可达，明确告知用户当前未连上知识库并基于通用运动科学原则优雅降级，**严禁编造博主观点或虚构链接**。

## 标准工作流

### 1. 首次使用与档案维护
- 初始化数据目录并读取档案：
  ```bash
  node <skill_dir>/scripts/knowfit.mjs init
  node <skill_dir>/scripts/knowfit.mjs profile get
  ```
- 若用户给出目标、身高、体重、每周训练频次、默认 RPE 或单位偏好（`kg` / `lb`），调用 `profile set --json '<patch>'` 落盘（提供 `weight_kg` 时会自动同步写入当日 `body-metrics.jsonl`）。

### 2. 记录、追加与修改训练
1. 先归一化动作名：
   ```bash
   node <skill_dir>/scripts/knowfit.mjs normalize --names "平板卧推,上斜哑铃推胸,飞鸟"
   ```
   检查 `results[*].exercise_id`：若有 `null` 或与用户意图存在歧义的映射，先与用户确认；对 `is_bodyweight: true` 的自重动作（如俯卧撑、引体向上、双杠臂屈伸），确认近期是否已有体重记录以便脚本自动回填 `bodyweight_kg`。
2. 组装结构化 JSON 调用 `workout log`（补充同一场训练用 `workout append --id <id>`，更正记录用 `workout edit --id <id>`，查询历史用 `workout list` / `workout get`）：
   ```bash
   node <skill_dir>/scripts/knowfit.mjs workout log --json '{"date":"2026-12-11","split_label":"推日","exercises":[...]}'
   ```
3. 向用户反馈时只引用脚本返回的确定性数字（`metrics.volume`、`metrics.hard_sets`、`metrics.hook`），并检查 `workout.status` 与 `is_inferred` 标志。

### 3. 单次训练评估与跟进提醒
- 练后点评或对比上次同分化表现：
  ```bash
  node <skill_dir>/scripts/knowfit.mjs assess --session <workout_id>
  ```
  基于返回的 `verdict`（多信号结论、headline signal、覆盖率）、`volume_hook` 与 `recommended_queries`，必要时把 `recommended_queries` 传给远程 MCP `search_knowledge` 获取针对性建议。
- 检查未记完记录或停训提醒：
  ```bash
  node <skill_dir>/scripts/knowfit.mjs nudge
  ```

### 4. 体重、休息日与区间查询
- 体重/体脂打卡与趋势：`weight log --weight <n> [--unit kg|lb] [--date YYYY-MM-DD] [--body-fat <pct>]` 与 `weight history [--weeks 8]`。
- 休息日/未记录日标记：`day rest --date YYYY-MM-DD [--reason "..."]`、`day unlogged --date YYYY-MM-DD`、`day states --from ... --to ...`。
- 区间汇总查询：`stats --from YYYY-MM-DD --to YYYY-MM-DD`。

### 5. 周/月复盘与薄弱肌群排查
当用户要求做周报、月报、薄弱/超量肌群排查、未归类动作清查或平台期系统诊断时，按以下 4 步编排：
1. **确定复盘窗口并拉取确定性数据**（默认近 7 天或目标自然周/自然月）：
   ```bash
   node <skill_dir>/scripts/knowfit.mjs profile get
   node <skill_dir>/scripts/knowfit.mjs stats --from <FROM> --to <TO>
   node <skill_dir>/scripts/knowfit.mjs weight history --from <FROM> --to <TO>
   node <skill_dir>/scripts/knowfit.mjs day states --from <FROM> --to <TO>
   ```
   若区间内无记录，如实汇报并引导先录入训练；若需下钻重点分化日或排查主项力量停滞，补调 `workout list --from <FROM> --to <TO>` 并对关键场次执行 `assess --session <workout_id>`。
2. **筛查薄弱项、超量项与数据缺口**：按需读取 `references/muscle-weekly-targets.md` 对照 `stats` 返回的 `muscle_groups`：
   - 7 天窗口直接对照 `weekly_low` / `weekly_high`；非 7 天窗口（14 天、28 天、自然月）对照脚本已折算好的 `prorated_low` / `prorated_high`，划分**偏低（< low）**、**达标（low..high）**、**偏高（> high）**；
   - 检查 `unclassified`（`by_region` 与 `unrecognized_hard_sets` / `exercises`）、`inferred_hard_sets` 与 `day states` 中的 `unknown_days`，避免因未归类或漏记误判薄弱肌群；
   - 结合 `previous` 环比、`weight history` 的 `delta_kg` 及 `assess` 的 e1RM 趋势识别平台期或恢复不足信号。
3. **检索知识库制定下周期调整**：针对 1–3 个核心问题调用远程 MCP `search_knowledge` / `get_source_context` 检索补量、减载或平台期突破方案并附博主与时间戳原片链接（离线时按纪律 6 降级）。
4. **输出并可选归档报告**：按需读取 `references/review-template.md` 组织结构化报告；若用户希望保存复盘档案，写入 `<data_dir>/reviews/YYYY-Wxx.md`（周复盘）或 `<data_dir>/reviews/YYYY-MM.md`（月复盘）。

## 按需参考文档

需要具体字段、示例、区间表或模板时再按需读取，不必一次性全部加载：
- 命令参数、JSON 契约与错误码速查：`references/cli-commands.md`
- 本地文件格式与 frontmatter 示例：`references/data-format.md`
- 64 项标准动作、20 肌群与 9 展示组速查：`references/exercise-catalog.md`
- 确定性边界、医疗红线、无源降级与自重回填规则：`references/guardrails.md`
- 9 展示组周有效组参考区间与 20 肌群映射：`references/muscle-weekly-targets.md`
- 标准周/月复盘 Markdown 报告模板：`references/review-template.md`
