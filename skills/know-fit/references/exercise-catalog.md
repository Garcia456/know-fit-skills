# Know-Fit 动作词典与肌群映射速查

与 `packages/core/src/seed/exercises.json` 及 `packages/core/src/metrics/muscleGroups.ts` 严格同步：共 **64 项标准动作**、**20 个精细肌群**、**9 个展示肌群组**、**5 个大区回退标签**。

## 1. 9 展示肌群组与 20 精细肌群

肌群权重：主动肌 `primary = 1.0`、协同肌 `secondary = 0.5`、第三协同 `tertiary = 0.25`。

| 展示组 ID | 中文名 | 周有效组参考 | 覆盖精细肌群（20 区） |
| --- | --- | --- | --- |
| `chest` | 胸 | 10–20 | `chest`（胸大肌） |
| `back` | 背 | 10–20 | `lats`（背阔肌）、`back_mid`（中背）、`traps_upper`（斜方肌上部）、`lower_back`（竖脊肌/下背） |
| `shoulders` | 肩 | 10–20 | `delt_ant`（三角肌前束）、`delt_lat`（三角肌中束）、`delt_post`（三角肌后束） |
| `quads` | 股四 | 10–20 | `quads`（股四头肌） |
| `hamstrings` | 腘绳 | 10–20 | `hamstrings`（腘绳肌） |
| `glutes` | 臀 | 10–20 | `glutes`（臀大肌）、`adductors`（内收肌群）、`abductors`（外展肌群/臀中肌） |
| `arms` | 手臂 | 8–16 | `biceps`（肱二头肌）、`triceps`（肱三头肌）、`forearm`（前臂） |
| `core` | 核心 | 8–16 | `abs_upper`（腹直肌上部）、`abs_lower`（腹直肌下部）、`obliques`（腹斜肌） |
| `calves` | 小腿 | 8–16 | `calves`（小腿：腓肠肌+比目鱼肌） |

大区回退标签（`match_level = 2`，不计入 9 展示组，归入 `unclassified.by_region`）：
- `region_chest`（胸）、`region_back`（背）、`region_shoulder`（肩）、`region_leg`（腿）、`region_arm`（手臂）。

---

## 2. 64 项标准动作总表

