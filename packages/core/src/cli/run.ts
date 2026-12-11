import { ZodError } from 'zod';
import { isValidDateKey, resolveDate, toLocalDate } from '../extraction/dates.js';
import { normalizeExerciseName } from '../extraction/normalize.js';
import { toKilograms } from '../extraction/units.js';
import { isBodyweightExercise } from '../metrics/bodyweight.js';
import { countWorkingSets } from '../metrics/hardSets.js';
import { computeVolume } from '../metrics/volume.js';
import { loadSeed } from '../seed/load.js';
import {
  assessSession,
  checkNudge,
  computeStatsRange,
  computeWorkoutMetrics,
  getDayStatesInRange,
  markRestDay,
} from '../storage/analytics.js';
import {
  getWeightHistory,
  readBodyMetrics,
  upsertBodyMetric,
} from '../storage/bodyMetrics.js';
import { DaySourceSchema, setDayState } from '../storage/dayStates.js';
import { resolveDataDir } from '../storage/paths.js';
import {
  ProfilePatchSchema,
  defaultProfile,
  initDataDir,
  readProfile,
  writeProfile,
} from '../storage/profile.js';
import {
  WorkoutAppendInputSchema,
  WorkoutEditInputSchema,
  WorkoutLogInputSchema,
  appendToWorkout,
  createWorkout,
  deleteWorkoutById,
  editWorkout,
  findWorkoutById,
  listWorkouts,
} from '../storage/workouts.js';
import {
  CliError,
  getStringFlag,
  parseArgs,
  parseNumberFlag,
  readJsonPayload,
  requireStringFlag,
  type CliEnvelope,
} from './args.js';

export const CLI_VERSION = '0.1.0';

const COMMAND_HELP = {
  version: CLI_VERSION,
  global_options: ['--dir <path>', '--help', '--version'],
  commands: [
    'init',
    'profile get',
    'profile set --json <json> | --file <path>',
    'normalize --names <a,b> | --json <json-array> | --file <path>',
    'workout log --json <json> | --file <path>',
    'workout append --id <id> --json <json> | --file <path>',
    'workout edit --id <id> --json <json> | --file <path>',
    'workout get --id <id>',
    'workout list [--from YYYY-MM-DD] [--to YYYY-MM-DD] [--limit N]',
    'workout delete --id <id>',
    'day rest --date YYYY-MM-DD [--reason <text>] [--source user|plan|import]',
    'day unlogged --date YYYY-MM-DD [--source user|plan|import]',
    'day states --from YYYY-MM-DD --to YYYY-MM-DD',
    'weight log --weight <number> [--unit kg|lb] [--date YYYY-MM-DD] [--body-fat <pct>]',
    'weight history [--weeks 8] [--from YYYY-MM-DD] [--to YYYY-MM-DD]',
    'stats --from YYYY-MM-DD --to YYYY-MM-DD',
    'assess --session <id>',
    'nudge [--date YYYY-MM-DD]',
  ],
};

