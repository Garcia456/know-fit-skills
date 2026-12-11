# 9 展示肌群周有效组参考区间与 20 区映射

所有数值与 `packages/core/src/metrics/muscleGroups.ts` 及 `packages/core/src/metrics/config.ts` 保持一致。

## 1. 9 展示组周有效组（Hard Sets / Week）参考表

| 展示组 ID | 中文名 | 周参考下限 (`weekly_low`) | 周参考上限 (`weekly_high`) | 包含的 20 精细肌群 |
| --- | --- | --- | --- | --- |
| `chest` | 胸 | 10 | 20 | `chest` |
| `back` | 背 | 10 | 20 | `lats`, `back_mid`, `traps_upper`, `lower_back` |
| `shoulders` | 肩 | 10 | 20 | `delt_ant`, `delt_lat`, `delt_post` |
| `quads` | 股四 | 10 | 20 | `quads` |
| `hamstrings` | 腘绳 | 10 | 20 | `hamstrings` |
| `glutes` | 臀 | 10 | 20 | `glutes`, `adductors`, `abductors` |
| `arms` | 手臂 | 8 | 16 | `biceps`, `triceps`, `forearm` |
| `core` | 核心 | 8 | 16 | `abs_upper`, `abs_lower`, `obliques` |
| `calves` | 小腿 | 8 | 16 | `calves` |

## 2. 有效组权重与跨期折算规则

- **有效组定义**：CLI 仅统计 `set_type === "working"` 的正式组（自动排除 `warmup` 热身组）。
- **肌群分摊权重**：
  - 主动肌（`primary_muscles`）：`1.0`
  - 协同肌（`secondary_muscles`）：`0.5`
  - 第三协同肌（`tertiary_muscles`）：`0.25`
- **多日/月度窗口折算**：当复盘窗口不是 7 天时，CLI 按天数线性折算区间并直接输出 `prorated_low` 与 `prorated_high`：
  $$\text{prorated} = \text{round}\left(\text{weekly} \times \frac{\text{span\_days}}{7},\ 1\right)$$
  复盘时直接读取 CLI 返回的 `prorated_low` 与 `prorated_high`，无需手工换算。

## 3. 解读注意点

- **多肌群展示组**：`back`、`shoulders`、`glutes`、`arms`、`core` 包含多个细分肌群，若某展示组总量达标但内部极不均衡（例如 `shoulders` 全是 `delt_ant` 而 `delt_post = 0`），应结合 `muscle_groups[*].muscles` 子表指出具体短板。
- **未归类动作**：未命中 64 项词典的动作会进入 `unclassified`（其中大区回退动作按 `region_chest` / `region_back` / `region_shoulder` / `region_leg` / `region_arm` 汇总到 `by_region`），不计入 9 展示组；解读“偏低”前务必先核查 `unclassified.hard_sets`。
- **个体差异**：参考区间面向常规增肌/综合力量训练者；减脂维持期、新手适应期或减载周可合理低于下限，需结合 `profile.goal` 与 `training_frequency` 综合判断。
