# know-fit-skills

Cross-platform Agent Skill (`know-fit`), multi-platform Plugin & Marketplace manifests, deterministic local strength-training engine (`@know-fit/core`), and local Markdown/JSON storage with a zero-install built-in calculation script (`skills/know-fit/scripts/knowfit.mjs`).

## Included Skill

- **`skills/know-fit`** — Unified strength-training Skill covering daily workout logging & editing, exercise normalization (64 exercises / 20 muscle regions / 9 display groups), bodyweight backfill, deterministic volume / hard-set / e1RM / multi-signal session assessment, weight & rest-day tracking, remote MCP fitness knowledge Q&A with creator citations, and weekly/monthly training reviews with weak/over-volume muscle group screening, unclassified exercise audit, plateau diagnosis, and structured review reports (`~/know-fit-data/reviews/YYYY-Wxx.md` / `YYYY-MM.md`).

The Skill ships with a synced zero-dependency `scripts/knowfit.mjs` deterministic execution script so any user installing the Skill or Plugin gets immediate zero-install calculation with no build step and no `node_modules`.

## Requirements

- Node.js `>=22.22.0`
- pnpm `12.x` (only needed when developing or rebuilding `@know-fit/core`)

## Installation

### 1. Claude Code (Plugin Marketplace)

```text
/plugin install know-fit --marketplace Garcia456/know-fit-skills
```

Or validate locally from a checkout:

```bash
claude plugin validate .
```

Claude Code reads `.claude-plugin/plugin.json`, `.claude-plugin/marketplace.json`, `.mcp.json`, and `skills/`. Configure `KNOWFIT_MCP_URL`, `KNOWFIT_MCP_TOKEN`, and `KNOWFIT_DATA_DIR` via plugin `userConfig` or environment variables.

### 2. OpenAI Codex

Codex discovers skills from `.agents/skills/` and repo-hosted plugin marketplaces from `.agents/plugins/marketplace.json`. Install skills into your project or home directory with the cross-platform installer below, or register this repository as a local Codex plugin marketplace.

### 3. WorkBuddy / CodeBuddy

See [adapters/workbuddy/README.md](./adapters/workbuddy/README.md) for `.workbuddy-plugin/plugin.json` and `.codebuddy/skills/` (project) / `~/.workbuddy/skills/` (user) paths, or run:

```bash
node adapters/install.mjs --target workbuddy --scope project
```

### 4. DeepSeek Harness (`@know-fit/dsh-plugin`)

DeepSeek Harness users can install the full Host + Web Client dual-half bundle (`packages/dsh-plugin`, package name `@know-fit/dsh-plugin`) with native tools (`knowfit_log_workout`, `knowfit_get_stats`, `knowfit_assess_session`, `knowfit_manage_profile`), system prompt guardrails, optional Streamable HTTP remote knowledge MCP wiring, and the 3-piece React Web UI (right-sidebar 20-region muscle heatmap & calendar editor, rich conversation tool cards, and bundle settings page with MCP connectivity test):

```bash
# Build local bundle from this repo
pnpm install
pnpm build

# Install into a DSH profile and inspect resolved config
dsh plugin --profile knowfit add ./packages/dsh-plugin
dsh --profile knowfit --dump-config
```

You can also register the static DSH Plugin Market index at [adapters/dsh/plugin-index.json](./adapters/dsh/plugin-index.json). See [adapters/dsh/README.md](./adapters/dsh/README.md) for full Web UI and MCP configuration instructions.

### 5. `npx skills` (Agent Skills CLI)

```bash
npx skills add Garcia456/know-fit-skills
```

### 6. Cross-Platform Node Installer (`adapters/install.mjs`)

Zero-dependency installer that writes the canonical skill copy to `<base>/.agents/skills/know-fit` and links (with automatic copy fallback on Windows without admin privileges) or copies to each target:

```bash
# Install for all targets in current project (.agents/skills, .claude/skills, .codebuddy/skills)
node adapters/install.mjs --target all --scope project

# Install for a specific target in a specific project directory
node adapters/install.mjs --target claude --scope project --project-dir /path/to/repo

# Install at user scope (~/.agents/skills, ~/.claude/skills, ~/.workbuddy/skills)
node adapters/install.mjs --target all --scope user

# Force copy instead of symlink/junction, or preview with --dry-run --json
node adapters/install.mjs --target all --scope project --copy
node adapters/install.mjs --target all --scope project --dry-run --json
```

Target mapping:
- `claude` → `.claude/skills/`
- `codex` → reuses `.agents/skills/`
- `workbuddy` → `.codebuddy/skills/` (project) / `~/.workbuddy/skills/` (user)
- `dsh` → reuses `.agents/skills/` (pass `--dsh-mirror` to also mirror `.dsh/skills/`)

## Environment & Remote MCP Configuration

Copy `.env.example` or export the variables below in your shell / plugin settings:

- `KNOWFIT_DATA_DIR` — Local data directory (default: `~/know-fit-data`)
- `KNOWFIT_MCP_URL` — Optional remote Know-Fit Streamable HTTP MCP endpoint
- `KNOWFIT_MCP_TOKEN` — Optional Bearer token for the remote Know-Fit MCP server

Plugin manifests:
- `plugin.json` + `mcp.json` — Agent Plugins 1.0.0 closed schema (`streamable-http` MCP)
- `.claude-plugin/plugin.json` + `.claude-plugin/marketplace.json` + `.mcp.json` — Claude Code (`http` MCP)
- `.agents/plugins/marketplace.json` — Codex repo-level marketplace
- `adapters/workbuddy/.workbuddy-plugin/plugin.json` — WorkBuddy compatibility manifest
- `packages/dsh-plugin/package.json` + `packages/dsh-plugin/cordis.patch.yml` + `adapters/dsh/plugin-index.json` — DeepSeek Harness dual-half bundle & static Plugin Market index

If the remote MCP server is unconfigured or unreachable, all local logging, volume/e1RM calculations, session assessments, and reviews continue offline without fabricating creator citations.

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
- `reviews/YYYY-Wxx.md` / `reviews/YYYY-MM.md` — optional saved weekly/monthly review reports

## Built-in Deterministic Script (`scripts/knowfit.mjs`)

`skills/know-fit/scripts/knowfit.mjs` is the Skill's internal zero-install deterministic calculation script (invoked by the Agent via `node <skill_dir>/scripts/knowfit.mjs <command> [options]`, not a standalone external CLI product). All commands print strict JSON to stdout (`{ "ok": true, "data": ... }` on success; `{ "ok": false, "error": { "code", "message", "hint" } }` with non-zero exit code on failure):

- `init [--dir <path>]`
- `profile get | set --json '<json>' | --file <path>`
- `normalize --names '平板卧推,哑铃划船' | --json '[...]'`
- `workout log | append | edit | get | list | delete`
- `day rest --date YYYY-MM-DD [--reason '...'] | unlogged | states --from YYYY-MM-DD --to YYYY-MM-DD`
- `weight log --weight <kg> [--unit kg|lb] [--date YYYY-MM-DD] [--body-fat <pct>] | history [--weeks 8]`
- `stats --from YYYY-MM-DD --to YYYY-MM-DD`
- `assess --session <id>`
- `nudge [--date YYYY-MM-DD]`

## Development

```bash
pnpm install
pnpm build
pnpm verify
```

`pnpm build` compiles `@know-fit/core`, bundles the zero-dependency ESM script to `dist/knowfit.mjs`, syncs an identical copy to `skills/know-fit/scripts/knowfit.mjs`, and builds `@know-fit/dsh-plugin`. `pnpm verify` runs TypeScript typecheck, ESLint, `scripts/verify-repo.mjs` (bundle sync, single-skill open spec & 6 reference files, Agent Plugins 1.0.0 closed schema, platform manifests, and DSH plugin checks), and the full Vitest suite.

## License

MIT — see [LICENSE](./LICENSE).