function handleProfile(
  sub: string | undefined,
  flags: Record<string, string | boolean>,
  dataDir: string,
  now: Date,
): unknown {
  if (sub === 'get') {
    const profile = readProfile(dataDir);
    const metrics = readBodyMetrics(dataDir);
    return {
      data_dir: dataDir,
      profile,
      latest_weight: metrics.at(-1) ?? null,
    };
  }

  if (sub === 'set') {
    const payload = readJsonPayload(
      flags,
      'Use: knowfit profile set --json \'{"goal":"增肌","default_rpe":8}\' or --file profile.json',
    );
    const patch = ProfilePatchSchema.parse(payload);
    const current = readProfile(dataDir) ?? defaultProfile(now);
    const next = {
      height_cm: patch.height_cm !== undefined ? patch.height_cm : current.height_cm,
      goal: patch.goal !== undefined ? patch.goal : current.goal,
      training_frequency:
        patch.training_frequency !== undefined
          ? patch.training_frequency
          : current.training_frequency,
      default_rpe: patch.default_rpe !== undefined ? patch.default_rpe : current.default_rpe,
      training_started_on:
        patch.training_started_on !== undefined
          ? patch.training_started_on
          : current.training_started_on,
      unit_pref: patch.unit_pref !== undefined ? patch.unit_pref : current.unit_pref,
      updated_at: now.toISOString(),
    };
    const saved = writeProfile(dataDir, next);

    let bodyMetricRecorded = null;
    if (patch.weight_kg !== undefined) {
      const dateFlag = getStringFlag(flags, 'date');
      const metricDate = patch.date ?? dateFlag ?? toLocalDate(now);
      if (!isValidDateKey(metricDate)) {
        throw new CliError(
          'INVALID_DATE',
          `Invalid date "${metricDate}"`,
          'Use YYYY-MM-DD format for --date',
        );
      }
      bodyMetricRecorded = upsertBodyMetric(dataDir, {
        date: metricDate,
        weight_kg: patch.weight_kg,
        body_fat_pct: patch.body_fat_pct ?? null,
      }).entry;
    }

    return {
      file: saved.file,
      profile: saved.profile,
      body_metric_recorded: bodyMetricRecorded,
    };
  }

  throw new CliError(
    'UNKNOWN_SUBCOMMAND',
    `Unknown profile subcommand: ${sub ?? '(none)'}`,
    'Use "knowfit profile get" or "knowfit profile set --json ..."',
  );
}

function handleNormalize(flags: Record<string, string | boolean>): unknown {
  const namesFlag = getStringFlag(flags, 'names');
  let rawNames: string[];

  if (namesFlag !== undefined) {
    rawNames = namesFlag
      .split(/[,，]/)
      .map((s) => s.trim())
      .filter(Boolean);
  } else {
    const payload = readJsonPayload(
      flags,
      'Use --names "平板卧推,哑铃划船" or --json \'["平板卧推","哑铃划船"]\'',
    );
    if (!Array.isArray(payload) || !payload.every((item) => typeof item === 'string')) {
      throw new CliError(
        'INVALID_INPUT',
        'JSON payload for normalize must be an array of strings',
        'Example: knowfit normalize --json \'["平板卧推","哑铃划船"]\'',
      );
    }
    rawNames = payload;
  }

  if (rawNames.length === 0) {
    throw new CliError(
      'EMPTY_INPUT',
      'At least one exercise name is required',
      'Example: knowfit normalize --names "平板卧推,哑铃划船"',
    );
  }

  const seed = loadSeed();
  const byId = new Map(seed.exercises.map((e) => [e.id, e]));

  const results = rawNames.map((raw_name) => {
    const res = normalizeExerciseName(raw_name);
    const meta = res.exercise_id ? byId.get(res.exercise_id) : undefined;
    return {
      raw_name,
      exercise_id: res.exercise_id,
      name_zh: res.name_zh,
      region_fallback: res.region_fallback,
      level: res.level,
      is_bodyweight: isBodyweightExercise(res.exercise_id),
      primary_muscles: meta?.primary_muscles ?? [],
      secondary_muscles: meta?.secondary_muscles ?? [],
      tertiary_muscles: meta?.tertiary_muscles ?? [],
    };
  });

  return { results };
}

