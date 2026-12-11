# know-fit-skills

Multi-agent Skills, deterministic local strength-training engine (`@know-fit/core`), local Markdown/JSON storage, and zero-dependency single-file CLI (`dist/knowfit.mjs`).

## Requirements

- Node.js `>=22.22.0`
- pnpm `12.x`

## Quick Start

```bash
pnpm install
pnpm build
pnpm verify
```

`pnpm build` compiles `@know-fit/core` and bundles the self-contained ESM CLI to `dist/knowfit.mjs` (ignored in Git and rebuilt deterministically for distribution / copying to `skills/*/scripts/knowfit.mjs` in later milestones).

## Local Data Directory

Resolution priority:

1. `--dir <path>` CLI option
2. `KNOWFIT_DATA_DIR` environment variable
3. `~/know-fit-data`

Files managed inside the data directory:

- `profile.md` — YAML frontmatter + readable Markdown profile summary
- `workouts/YYYY-MM-DD-<slug>-<id>.md` — YAML frontmatter single source of truth + auto-rendered Markdown set tables
- `body-metrics.jsonl` — daily deduplicated body weight / body fat records sorted ascending by date
- `day-states.json` — explicit `rest` / `unlogged` day marks keyed by `YYYY-MM-DD`

## CLI Commands

All commands print strict JSON to stdout (`{ "ok": true, "data": ... }` on success; `{ "ok": false, "error": { "code", "message", "hint" } }` with non-zero exit code on failure).

- `knowfit init [--dir <path>]`
- `knowfit profile get | set --json '<json>' | --file <path>`
- `knowfit normalize --names '平板卧推,哑铃划船' | --json '[...]'`
- `knowfit workout log | append | edit | get | list | delete`
- `knowfit day rest --date YYYY-MM-DD [--reason '...'] | unlogged | states --from YYYY-MM-DD --to YYYY-MM-DD`
- `knowfit weight log --weight <kg> [--unit kg|lb] [--date YYYY-MM-DD] [--body-fat <pct>] | history [--weeks 8]`
- `knowfit stats --from YYYY-MM-DD --to YYYY-MM-DD`
- `knowfit assess --session <id>`
- `knowfit nudge [--date YYYY-MM-DD]`
