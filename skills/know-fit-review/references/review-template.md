# Know-Fit 周期复盘报告模板

保存路径约定：
- 周报：`<data_dir>/reviews/YYYY-Wxx.md`
- 月报：`<data_dir>/reviews/YYYY-MM.md`

---

```markdown
# 训练复盘报告（YYYY-MM-DD ~ YYYY-MM-DD）

## 1. 周期总览
- 训练目标：<profile.goal> | 计划频次：<profile.training_frequency> 次/周
- 执行情况：训练 `<training_days>` 天 / 显式休息 `<rest_days>` 天 / 未记录 `<unlogged_days>` 天 / 未知 `<unknown_days>` 天
- 有效组（Hard Sets）：`<hard_sets>` 组（上期 `<previous.hard_sets>` 组，变化 `<previous.delta>` / `<previous.delta_pct>%`）
- 总容量：`<total_volume_kg>` kg | 正式组：`<working_sets>` 组 | 热身组：`<warmup_sets>` 组
- 体重变化：最新 `<weight_latest.weight_kg>` kg（区间变化 `<weight_delta_kg>` kg）

## 2. 9 展示肌群有效组分布

| 展示组 | 实际有效组 | 区间参考（prorated_low–high） | 状态 | 主要来源动作 |
| --- | --- | --- | --- | --- |
| 胸 (`chest`) | | | 偏低 / 达标 / 偏高 | |
| 背 (`back`) | | | 偏低 / 达标 / 偏高 | |
| 肩 (`shoulders`) | | | 偏低 / 达标 / 偏高 | |
| 股四 (`quads`) | | | 偏低 / 达标 / 偏高 | |
| 腘绳 (`hamstrings`) | | | 偏低 / 达标 / 偏高 | |
| 臀 (`glutes`) | | | 偏低 / 达标 / 偏高 | |
| 手臂 (`arms`) | | | 偏低 / 达标 / 偏高 | |
| 核心 (`core`) | | | 偏低 / 达标 / 偏高 | |
| 小腿 (`calves`) | | | 偏低 / 达标 / 偏高 | |

## 3. 数据完整度与未归类清查
- 推断有效组（`inferred_hard_sets`）：`<N>` 组
- 未归类有效组（`unclassified.hard_sets`）：`<N>` 组（含大区回退 `by_region` 与完全未识别 `unrecognized_hard_sets`）
- 需补充/规范的动作或记录：列出具体动作名与待补全训练 ID（如有）

## 4. 关键诊断（薄弱项 / 超量风险 / 平台期信号）
1. **薄弱肌群**：列出低于区间下限的展示组及具体 20 区细分缺口。
2. **超量或恢复预警**：列出高于区间上限或容量骤增的展示组。
3. **力量与体重匹配度**：结合 `assess` 的 e1RM 趋势与 `weight history` 判断是否进入平台期或热量缺口/盈余偏差。

## 5. 下周期可执行调整建议
1. **容量调整**：明确给哪几个肌群增减多少有效组，以及推荐加入/替换的标准动作。
2. **强度与节奏**：结合 RPE、组间休或减载周安排提出具体执行项。
3. **参考来源（远程知识库）**：
   - 如已连上 MCP：列出博主名、核心观点与带时间戳原片链接；
   - 如未连上 MCP：注明“当前离线降级，基于通用运动科学原则整理”。
```