function handleWorkout(
  sub: string | undefined,
  flags: Record<string, string | boolean>,
  dataDir: string,
  now: Date,
): unknown {
  if (sub === 'log') {
    const payload = readJsonPayload(
      flags,
      'Use: knowfit workout log --json \'{"date":"2026-12-11","exercises":[...]}\' or --file workout.json',
    );
    const input = WorkoutLogInputSchema.parse(payload);
    const record = createWorkout(dataDir, input, now);
    const metrics = computeWorkoutMetrics(dataDir, record.workout);
    return {
      file: record.file,
      workout: record.workout,
      metrics,
    };
  }

  if (sub === 'append') {
    const payload = readJsonPayload(
      flags,
      'Use: knowfit workout append --id <id> --json \'{"exercises":[...]}\'',
    );
    const input = WorkoutAppendInputSchema.parse(payload);
    const id = getStringFlag(flags, 'id')?.trim() || input.id;
    if (!id) {
      throw new CliError(
        'MISSING_REQUIRED_OPTION',
        'Missing workout --id for append',
        'Pass --id <workout_id> or include "id" in JSON input',
      );
    }
    const record = appendToWorkout(dataDir, id, input, now);
    const metrics = computeWorkoutMetrics(dataDir, record.workout);
    return {
      file: record.file,
      workout: record.workout,
      metrics,
    };
  }

  if (sub === 'edit') {
    const payload = readJsonPayload(
      flags,
      'Use: knowfit workout edit --id <id> --json \'{"split_label":"推日","exercises":[...]}\'',
    );
    const input = WorkoutEditInputSchema.parse(payload);
    const id = getStringFlag(flags, 'id')?.trim() || input.id;
    if (!id) {
      throw new CliError(
        'MISSING_REQUIRED_OPTION',
        'Missing workout --id for edit',
        'Pass --id <workout_id> or include "id" in JSON input',
      );
    }
    const record = editWorkout(dataDir, id, input, now);
    const metrics = computeWorkoutMetrics(dataDir, record.workout);
    return {
      file: record.file,
      workout: record.workout,
      metrics,
    };
  }

  if (sub === 'get') {
    const id = requireStringFlag(flags, 'id', 'Use: knowfit workout get --id <workout_id>');
    const record = findWorkoutById(dataDir, id);
    if (!record) {
      throw new CliError('NOT_FOUND', `Workout not found: ${id}`, 'Run "knowfit workout list" to inspect available IDs');
    }
    const metrics = computeWorkoutMetrics(dataDir, record.workout);
    return {
      file: record.file,
      workout: record.workout,
      metrics,
    };
  }

  if (sub === 'list') {
    const from = getStringFlag(flags, 'from');
    const to = getStringFlag(flags, 'to');
    if (from && !isValidDateKey(from)) {
      throw new CliError('INVALID_DATE', `Invalid --from date "${from}"`, 'Use YYYY-MM-DD format');
    }
    if (to && !isValidDateKey(to)) {
      throw new CliError('INVALID_DATE', `Invalid --to date "${to}"`, 'Use YYYY-MM-DD format');
    }
    if (from && to && from > to) {
      throw new CliError('INVALID_RANGE', '--from must be on or before --to', 'Swap or adjust --from and --to');
    }
    const limitNum = parseNumberFlag(flags, 'limit', 'Provide a non-negative integer for --limit');
    if (limitNum !== undefined && (!Number.isInteger(limitNum) || limitNum < 0)) {
      throw new CliError('INVALID_NUMBER', '--limit must be a non-negative integer', 'Example: --limit 10');
    }
    const allMatching = listWorkouts(dataDir, { from, to });
    const sliced = limitNum !== undefined ? allMatching.slice(0, limitNum) : allMatching;
    return {
      total: allMatching.length,
      workouts: sliced.map(({ file, workout }) => {
        const sets = workout.exercises.flatMap((e) => e.sets);
        const vol = computeVolume(sets);
        return {
          id: workout.id,
          date: workout.date,
          split_label: workout.split_label,
          status: workout.status,
          missing_fields: workout.missing_fields,
          exercise_count: workout.exercises.length,
          working_sets: vol.working_sets,
          hard_sets: countWorkingSets(sets),
          total_volume_kg: vol.total_kg,
          file,
        };
      }),
    };
  }

  if (sub === 'delete') {
    const id = requireStringFlag(flags, 'id', 'Use: knowfit workout delete --id <workout_id>');
    return deleteWorkoutById(dataDir, id);
  }

  throw new CliError(
    'UNKNOWN_SUBCOMMAND',
    `Unknown workout subcommand: ${sub ?? '(none)'}`,
    'Use one of: log, append, edit, get, list, delete',
  );
}

