# Know-Fit 本地数据目录契约

默认目录：`~/know-fit-data/`（可通过 `--dir` 或 `KNOWFIT_DATA_DIR` 覆盖）。所有文件均由 CLI 原子写入，人类可读且方便 Git 同步。

```text
~/know-fit-data/
├── profile.md
├── body-metrics.jsonl
├── day-states.json
├── workouts/
│   └── YYYY-MM-DD-<split-slug>-<short-id>.md
└── reviews/
    └── YYYY-Wxx.md
```

---

## 1. `profile.md`

YAML frontmatter 为唯一事实源，正文表格由 CLI 自动渲染。

```markdown
---
height_cm: 178
goal: 增肌
training_frequency: 4
default_rpe: 8
training_started_on: 2025-06-01
unit_pref: kg
updated_at: 2026-12-11T06:30:00.000Z
---

# 训练档案

| 字段 | 当前值 |
| --- | --- |
| 身高 (cm) | 178 |
| 训练目标 | 增肌 |
| 每周训练频次 | 4 |
| 默认 RPE | 8 |
| 开始训练日期 | 2025-06-01 |
| 重量单位偏好 | kg |
| 更新时间 | 2026-12-11T06:30:00.000Z |
```

## 2. `workouts/YYYY-MM-DD-<slug>-<short-id>.md`

YAML frontmatter 存储完整结构化记录，正文 Markdown 表格由 CLI 依据 frontmatter 自动生成；禁止绕过 CLI 手改汇总值。

```markdown
---
id: w_20261211_a1b2c3d4
date: 2026-12-11
split_label: 推日
status: complete
missing_fields: []
notes: 肩部状态良好
created_at: 2026-12-11T06:40:00.000Z
updated_at: 2026-12-11T06:40:00.000Z
exercises:
  - raw_name: 平板卧推
    exercise_id: bench_press
    name_zh: 杠铃卧推
    region_fallback: null
    match_level: 1
    sets:
      - weight_kg: 80
        reps: 8
        set_type: working
        rpe: 8
        is_inferred: false
        tags: []
        drops: null
        bodyweight_kg: null
        notes: null
---

# 2026-12-11 推日

- ID: `w_20261211_a1b2c3d4`
- 状态: `complete`
- 正式组: 1 组 | 热身组: 0 组 | 总容量: 640 kg
```

## 3. `body-metrics.jsonl`

每行一条合法 JSON，按 `date` 升序排列且每日去重（同日重复写入以最新值覆盖）。

```json
{"date":"2026-12-04","weight_kg":74.8,"body_fat_pct":15.8}
{"date":"2026-12-11","weight_kg":75.2,"body_fat_pct":15.5}
```

## 4. `day-states.json`

以 `YYYY-MM-DD` 为键存储显式标记的 `rest` 或 `unlogged` 日期。若某日新建或修改为有训练记录，CLI 会自动清除该日的显式休息/未记录标记。

```json
{
  "2026-12-09": {
    "status": "rest",
    "reason": "计划休息",
    "source": "user"
  },
  "2026-12-10": {
    "status": "unlogged",
    "source": "user"
  }
}
```
