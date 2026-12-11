# Know-Fit CLI 命令速查（9 组命令）

执行入口：`node <skill_dir>/scripts/knowfit.mjs <command> [subcommand] [options]`

全局选项：
- `--dir <path>`：覆盖数据目录（优先级高于 `KNOWFIT_DATA_DIR` 与 `~/know-fit-data`）
- `--help` / `-h`：输出命令清单 JSON
- `--version` / `-v`：输出 CLI 版本 JSON

统一输出信封：
- 成功（退出码 `0`）：`{ "ok": true, "data": { ... } }`
- 失败（退出码 `1`）：`{ "ok": false, "error": { "code": "...", "message": "...", "hint": "..." } }`

---

## 1. `init` — 初始化本地数据目录

```bash
node <skill_dir>/scripts/knowfit.mjs init [--dir <path>]
```

创建根目录、`workouts/` 子目录及默认 `profile.md`（已存在则保留原文件）。返回 `{ data_dir, created, existing, profile }`。

## 2. `profile` — 读写训练档案

- 读取档案与最新体重：
  ```bash
  node <skill_dir>/scripts/knowfit.mjs profile get
  ```
- 局部更新档案（支持 `--json '<json>'` 或 `--file <path>`，二者互斥）：
  ```bash
  node <skill_dir>/scripts/knowfit.mjs profile set --json '{"height_cm":178,"goal":"增肌","training_frequency":4,"default_rpe":8,"training_started_on":"2025-06-01","unit_pref":"kg","weight_kg":75.2,"body_fat_pct":15.5,"date":"2026-12-11"}'
  ```
  校验约束：`default_rpe` 范围 `7..10`；`training_frequency` 整数 `1..14`；`unit_pref` 为 `"kg"` 或 `"lb"`；若同时传入 `weight_kg`，自动 upsert 到 `body-metrics.jsonl`。

## 3. `normalize` — 动作名归一化

```bash
node <skill_dir>/scripts/knowfit.mjs normalize --names "平板卧推,哑铃划船,飞鸟"
node <skill_dir>/scripts/knowfit.mjs normalize --json '["平板卧推","自创动作"]'
```

返回 `{ results: [...] }`，每项含：
- `raw_name`、`exercise_id`（未精确命中则为 `null`）、`name_zh`
- `region_fallback`（`level: 2` 时命中 `region_chest|region_back|region_shoulder|region_leg|region_arm`）
- `level`：`1` 精确/别名命中；`2` 大区关键词回退；`3` 完全未识别
- `is_bodyweight`、`primary_muscles`、`secondary_muscles`、`tertiary_muscles`

## 4. `workout` — 训练记录增删改查

- 新建训练记录（`--json` 或 `--file`）：
  ```bash
  node <skill_dir>/scripts/knowfit.mjs workout log --json '{
    "date": "2026-12-11",
    "split_label": "推日",
    "notes": "肩部状态良好",
    "exercises": [
      {
        "raw_name": "平板卧推",
        "sets": [
          { "weight_kg": 60, "reps": 8, "set_type": "warmup" },
          { "weight_kg": 80, "reps": 8, "rpe": 8, "set_type": "working" },
          { "weight": 175, "unit": "lb", "reps": 8, "tags": ["failure"] }
        ]
      }
    ]
  }'
  ```
  字段说明：
  - `date` 支持 `YYYY-MM-DD` 或中文相对词（如 `今天`/`昨天`），缺省时结合 `day_hint` 解析为本地当天。
  - 每组支持 `weight_kg` 或 `weight` + `unit`（`"kg"` | `"lb"`）、`reps`、`set_type`（`"warmup"` | `"working"`，默认 `"working"`）、`rpe`（`1..10`）、`is_inferred`、`tags`（`["failure"|"drop"|"rest_pause"]`）、`drops`（`[{ weight_kg, reps }]`）、`bodyweight_kg`、`notes`。
  - 返回 `{ file, workout, metrics }`，其中 `metrics` 包含 `volume`、`hard_sets`、`by_muscle`、`unrecognized_exercises`、`hook`。
- 向已有训练追加动作：
  ```bash
  node <skill_dir>/scripts/knowfit.mjs workout append --id <workout_id> --json '{"exercises":[...]}'
  ```
- 修改已有训练（可改 `date`、`split_label`、`notes` 或整组替换 `exercises`）：
  ```bash
  node <skill_dir>/scripts/knowfit.mjs workout edit --id <workout_id> --json '{"split_label":"推日","exercises":[...]}'
  ```
- 查询单条训练（含实时计算 `metrics`）：
  ```bash
  node <skill_dir>/scripts/knowfit.mjs workout get --id <workout_id>
  ```
