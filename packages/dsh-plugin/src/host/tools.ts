import type { Context } from '@deepseek-ai/cordis';
import { defineTool, type ToolDefinition } from '@deepseek-ai/dsh-tools';
import {
  DaySourceSchema,
  ProfilePatchSchema,
  WorkoutAppendInputSchema,
  WorkoutEditInputSchema,
  WorkoutLogInputSchema,
  appendToWorkout,
  assessSession,
  checkNudge,
  computeStatsRange,
  computeWorkoutMetrics,
  createWorkout,
  defaultProfile,
  editWorkout,
  getDayStatesInRange,
  getWeightHistory,
  initDataDir,
  isValidDateKey,
  listWorkouts,
  markRestDay,
  readBodyMetrics,
  readProfile,
  setDayState,
  shiftDateKey,
  toKilograms,
  toLocalDate,
  upsertBodyMetric,
  writeProfile,
} from '@know-fit/core';
import { resolveEffectiveDataDir, type HostSettingsOptions } from './settings.js';

function toJsonValue(value: unknown): Record<string, never> {
  return JSON.parse(JSON.stringify(value)) as Record<string, never>;
}

export function createKnowfitTools(options: HostSettingsOptions = {}): ToolDefinition[] {
  const getNow = options.now ?? (() => new Date());
  const getDataDir = () => {
    const dir = resolveEffectiveDataDir(options);
    initDataDir(dir, getNow());
    return dir;
  };

  const logWorkoutTool = defineTool({
    name: 'knowfit_log_workout',
    description:
      'Log a new strength training session, append exercises to an existing session, or edit an existing session in local Know-Fit Markdown storage. Automatically normalizes exercises, backfills bodyweight for bodyweight movements, computes completeness, tonnage volume, weighted muscle sets, and volume hook.',
    parameters: {
      mode: {
        type: 'string',
        enum: ['log', 'append', 'edit'],
        description: 'Operation mode: log (create new), append (add exercises), or edit (replace fields/exercises). Defaults to log.',
      },
      session_id: {
        type: 'string',
        description: 'Existing workout session ID (required when mode is append or edit).',
      },
      date: {
        type: 'string',
        description: 'Workout date in YYYY-MM-DD format.',
      },
      day_hint: {
        type: 'string',
        description: 'Relative date hint such as today, yesterday, 今天, 昨天.',
      },
      split_label: {
        type: 'string',
        description: 'Training split label such as 推日, 拉日, 腿日, 上肢, 下肢.',
      },
      notes: {
        type: 'string',
        description: 'Optional session notes.',
      },
      exercises: {
        type: 'array',
        description: 'List of exercises and their sets.',
        items: {
          type: 'object',
          additionalProperties: true,
          properties: {
            raw_name: {
              type: 'string',
              description: 'Exercise name as mentioned by the user.',
            },
            name: {
              type: 'string',
              description: 'Alias for raw_name.',
            },
            sets: {
              type: 'array',
              description: 'List of sets for this exercise.',
              items: {
                type: 'object',
                additionalProperties: true,
                properties: {
                  weight_kg: { type: 'number' },
                  weight: { type: 'number' },
                  unit: { type: 'string', enum: ['kg', 'lb'] },
                  reps: { type: 'integer' },
                  set_type: { type: 'string', enum: ['warmup', 'working'] },
                  rpe: { type: 'number' },
                  is_inferred: { type: 'boolean' },
                  bodyweight_kg: { type: 'number' },
                  tags: {
                    type: 'array',
                    items: {
                      type: 'string',
                      enum: ['failure', 'drop_set', 'rest_pause', 'bodyweight', 'assisted'],
                    },
                  },
                  notes: { type: 'string' },
                },
              },
            },
          },
        },
      },
    },
    output: {
      schema: { type: 'json' },
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
      presentationMeta: (_args, value) => value,
    },
    isConcurrencySafe: () => false,
    async execute(args) {
      const dataDir = getDataDir();
      const now = getNow();
      const mode = args.mode ?? 'log';

      if (mode === 'append') {
        const id = args.session_id?.trim();
        if (!id) {
          throw new Error('session_id is required when mode is "append"');
        }
        const parsed = WorkoutAppendInputSchema.parse({
          id,
          split_label: args.split_label,
          notes: args.notes,
          exercises: args.exercises ?? [],
        });
        const record = appendToWorkout(dataDir, id, parsed, now);
        const metrics = computeWorkoutMetrics(dataDir, record.workout);
        return toJsonValue({
          mode,
          file: record.file,
          workout: record.workout,
          metrics,
        });
      }

      if (mode === 'edit') {
        const id = args.session_id?.trim();
        if (!id) {
          throw new Error('session_id is required when mode is "edit"');
        }
        const parsed = WorkoutEditInputSchema.parse({
          id,
          date: args.date,
          day_hint: args.day_hint,
          split_label: args.split_label,
          notes: args.notes,
          exercises: args.exercises,
        });
        const record = editWorkout(dataDir, id, parsed, now);
        const metrics = computeWorkoutMetrics(dataDir, record.workout);
        return toJsonValue({
          mode,
          file: record.file,
          workout: record.workout,
          metrics,
        });
      }

      const parsed = WorkoutLogInputSchema.parse({
        id: args.session_id,
        date: args.date,
        day_hint: args.day_hint,
        split_label: args.split_label,
        notes: args.notes,
        exercises: args.exercises ?? [],
      });
      const record = createWorkout(dataDir, parsed, now);
      const metrics = computeWorkoutMetrics(dataDir, record.workout);
      return toJsonValue({
        mode: 'log',
        file: record.file,
        workout: record.workout,
        metrics,
      });
    },
  });

  const getStatsTool = defineTool({
    name: 'knowfit_get_stats',
    description:
      'Compute deterministic strength-training statistics over a YYYY-MM-DD date range: daily tonnage and hard sets, 20-region and 9-display-group weighted sets against prorated weekly bands, contributing exercises, previous-period comparison, and body weight curve.',
    parameters: {
      from: {
        type: 'string',
        description: 'Range start date (YYYY-MM-DD). Defaults to 6 days before `to` (7-day window).',
      },
      to: {
        type: 'string',
        description: 'Range end date (YYYY-MM-DD). Defaults to today.',
      },
    },
    output: {
      schema: { type: 'json' },
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
      presentationMeta: (_args, value) => value,
    },
    isConcurrencySafe: () => true,
    async execute(args) {
      const dataDir = getDataDir();
      const today = toLocalDate(getNow());
      const to = args.to?.trim() || today;
      const from = args.from?.trim() || shiftDateKey(to, -6);
      const stats = computeStatsRange(dataDir, { from, to });
      return toJsonValue(stats);
    },
  });

  const assessSessionTool = defineTool({
    name: 'knowfit_assess_session',
    description:
      'Run deterministic v2 multi-signal session assessment (e1RM trend, 4-week rolling muscle group volume, tonnage hook, coverage) and generate recommended fitness knowledge search queries for a workout session.',
    parameters: {
      session_id: {
        type: 'string',
        description: 'Workout session ID to assess. If omitted, assesses the most recent workout.',
      },
    },
    output: {
      schema: { type: 'json' },
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
      presentationMeta: (_args, value) => value,
    },
    isConcurrencySafe: () => true,
    async execute(args) {
      const dataDir = getDataDir();
      let sessionId = args.session_id?.trim();
      if (!sessionId) {
        const latest = listWorkouts(dataDir, { limit: 1 })[0];
        if (!latest) {
          throw new Error('No workouts found to assess');
        }
        sessionId = latest.workout.id;
      }
      const assessment = assessSession(dataDir, sessionId);
      return toJsonValue(assessment);
    },
  });

  const manageProfileTool = defineTool({
    name: 'knowfit_manage_profile',
    description:
      'Read or update the Know-Fit training profile, log body weight / body fat metrics, query weight history, mark rest or unlogged calendar days, query day states, or check inactivity / incomplete workout nudges.',
    parameters: {
      action: {
        type: 'string',
        required: true,
        enum: [
          'get',
          'update_profile',
          'log_weight',
          'weight_history',
          'mark_rest',
          'mark_unlogged',
          'day_states',
          'nudge',
        ],
        description: 'Profile / body-metric / calendar action to perform.',
      },
      height_cm: { type: 'number', description: 'User height in cm.' },
      goal: { type: 'string', description: 'Training goal such as 增肌, 减脂, 力量.' },
      training_frequency: { type: 'integer', description: 'Weekly training days (1-14).' },
      default_rpe: { type: 'number', description: 'Default assumed RPE (7-10).' },
      training_started_on: { type: 'string', description: 'Training start date (YYYY-MM-DD).' },
      unit_pref: { type: 'string', enum: ['kg', 'lb'], description: 'Preferred weight unit.' },
      weight: { type: 'number', description: 'Body weight value for log_weight.' },
      unit: { type: 'string', enum: ['kg', 'lb'], description: 'Unit for log_weight (defaults to kg).' },
      body_fat_pct: { type: 'number', description: 'Optional body fat percentage (1-75).' },
      date: { type: 'string', description: 'Target date (YYYY-MM-DD).' },
      reason: { type: 'string', description: 'Optional reason when marking a rest day.' },
      source: { type: 'string', enum: ['user', 'plan', 'import'], description: 'Day state source.' },
      from: { type: 'string', description: 'Range start date (YYYY-MM-DD) for day_states or weight_history.' },
      to: { type: 'string', description: 'Range end date (YYYY-MM-DD) for day_states or weight_history.' },
      weeks: { type: 'integer', description: 'Number of weeks for weight_history (1-52).' },
    },
    output: {
      schema: { type: 'json' },
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
      presentationMeta: (_args, value) => value,
    },
    isConcurrencySafe: (args) =>
      args.action === 'get' ||
      args.action === 'weight_history' ||
      args.action === 'day_states' ||
      args.action === 'nudge',
    async execute(args) {
      const dataDir = getDataDir();
      const now = getNow();
      const today = toLocalDate(now);

      switch (args.action) {
        case 'get': {
          const profile = readProfile(dataDir) ?? defaultProfile(now);
          const metrics = readBodyMetrics(dataDir);
          return toJsonValue({
            action: 'get',
            data_dir: dataDir,
            profile,
            latest_weight: metrics.at(-1) ?? null,
          });
        }

        case 'update_profile': {
          const patch = ProfilePatchSchema.parse({
            height_cm: args.height_cm,
            goal: args.goal,
            training_frequency: args.training_frequency,
            default_rpe: args.default_rpe,
            training_started_on: args.training_started_on,
            unit_pref: args.unit_pref,
          });
          const current = readProfile(dataDir) ?? defaultProfile(now);
          const saved = writeProfile(dataDir, {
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
          });
          return toJsonValue({
            action: 'update_profile',
            file: saved.file,
            profile: saved.profile,
          });
        }

        case 'log_weight': {
          if (args.weight === undefined || args.weight <= 0) {
            throw new Error('weight must be a positive number for log_weight');
          }
          const date = args.date?.trim() || today;
          if (!isValidDateKey(date)) {
            throw new Error(`Invalid date: ${date}`);
          }
          const unit = args.unit ?? 'kg';
          const converted = toKilograms(args.weight, unit, false);
          const saved = upsertBodyMetric(dataDir, {
            date,
            weight_kg: converted.weight_kg!,
            body_fat_pct: args.body_fat_pct ?? null,
          });
          return toJsonValue({
            action: 'log_weight',
            ...saved,
          });
        }

        case 'weight_history': {
          const history = getWeightHistory(dataDir, {
            weeks: args.weeks,
            from: args.from,
            to: args.to,
            now,
          });
          return toJsonValue({
            action: 'weight_history',
            ...history,
          });
        }

        case 'mark_rest': {
          const date = args.date?.trim() || today;
          const source = DaySourceSchema.parse(args.source ?? 'user');
          const res = markRestDay(dataDir, {
            date,
            reason: args.reason ?? null,
            source,
          });
          return toJsonValue({
            action: 'mark_rest',
            ...res,
          });
        }

        case 'mark_unlogged': {
          const date = args.date?.trim() || today;
          if (!isValidDateKey(date)) {
            throw new Error(`Invalid date: ${date}`);
          }
          const source = DaySourceSchema.parse(args.source ?? 'user');
          const workouts = listWorkouts(dataDir, { from: date, to: date });
          if (workouts.length > 0) {
            return toJsonValue({
              action: 'mark_unlogged',
              date,
              status: 'unlogged',
              source,
              written: false,
              conflict: 'trained',
            });
          }
          setDayState(dataDir, date, { status: 'unlogged', source });
          return toJsonValue({
            action: 'mark_unlogged',
            date,
            status: 'unlogged',
            source,
            written: true,
            conflict: null,
          });
        }

        case 'day_states': {
          const to = args.to?.trim() || today;
          const from = args.from?.trim() || shiftDateKey(to, -29);
          const states = getDayStatesInRange(dataDir, from, to);
          return toJsonValue({
            action: 'day_states',
            ...states,
          });
        }

        case 'nudge': {
          const asOf = args.date?.trim() || today;
          const report = checkNudge(dataDir, asOf, now);
          return toJsonValue({
            action: 'nudge',
            ...report,
          });
        }
      }
    },
  });

  return [logWorkoutTool, getStatsTool, assessSessionTool, manageProfileTool];
}

export function registerKnowfitTools(ctx: Context, options: HostSettingsOptions = {}): () => void {
  const tools = createKnowfitTools(options);
  const disposers = tools.map((tool) => ctx.tools.register(tool));
  return () => {
    for (const dispose of disposers.reverse()) {
      dispose();
    }
  };
}