| `exercise_id` | 标准中文名 | 常见别名 | 器械 | 主动肌 | 协同肌 |
| --- | --- | --- | --- | --- | --- |
| `bench_press` | 杠铃卧推 | 卧推、平板卧推、平板推胸、胸推 | 杠铃 | `chest` | `delt_ant`, `triceps` |
| `incline_bench_press` | 上斜杠铃卧推 | 上斜卧推、上斜推胸 | 杠铃 | `chest` | `delt_ant`, `triceps` |
| `decline_bench_press` | 下斜杠铃卧推 | 下斜卧推 | 杠铃 | `chest` | `triceps` |
| `dumbbell_bench_press` | 哑铃卧推 | 平板哑铃卧推 | 哑铃 | `chest` | `delt_ant`, `triceps` |
| `incline_dumbbell_press` | 上斜哑铃推胸 | 上斜哑铃卧推 | 哑铃 | `chest`, `delt_ant` | `triceps` |
| `chest_press_machine` | 坐姿器械推胸 | 器械推胸、坐姿推胸器、悍马推胸 | 器械 | `chest` | `delt_ant`, `triceps` |
| `push_up` | 俯卧撑 | 伏地挺身 | 自重 | `chest` | `delt_ant`, `triceps` |
| `dumbbell_fly` | 哑铃飞鸟 | 飞鸟、平躺飞鸟、哑铃飞鸟夹胸 | 哑铃 | `chest` | `delt_ant` |
| `pec_deck` | 蝴蝶机夹胸 | 蝴蝶机、夹胸、器械飞鸟 | 器械 | `chest` | - |
| `cable_crossover` | 龙门架夹胸 | 绳索夹胸、龙门架飞鸟、十字夹胸 | 龙门架 | `chest` | `delt_ant` |
| `dip` | 双杠臂屈伸 | 双杠、臂屈伸、撑双杠 | 自重 | `chest`, `triceps` | `delt_ant` |
| `pull_up` | 引体向上 | 正手引体、引体 | 自重 | `lats`, `back_mid` | `biceps`, `delt_post`, `forearm` |
| `chin_up` | 反手引体向上 | 反手引体 | 自重 | `lats` | `biceps`, `forearm`, `back_mid` |
| `lat_pulldown` | 高位下拉 | 下拉、背部下拉、滑轮下拉 | 器械 | `lats` | `back_mid`, `biceps` |
| `seated_cable_row` | 坐姿绳索划船 | 坐姿划船、器械划船、划船机 | 龙门架/器械 | `back_mid`, `lats` | `biceps`, `delt_post` |
| `shrug` | 耸肩 | 哑铃耸肩、杠铃耸肩 | 哑铃/杠铃 | `traps_upper` | - |
| `face_pull` | 面拉 | 绳索面拉、绳索拉面 | 龙门架 | `delt_post` | `back_mid`, `traps_upper` |
| `straight_arm_pulldown` | 直臂下压 | 直臂下拉 | 龙门架 | `lats` | - |
| `barbell_row` | 杠铃俯身划船 | 杠铃划船、俯身划船、潘德雷划船 | 杠铃 | `back_mid`, `lats` | `delt_post`, `biceps`, `forearm` |
| `dumbbell_row` | 单臂哑铃划船 | 哑铃划船、单臂划船 | 哑铃 | `lats`, `back_mid` | `biceps`, `delt_post` |
| `t_bar_row` | T 杠划船 | T 杆划船、地雷管划船 | 杠铃 | `back_mid`, `lats` | `biceps`, `forearm` |
| `pullover` | 哑铃上拉 | 直臂上拉 | 哑铃 | `chest` | `lats`, `triceps` |
| `overhead_press` | 站姿杠铃推举 | 肩推、杠铃推举、过顶推举、军式推举 | 杠铃 | `delt_ant`, `delt_lat` | `triceps`, `traps_upper` |
| `dumbbell_shoulder_press` | 哑铃推肩 | 哑铃肩推、坐姿推肩 | 哑铃 | `delt_ant`, `delt_lat` | `triceps` |
| `arnold_press` | 阿诺德推举 | 阿诺德推肩 | 哑铃 | `delt_ant`, `delt_lat` | `triceps` |
| `lateral_raise` | 侧平举 | 哑铃侧平举、中束平举 | 哑铃/龙门架/器械 | `delt_lat` | `delt_ant`, `back_mid` |
| `front_raise` | 前平举 | 哑铃前平举、绳索前平举 | 哑铃/龙门架 | `delt_ant` | - |
| `rear_delt_fly` | 俯身飞鸟 | 反向飞鸟、俯身侧平举、蝴蝶机反向 | 哑铃/器械 | `delt_post` | `back_mid` |
| `upright_row` | 直立划船 | 立正划船 | 杠铃/龙门架 | `delt_lat`, `traps_upper` | `delt_ant` |
| `barbell_curl` | 杠铃弯举 | 二头弯举、弯举 | 杠铃 | `biceps` | `forearm` |
| `dumbbell_curl` | 哑铃弯举 | 哑铃交替弯举 | 哑铃 | `biceps` | `forearm` |
| `hammer_curl` | 锤式弯举 | 哑铃锤式弯举 | 哑铃 | `biceps` | `forearm` |
| `preacher_curl` | 牧师凳弯举 | 斜托弯举、传教士弯举 | 杠铃/哑铃 | `biceps` | - |
| `triceps_pushdown` | 绳索下压 | 三头下压、肱三下压器 | 龙门架/器械 | `triceps` | - |
| `skull_crusher` | 仰卧臂屈伸 | 碎颅者、法式卧推 | 杠铃/哑铃 | `triceps` | - |
| `overhead_triceps_extension` | 颈后臂屈伸 | 过头臂屈伸、绳索过头臂屈伸 | 哑铃/龙门架 | `triceps` | - |
| `close_grip_bench_press` | 窄距卧推 | 窄握卧推 | 杠铃 | `triceps`, `chest` | `delt_ant` |
| `wrist_curl` | 腕弯举 | 正握腕弯举、反握腕弯举 | 哑铃/杠铃 | `forearm` | - |
| `back_squat` | 杠铃深蹲 | 深蹲、颈后深蹲 | 杠铃 | `quads` | `glutes`, `adductors`, `hamstrings` |
| `front_squat` | 前蹲 | 颈前深蹲 | 杠铃 | `quads` | `glutes` |
| `goblet_squat` | 高脚杯深蹲 | 壶铃深蹲 | 哑铃/壶铃 | `quads` | `glutes` |
| `hack_squat` | 哈克深蹲 | 哈克机 | 器械 | `quads` | `glutes` |
| `leg_press` | 腿举 | 倒蹬、腿部推举、蹬腿 | 器械 | `quads` | `glutes`, `hamstrings` |
| `leg_extension` | 腿屈伸 | 腿部伸展、腿屈伸机 | 器械 | `quads` | - |
| `leg_curl` | 腿弯举 | 俯卧腿弯举、坐姿腿弯举、腿部弯举 | 器械 | `hamstrings` | `calves` |
| `lunge` | 弓步 | 弓箭步、箭步蹲、弓步蹲、跨步蹲 | 哑铃/杠铃/自重 | `quads`, `glutes` | `hamstrings`, `adductors` |
| `bulgarian_split_squat` | 保加利亚分腿蹲 | 保加利亚蹲、后脚抬高分腿蹲、RFESS | 哑铃/自重 | `quads`, `glutes` | `hamstrings` |
| `hip_thrust` | 臀推 | 杠铃臀推、臀冲 | 杠铃 | `glutes` | `hamstrings`, `calves` |
| `glute_bridge` | 臀桥 | 杠铃臀桥 | 杠铃/自重 | `glutes` | `hamstrings`, `calves` |
| `rdl` | 罗马尼亚硬拉 | RDL、直腿硬拉 | 杠铃 | `hamstrings`, `glutes` | `lower_back`, `adductors` |
| `deadlift` | 硬拉 | 传统硬拉、起杠 | 杠铃 | `glutes`, `hamstrings` | `lower_back`, `lats`, `back_mid`, `forearm`, `quads` |
| `back_extension` | 山羊挺身 | 罗马椅挺身、背部伸展、山羊式 | 自重 | `lower_back`, `glutes` | `hamstrings` |
| `good_morning` | 俯身挺背 | 早安式、早安鞠躬 | 杠铃 | `hamstrings`, `lower_back` | `glutes` |
| `sumo_deadlift` | 相扑硬拉 | 相扑式硬拉、宽站距硬拉 | 杠铃 | `glutes`, `hamstrings` | `adductors`, `quads`, `lower_back` |
| `trap_bar_deadlift` | 六角杠硬拉 | 环形杠硬拉、Trap bar DL | 六角杠 | `quads`, `glutes`, `hamstrings` | `lower_back` |
| `calf_raise` | 提踵 | 小腿举踵、站姿提踵、坐姿提踵 | 器械/自重 | `calves` | - |
| `hip_abduction` | 髋外展 | 夹腿机扩腿、臀外展、外展机 | 器械 | `abductors` | `glutes` |
| `hip_adduction` | 髋内收 | 夹腿机夹腿、内收机 | 器械 | `adductors` | - |
| `plank` | 平板支撑 | 棒式、平板 | 自重 | `abs_upper`, `abs_lower` | `obliques` |
| `crunch` | 卷腹 | 仰卧卷腹 | 自重 | `abs_upper` | - |
| `cable_crunch` | 龙门架卷腹 | 绳索卷腹、跪姿卷腹 | 龙门架 | `abs_upper` | - |
| `hanging_leg_raise` | 悬垂举腿 | 举腿、吊杠举腿 | 自重 | `abs_lower` | - |
| `russian_twist` | 俄罗斯转体 | 转体、负重转体 | 自重/负重 | `obliques` | `abs_upper` |
| `ab_wheel` | 健腹轮 | 滚腹轮、腹肌轮 | 器械 | `abs_upper`, `abs_lower` | `obliques`, `lats` |