- 列出训练列表（按日期倒序）：
  ```bash
  node <skill_dir>/scripts/knowfit.mjs workout list [--from YYYY-MM-DD] [--to YYYY-MM-DD] [--limit N]
  ```
- 删除训练：
  ```bash
  node <skill_dir>/scripts/knowfit.mjs workout delete --id <workout_id>
  ```

## 5. `day` — 休息日与日历状态

- 标记休息日（若当日已有训练记录则不覆盖，返回 `written: false, conflict: "trained"`）：
  ```bash
  node <skill_dir>/scripts/knowfit.mjs day rest --date YYYY-MM-DD [--reason "计划休息"] [--source user|plan|import]
  ```
- 标记未记录日：
  ```bash
  node <skill_dir>/scripts/knowfit.mjs day unlogged --date YYYY-MM-DD [--source user|plan|import]
  ```
- 查询日期区间内每日状态（`trained` / `rest` / `unlogged` / `unknown` 及汇总计数）：
  ```bash
  node <skill_dir>/scripts/knowfit.mjs day states --from YYYY-MM-DD --to YYYY-MM-DD
  ```

## 6. `weight` — 体重体脂追踪

- 记录或覆盖当日体重：
  ```bash
  node <skill_dir>/scripts/knowfit.mjs weight log --weight 75.2 [--unit kg|lb] [--date YYYY-MM-DD] [--body-fat 15.2]
  ```
- 查询历史体重趋势与区间变化量 `delta_kg`：
  ```bash
  node <skill_dir>/scripts/knowfit.mjs weight history [--weeks 8] [--from YYYY-MM-DD] [--to YYYY-MM-DD]
  ```

## 7. `stats` — 区间容量与肌群统计

```bash
node <skill_dir>/scripts/knowfit.mjs stats --from YYYY-MM-DD --to YYYY-MM-DD
```

最大跨度 366 天。返回 `days`、`total_volume_kg`、`working_sets`、`hard_sets`、`by_muscle_sets`（20 区）、`by_group_sets`（9 展示组）、`muscle_groups`（含 `weekly_low`/`weekly_high` 与按天数折算的 `prorated_low`/`prorated_high` 及来源明细）、`unclassified`、`previous`（上一等长周期环比）、`inferred_hard_sets`、`warmup_sets`、`training_days`、`by_muscle`（容量 kg）、`weight_points`、`weight_latest`、`weight_delta_kg`。

## 8. `assess` — 单次训练多信号评估

```bash
node <skill_dir>/scripts/knowfit.mjs assess --session <workout_id>
```

返回 `verdict`（v2 multi-signal：`headline_signal`、最多 6 条 `signals`、数据覆盖率 `coverage`）、`volume_hook`（上次同分化容量环比）、`body_parts`、`recommended_queries`（可直接用于远程 MCP `search_knowledge`）与 `summary`。

## 9. `nudge` — 缺失与停训提醒

```bash
node <skill_dir>/scripts/knowfit.mjs nudge [--date YYYY-MM-DD]
```

返回 `incomplete_workouts`（所有 `status: "incomplete"` 记录）、`inactivity`（距上次训练天数、近 28 天间隔自适应阈值 `threshold_days`、`is_stalled`）及 `primary_nudge`。

---

## 常见错误码

| 错误码 | 含义 | 处理建议 |
| --- | --- | --- |
| `UNKNOWN_COMMAND` / `UNKNOWN_SUBCOMMAND` | 命令或子命令拼写错误 | 对照上表或运行 `--help` |
| `MISSING_REQUIRED_OPTION` / `MISSING_FLAG_VALUE` | 缺少必填参数或参数值 | 补全 `--id`、`--from`、`--to`、`--date` 等 |
| `MISSING_INPUT` / `CONFLICTING_OPTIONS` | 未提供或同时提供 `--json` 与 `--file` | 二选一传入 |
| `INVALID_JSON` / `VALIDATION_ERROR` | JSON 语法错误或字段不符合 Zod Schema | 按 `error.message` 中的字段路径修正 |
| `INVALID_DATE` / `INVALID_RANGE` / `RANGE_TOO_LARGE` | 日期格式非 `YYYY-MM-DD`、起止倒置或超过 366 天 | 修正日期区间 |
| `INVALID_WEIGHT` / `INVALID_UNIT` / `INVALID_NUMBER` | 数值非法或单位非 `kg`/`lb` | 检查数值与单位 |
| `NOT_FOUND` / `FILE_NOT_FOUND` | 训练 ID 或输入文件不存在 | 先用 `workout list` 确认 ID |
| `EMPTY_INPUT` | `normalize` 输入列表为空 | 至少传入一个动作名 |