function handleDay(
  sub: string | undefined,
  flags: Record<string, string | boolean>,
  dataDir: string,
): unknown {
  if (sub === 'rest') {
    const date = requireStringFlag(
      flags,
      'date',
      'Use: knowfit day rest --date YYYY-MM-DD [--reason planned_rest]',
    );
    if (!isValidDateKey(date)) {
      throw new CliError('INVALID_DATE', `Invalid --date "${date}"`, 'Use YYYY-MM-DD format');
    }
    const reason = getStringFlag(flags, 'reason') ?? null;
    const rawSource = getStringFlag(flags, 'source') ?? 'user';
    const source = DaySourceSchema.parse(rawSource);
    return markRestDay(dataDir, { date, reason, source });
  }

  if (sub === 'unlogged') {
    const date = requireStringFlag(flags, 'date', 'Use: knowfit day unlogged --date YYYY-MM-DD');
    if (!isValidDateKey(date)) {
      throw new CliError('INVALID_DATE', `Invalid --date "${date}"`, 'Use YYYY-MM-DD format');
    }
    const rawSource = getStringFlag(flags, 'source') ?? 'user';
    const source = DaySourceSchema.parse(rawSource);
    const workouts = listWorkouts(dataDir, { from: date, to: date });
    if (workouts.length > 0) {
      return { date, status: 'unlogged', source, written: false, conflict: 'trained' };
    }
    setDayState(dataDir, date, { status: 'unlogged', source });
    return { date, status: 'unlogged', source, written: true, conflict: null };
  }

  if (sub === 'states') {
    const from = requireStringFlag(
      flags,
      'from',
      'Use: knowfit day states --from YYYY-MM-DD --to YYYY-MM-DD',
    );
    const to = requireStringFlag(
      flags,
      'to',
      'Use: knowfit day states --from YYYY-MM-DD --to YYYY-MM-DD',
    );
    return getDayStatesInRange(dataDir, from, to);
  }

  throw new CliError(
    'UNKNOWN_SUBCOMMAND',
    `Unknown day subcommand: ${sub ?? '(none)'}`,
    'Use "knowfit day rest", "knowfit day unlogged", or "knowfit day states"',
  );
}

function handleWeight(
  sub: string | undefined,
  flags: Record<string, string | boolean>,
  dataDir: string,
  now: Date,
): unknown {
  if (sub === 'log') {
    const rawWeight = parseNumberFlag(
      flags,
      'weight',
      'Use: knowfit weight log --weight 75.2 [--date YYYY-MM-DD] [--body-fat 15.5]',
    );
    if (rawWeight === undefined || rawWeight <= 0) {
      throw new CliError(
        'INVALID_WEIGHT',
        'Option --weight must be a positive number',
        'Example: knowfit weight log --weight 75.2',
      );
    }
    const unitRaw = getStringFlag(flags, 'unit') ?? 'kg';
    if (unitRaw !== 'kg' && unitRaw !== 'lb') {
      throw new CliError('INVALID_UNIT', `Unsupported unit "${unitRaw}"`, 'Use --unit kg or --unit lb');
    }
    const converted = toKilograms(rawWeight, unitRaw, false);
    const rawDate = getStringFlag(flags, 'date');
    let date: string;
    if (rawDate) {
      if (!isValidDateKey(rawDate)) {
        throw new CliError('INVALID_DATE', `Invalid --date "${rawDate}"`, 'Use YYYY-MM-DD format');
      }
      date = rawDate;
    } else {
      date = resolveDate(null, now);
    }
    const bodyFat = parseNumberFlag(
      flags,
      'body-fat',
      'Provide a valid body fat percentage, e.g. --body-fat 15.2',
    );
    return upsertBodyMetric(dataDir, {
      date,
      weight_kg: converted.weight_kg!,
      body_fat_pct: bodyFat ?? null,
    });
  }

  if (sub === 'history') {
    const weeks = parseNumberFlag(flags, 'weeks', 'Provide an integer number of weeks, e.g. --weeks 8');
    const from = getStringFlag(flags, 'from');
    const to = getStringFlag(flags, 'to');
    if (from && !isValidDateKey(from)) {
      throw new CliError('INVALID_DATE', `Invalid --from date "${from}"`, 'Use YYYY-MM-DD format');
    }
    if (to && !isValidDateKey(to)) {
      throw new CliError('INVALID_DATE', `Invalid --to date "${to}"`, 'Use YYYY-MM-DD format');
    }
    if (from && to && from > to) {
      throw new CliError('INVALID_RANGE', '--from must be on or before --to', 'Adjust --from and --to');
    }
    return getWeightHistory(dataDir, { weeks, from, to, now });
  }

  throw new CliError(
    'UNKNOWN_SUBCOMMAND',
    `Unknown weight subcommand: ${sub ?? '(none)'}`,
    'Use "knowfit weight log" or "knowfit weight history"',
  );
}

