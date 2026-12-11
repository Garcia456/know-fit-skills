---
name: know-fit
description: 记录与修改力量训练日志、打卡体重体脂、标记休息日、查询单次训练评估与容量/有效组统计，并基于远程知识库解答动作技术、分化计划与周期化问题。日常训练打卡、单次练后点评与即时健身问答使用本 Skill；周/月度长复盘、周期薄弱肌群排查与平台期系统诊断请改用 know-fit-review。
license: MIT
compatibility: Node.js >=22.22.0; local filesystem storage; optional remote Know-Fit MCP server over Streamable HTTP
metadata:
  author: Garcia456
  version: "0.1.0"
  category: fitness
  repository: https://github.com/Garcia456/know-fit-skills
---

# Know-Fit 日常力量训练记录与科学健身助手

本 Skill 负责日常力量训练记录、单次训练确定性算量与评估、体重体脂追踪、休息日/未记录日管理，以及结合远程知识库的动作技术与训练建议问答。周/月度长周期复盘请改用 `know-fit-review`。

## 核心纪律（必守）

1. **严禁 LLM 心算任何训练指标**：容量（tonnage）、正式组、有效组（hard sets）、20 肌群 / 9 展示组加权分配、e1RM、环比变化及 multi-signal verdict，**必须**通过本目录内置零依赖 CLI 执行：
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
6. **远程知识库优先与无源降级**：回答动作技术、负荷安排、分化与周期化建议时，优先调用远程 MCP 工具：
   - `search_knowledge`：按动作/肌群/目标检索博主知识切片；
   - `get_source_context`：需要跨切片完整上下文时补调；
   - `list_knowledge_sources`：用户询问收录了哪些博主或来源时调用。
   引用知识库内容时，**必须附博主名与带时间戳的原片链接**。若远程 MCP 未配置、鉴权失败或不可达，明确告知用户当前未连上知识库并基于通用运动科学原则优雅降级，**严禁编造博主观点或虚构链接**。

## 标准工作流

### 1. 首次使用与档案维护
- 初始化数据目录：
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
   检查 `results[*].exercise_id`：若有 `null` 或与用户意图可能存在歧义的映射，先与用户确认；对 `is_bodyweight: true` 的自重动作（如俯卧撑、引体向上、双杠臂屈伸），确认近期是否已有体重记录以便 CLI 自动回填 `bodyweight_kg`。
2. 组装结构化 JSON 调用 `workout log`（若补充同一场训练用 `workout append --id <id>`，更正记录用 `workout edit --id <id>`）：
   ```bash
   node <skill_dir>/scripts/knowfit.mjs workout log --json '{"date":"2026-12-11","split_label":"推日","exercises":[...]}'
   ```
3. 向用户反馈时只引用 CLI 返回的确定性数字（`metrics.volume`、`metrics.hard_sets`、`metrics.hook`），并检查 `workout.status` 与 `is_inferred` 标志。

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

### 4. 体重、休息日与区间统计
- 体重/体脂打卡与趋势：`weight log --weight <n> [--unit kg|lb] [--date YYYY-MM-DD] [--body-fat <pct>]` 与 `weight history [--weeks 8]`。
- 休息日/未记录日标记：`day rest --date YYYY-MM-DD [--reason "..."]`、`day unlogged --date YYYY-MM-DD`、`day states --from ... --to ...`。
- 区间汇总查询：`stats --from YYYY-MM-DD --to YYYY-MM-DD`。若用户需要完整周/月复盘、薄弱肌群诊断与下阶段计划调整，引导或切换至 `know-fit-review`。

## 按需参考文档

需要具体字段、示例或完整列表时再按需读取，不必一次性全部加载：
- 命令参数、JSON 契约与错误码速查：`references/cli-commands.md`
- 本地文件格式与 frontmatter 示例：`references/data-format.md`
- 64 项标准动作、20 肌群与 9 展示组速查：`references/exercise-catalog.md`
- 确定性边界、医疗红线、无源降级与自重回填规则：`references/guardrails.md`
