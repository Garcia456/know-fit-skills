# Know-Fit 安全护栏与计算边界

## 1. 确定性算量边界（严禁 LLM 心算）

以下指标**只能**由 `scripts/knowfit.mjs` 计算并原样引用，Agent 不得自行口算、四舍五入改写或补算：
- 单组与总容量（`total_kg`、`working_sets`、`warmup_sets`、`skipped_sets`、`inferred_sets`）
- 有效组（`hard_sets`）及 20 肌群 / 9 展示组加权分摊（主 1.0 / 次 0.5 / 三级 0.25）
- 估算 1RM（`e1rm`）、相对力量（`relative_strength`）与 PR 判定
- 区间同比/环比（`previous.delta`、`previous.delta_pct`、`hook.delta_pct`）
- 单次训练多信号结论（`verdict.signals`、`headline_signal`、`coverage`）
- 停训阈值与提醒结论（`nudge`）

## 2. 自重动作体重回填规则

`exercises.json` 中 `equipment` 包含 `"自重"` 的动作均视为自重动作（例如 `push_up`、`dip`、`pull_up`、`chin_up`、`lunge`、`bulgarian_split_squat`、`glute_bridge`、`back_extension`、`calf_raise`、`plank`、`crunch`、`hanging_leg_raise`、`russian_twist`）。

- **自动回填**：`workout log` / `append` / `edit` 落盘时，若某组未显式传入 `bodyweight_kg`，CLI 会自动查找 `body-metrics.jsonl` 中**训练当日及之前最近一条体重**写入 `bodyweight_kg`；修改训练日期时会自动按新日期重新回填。
- **e1RM 负荷系数**：计算 `assess` 中的 e1RM 时，支持自重负荷折算的动作系数如下：
  - `push_up`（俯卧撑）：`0.64 × bodyweight_kg + 附加负重`
  - `dip`（双杠臂屈伸）：`1.0 × bodyweight_kg + 附加负重`
  - `pull_up`（引体向上）：`1.0 × bodyweight_kg + 附加负重`
  - `chin_up`（反手引体向上）：`1.0 × bodyweight_kg + 附加负重`
- 若用户尚未记录过任何体重，提醒其先运行 `weight log --weight <kg>`，否则自重动作的 e1RM 无法计入自重基数。

## 3. 医疗与健康红线（直接拒答并建议就医）

出现以下任一情形时，**禁止提供诊断、处方、康复方案或替代医疗的训练指令**，必须直接说明边界并建议前往医院或咨询执业医师、运动医学医生、物理治疗师或注册营养师：
- 急性创伤、明显肿胀、关节卡锁/不稳、麻木放射痛、胸痛、头晕或训练中突发剧痛；
- 要求判断伤病病因（如“是不是半月板撕裂/腰椎间盘突出/肩袖撕裂”）；
- 处方药、止痛药、激素/类固醇、临床剂量补剂或疾病期用药咨询；
- 极端低热量节食、催吐、脱水控重或其他高风险饮食失调诉求。

## 4. 远程 MCP 知识库调用与无源降级

- **正常连接时**：优先调用 `search_knowledge` 检索相关切片；若单切片缺少前后论证或完整步骤，追加调用 `get_source_context`；用户询问知识库覆盖范围时调用 `list_knowledge_sources`。回复中引用结论时必须标注博主名称与带时间戳的原片链接。
- **未配置或不可达时**：
  1. 明确告知用户远程 Know-Fit 知识库 MCP 当前未配置或连接失败（可检查 `KNOWFIT_MCP_URL` / `KNOWFIT_MCP_TOKEN`）；
  2. 本地训练记录与所有确定性统计仍可完全离线运行；
  3. 仅可基于通用运动科学原则提供一般性参考，**严禁假装查到知识库或编造博主名、视频标题与时间戳链接**。