function toFailure(error: unknown): CliEnvelope {
  if (error instanceof CliError) {
    return {
      ok: false,
      error: {
        code: error.code,
        message: error.message,
        hint: error.hint,
      },
    };
  }
  if (error instanceof ZodError) {
    const first = error.issues[0];
    const path = first?.path.join('.') || 'input';
    return {
      ok: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: `${path}: ${first?.message ?? error.message}`,
        hint: 'Check field types and required keys against the CLI schema',
      },
    };
  }
  const message = error instanceof Error ? error.message : String(error);
  const code = message.includes('not found')
    ? 'NOT_FOUND'
    : message.includes('exceeds maximum')
      ? 'RANGE_TOO_LARGE'
      : message.includes('Invalid')
        ? 'INVALID_INPUT'
        : 'INTERNAL_ERROR';
  return {
    ok: false,
    error: {
      code,
      message,
      hint: 'Run "knowfit --help" to inspect supported commands and options',
    },
  };
}

export function runCli(
  argv: string[],
  env: NodeJS.ProcessEnv = process.env,
  now: Date = new Date(),
): { exitCode: number; output: CliEnvelope } {
  try {
    const { positionals, flags } = parseArgs(argv);

    if (flags.version) {
      return { exitCode: 0, output: { ok: true, data: { version: CLI_VERSION } } };
    }
    if (flags.help || positionals.length === 0) {
      return { exitCode: 0, output: { ok: true, data: COMMAND_HELP } };
    }

    const dataDir = resolveDataDir(getStringFlag(flags, 'dir'), env);
    const [command, sub] = positionals;

    switch (command) {
      case 'init':
        return { exitCode: 0, output: { ok: true, data: initDataDir(dataDir, now) } };

      case 'profile':
        return { exitCode: 0, output: { ok: true, data: handleProfile(sub, flags, dataDir, now) } };

      case 'normalize':
        return { exitCode: 0, output: { ok: true, data: handleNormalize(flags) } };

      case 'workout':
        return { exitCode: 0, output: { ok: true, data: handleWorkout(sub, flags, dataDir, now) } };

      case 'day':
        return { exitCode: 0, output: { ok: true, data: handleDay(sub, flags, dataDir) } };

      case 'weight':
        return { exitCode: 0, output: { ok: true, data: handleWeight(sub, flags, dataDir, now) } };

      case 'stats': {
        const from = requireStringFlag(
          flags,
          'from',
          'Use: knowfit stats --from YYYY-MM-DD --to YYYY-MM-DD',
        );
        const to = requireStringFlag(
          flags,
          'to',
          'Use: knowfit stats --from YYYY-MM-DD --to YYYY-MM-DD',
        );
        return { exitCode: 0, output: { ok: true, data: computeStatsRange(dataDir, { from, to }) } };
      }

      case 'assess': {
        const sessionId =
          getStringFlag(flags, 'session')?.trim() || getStringFlag(flags, 'id')?.trim();
        if (!sessionId) {
          throw new CliError(
            'MISSING_REQUIRED_OPTION',
            'Missing required option --session',
            'Use: knowfit assess --session <workout_id>',
          );
        }
        return { exitCode: 0, output: { ok: true, data: assessSession(dataDir, sessionId) } };
      }

      case 'nudge': {
        const asOf = getStringFlag(flags, 'date');
        if (asOf && !isValidDateKey(asOf)) {
          throw new CliError('INVALID_DATE', `Invalid --date "${asOf}"`, 'Use YYYY-MM-DD format');
        }
        return { exitCode: 0, output: { ok: true, data: checkNudge(dataDir, asOf, now) } };
      }

      default:
        throw new CliError(
          'UNKNOWN_COMMAND',
          `Unknown command: ${command}`,
          'Run "knowfit --help" to list all supported commands',
        );
    }
  } catch (error) {
    return { exitCode: 1, output: toFailure(error) };
  }
}
