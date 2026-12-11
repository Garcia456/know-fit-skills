import { randomBytes } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import {
  MissingFieldSchema,
  RecordStatusSchema,
  SetDropSchema,
  SetTagSchema,
  type SetDrop,
  type SetTag,
} from '../contracts/extraction.js';
import { isValidDateKey, resolveDate, tryResolveDate } from '../extraction/dates.js';
import { normalizeExerciseName } from '../extraction/normalize.js';
import { computeStatus } from '../extraction/status.js';
import { toKilograms } from '../extraction/units.js';
import { isBodyweightExercise } from '../metrics/bodyweight.js';
import { computeVolume } from '../metrics/volume.js';
import { writeFileAtomic } from './atomic.js';
import { latestWeightOnOrBefore } from './bodyMetrics.js';
import { clearDayState } from './dayStates.js';
import { parseFrontmatter, stringifyFrontmatter } from './frontmatter.js';
import { dataPaths } from './paths.js';

export const StoredSetSchema = z.object({
  weight_kg: z.number().nullable().default(null),
  reps: z.number().int().nonnegative().nullable().default(null),
  set_type: z.enum(['warmup', 'working']).default('working'),
  rpe: z.number().min(1).max(10).nullable().default(null),
  is_inferred: z.boolean().default(false),
  tags: z.array(SetTagSchema).default([]),
  drops: z.array(SetDropSchema).nullable().default(null),
  bodyweight_kg: z.number().positive().nullable().default(null),
  notes: z.string().nullable().default(null),
});

export const StoredExerciseSchema = z.object({
  raw_name: z.string().min(1),
  exercise_id: z.string().nullable().default(null),
  name_zh: z.string().nullable().default(null),
  region_fallback: z.string().nullable().default(null),
  match_level: z.union([z.literal(1), z.literal(2), z.literal(3)]).default(3),
  sets: z.array(StoredSetSchema),
});

export const StoredWorkoutSchema = z.object({
  id: z.string().min(1),
  date: z.string().refine((v) => isValidDateKey(v), 'date must be YYYY-MM-DD'),
  split_label: z.string().nullable().default(null),
  status: RecordStatusSchema,
  missing_fields: z.array(MissingFieldSchema),
  notes: z.string().nullable().default(null),
  created_at: z.string(),
  updated_at: z.string(),
  exercises: z.array(StoredExerciseSchema),
});

export type StoredSet = z.infer<typeof StoredSetSchema>;
export type StoredExercise = z.infer<typeof StoredExerciseSchema>;
export type StoredWorkout = z.infer<typeof StoredWorkoutSchema>;

export interface StoredWorkoutRecord {
  file: string;
  workout: StoredWorkout;
}

const DropInputSchema = z.object({
  weight_kg: z.number().nullable().optional(),
  weight: z.number().nullable().optional(),
  unit: z.enum(['kg', 'lb']).nullable().optional(),
  weight_unit: z.enum(['kg', 'lb']).nullable().optional(),
  reps: z.number().int().nonnegative().nullable().optional(),
});

export const SetInputSchema = z.object({
  weight_kg: z.number().nullable().optional(),
  weight: z.number().nullable().optional(),
  unit: z.enum(['kg', 'lb']).nullable().optional(),
  weight_unit: z.enum(['kg', 'lb']).nullable().optional(),
  reps: z.number().int().nonnegative().nullable().optional(),
  set_type: z.enum(['warmup', 'working']).optional(),
  rpe: z.number().min(1).max(10).nullable().optional(),
  is_inferred: z.boolean().optional(),
  tags: z.array(SetTagSchema).optional(),
  drops: z.array(DropInputSchema).nullable().optional(),
  bodyweight_kg: z.number().positive().nullable().optional(),
  notes: z.string().nullable().optional(),
});

export const ExerciseInputSchema = z
  .object({
    raw_name: z.string().min(1).optional(),
    name: z.string().min(1).optional(),
    sets: z.array(SetInputSchema).optional(),
    mentioned_sets: z.array(SetInputSchema).optional(),
  })
  .refine((val) => Boolean((val.raw_name ?? val.name)?.trim()), {
    message: 'exercise requires raw_name or name',
  });

export const WorkoutLogInputSchema = z.object({
  id: z.string().min(1).optional(),
  date: z.string().nullable().optional(),
  day_hint: z.string().nullable().optional(),
  split_label: z.string().nullable().optional(),
  notes: z.string().nullable().optional(),
  note: z.string().nullable().optional(),
  exercises: z.array(ExerciseInputSchema).default([]),
});

export const WorkoutAppendInputSchema = z.object({
  id: z.string().min(1).optional(),
  split_label: z.string().nullable().optional(),
  notes: z.string().nullable().optional(),
  exercises: z.array(ExerciseInputSchema).min(1),
});

export const WorkoutEditInputSchema = z.object({
  id: z.string().min(1).optional(),
  date: z.string().nullable().optional(),
  day_hint: z.string().nullable().optional(),
  split_label: z.string().nullable().optional(),
  notes: z.string().nullable().optional(),
  note: z.string().nullable().optional(),
  exercises: z.array(ExerciseInputSchema).optional(),
});

export type SetInput = z.infer<typeof SetInputSchema>;
export type ExerciseInput = z.infer<typeof ExerciseInputSchema>;
export type WorkoutLogInput = z.infer<typeof WorkoutLogInputSchema>;
export type WorkoutAppendInput = z.infer<typeof WorkoutAppendInputSchema>;
export type WorkoutEditInput = z.infer<typeof WorkoutEditInputSchema>;

export interface PrepareWorkoutOptions {
  defaultBodyweightKg?: number | null;
}

function normalizeSetInput(
  input: SetInput,
  options: { isBodyweight: boolean; defaultBodyweightKg: number | null },
): StoredSet {
  const unit = input.unit ?? input.weight_unit ?? null;
  const rawWeight = input.weight_kg !== undefined ? input.weight_kg : (input.weight ?? null);
  const converted = toKilograms(rawWeight, unit, input.is_inferred ?? false);

  let drops: SetDrop[] | null = null;
  if (input.drops && input.drops.length > 0) {
    drops = input.drops.map((d) => {
      const dropUnit = d.unit ?? d.weight_unit ?? unit;
      const dropRawWeight = d.weight_kg !== undefined ? d.weight_kg : (d.weight ?? null);
      const dropConverted = toKilograms(dropRawWeight, dropUnit, false);
      return {
        weight_kg: dropConverted.weight_kg,
        reps: d.reps ?? null,
      };
    });
  }

  const tags: SetTag[] = input.tags ? [...new Set(input.tags)] : [];
  const bodyweightKg =
    input.bodyweight_kg !== undefined && input.bodyweight_kg !== null
      ? input.bodyweight_kg
      : options.isBodyweight
        ? options.defaultBodyweightKg
        : null;

  return {
    weight_kg: converted.weight_kg,
    reps: input.reps ?? null,
    set_type: input.set_type ?? 'working',
    rpe: input.rpe ?? null,
    is_inferred: converted.is_inferred,
    tags,
    drops,
    bodyweight_kg: bodyweightKg,
    notes: input.notes ?? null,
  };
}

export function prepareWorkoutExercises(
  inputs: ExerciseInput[],
  options: PrepareWorkoutOptions = {},
): {
  exercises: StoredExercise[];
  status: 'complete' | 'incomplete';
  missing_fields: ('exercises' | 'reps' | 'weight_kg')[];
} {
  const defaultBodyweightKg = options.defaultBodyweightKg ?? null;
  const exercises: StoredExercise[] = inputs.map((item) => {
    const rawName = (item.raw_name ?? item.name ?? '').trim();
    const norm = normalizeExerciseName(rawName);
    const isBodyweight = isBodyweightExercise(norm.exercise_id);
    const setsInput = item.sets ?? item.mentioned_sets ?? [];
    return {
      raw_name: rawName,
      exercise_id: norm.exercise_id,
      name_zh: norm.name_zh,
      region_fallback: norm.region_fallback,
      match_level: norm.level,
      sets: setsInput.map((s) => normalizeSetInput(s, { isBodyweight, defaultBodyweightKg })),
    };
  });

  const completeness = computeStatus(
    exercises.map((ex) => ({
      is_bodyweight: isBodyweightExercise(ex.exercise_id),
      sets: ex.sets.map((s) => ({
        weight_kg: s.weight_kg,
        reps: s.reps,
        tags: s.tags,
        drops: s.drops,
      })),
    })),
  );

  return {
    exercises,
    status: completeness.status,
    missing_fields: completeness.missing_fields,
  };
}

export function generateWorkoutId(date: string): string {
  const compact = date.replace(/-/g, '');
  const rand = randomBytes(4).toString('hex');
  return `w_${compact}_${rand}`;
}

function slugifySplit(splitLabel: string | null): string {
  if (!splitLabel) return 'workout';
  const cleaned = splitLabel
    .trim()
    .toLowerCase()
    .replace(/[<>:"/\\|?*\s]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32);
  return cleaned || 'workout';
}

export function workoutFilename(workout: Pick<StoredWorkout, 'id' | 'date' | 'split_label'>): string {
  const slug = slugifySplit(workout.split_label);
  const shortId = workout.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(-8) || 'session';
  return `${workout.date}-${slug}-${shortId}.md`;
}

function escapeCell(value: string): string {
  return value.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

function formatDrops(drops: SetDrop[] | null): string {
  if (!drops || drops.length === 0) return '-';
  return drops
    .map((d) => `${d.weight_kg ?? '同重'}kg×${d.reps ?? '?'}`)
    .join(' -> ');
}

export function renderWorkoutMarkdown(workout: StoredWorkout): string {
  const allSets = workout.exercises.flatMap((e) => e.sets);
  const volume = computeVolume(allSets);
  const title = workout.split_label ? `${workout.date} ${workout.split_label}` : `${workout.date} 训练记录`;
  const lines: string[] = [
    `# ${title}`,
    '',
    `- ID: \`${workout.id}\``,
    `- 状态: \`${workout.status}\`${workout.missing_fields.length ? ` (缺失: ${workout.missing_fields.join(', ')})` : ''}`,
    `- 正式组: ${volume.working_sets} 组 | 热身组: ${volume.warmup_sets} 组 | 总容量: ${volume.total_kg} kg`,
  ];

  if (workout.notes) {
    lines.push(`- 备注: ${workout.notes}`);
  }

  for (const ex of workout.exercises) {
    lines.push('');
    const heading =
      ex.name_zh && ex.name_zh !== ex.raw_name
        ? `## ${ex.raw_name} (${ex.name_zh})`
        : `## ${ex.raw_name}`;
    lines.push(heading);
    lines.push('');
    lines.push('| 组 | 类型 | 重量(kg) | 次数 | RPE | 自重(kg) | 标签 | 递减/暂停 | 备注 |');
    lines.push('| --- | --- | --- | --- | --- | --- | --- | --- | --- |');
    ex.sets.forEach((s, idx) => {
      const typeLabel = s.set_type === 'warmup' ? '热身' : '正式';
      const weightLabel = s.weight_kg === null ? '-' : String(s.weight_kg);
      const repsLabel = s.reps === null ? '-' : String(s.reps);
      const rpeLabel = s.rpe === null ? '-' : String(s.rpe);
      const bwLabel = s.bodyweight_kg === null ? '-' : String(s.bodyweight_kg);
      const tagsLabel = s.tags.length > 0 ? s.tags.join(',') : '-';
      const dropsLabel = formatDrops(s.drops);
      const notesLabel = s.notes ? escapeCell(s.notes) : '-';
      lines.push(
        `| ${idx + 1} | ${typeLabel} | ${weightLabel} | ${repsLabel} | ${rpeLabel} | ${bwLabel} | ${tagsLabel} | ${escapeCell(dropsLabel)} | ${notesLabel} |`,
      );
    });
  }

  return lines.join('\n');
}

export function readWorkoutFile(filePath: string): StoredWorkout {
  const content = readFileSync(filePath, 'utf8');
  const { data } = parseFrontmatter(content);
  return StoredWorkoutSchema.parse(data);
}

export function listWorkouts(
  dataDir: string,
  filter: { from?: string; to?: string; limit?: number } = {},
): StoredWorkoutRecord[] {
  const paths = dataPaths(dataDir);
  if (!existsSync(paths.workoutsDir)) return [];

  const entries = readdirSync(paths.workoutsDir)
    .filter((name) => name.endsWith('.md'))
    .sort();

  const records: StoredWorkoutRecord[] = [];
  for (const name of entries) {
    const file = join(paths.workoutsDir, name);
    const workout = readWorkoutFile(file);
    if (filter.from && workout.date < filter.from) continue;
    if (filter.to && workout.date > filter.to) continue;
    records.push({ file, workout });
  }

  records.sort(
    (a, b) =>
      b.workout.date.localeCompare(a.workout.date) ||
      b.workout.created_at.localeCompare(a.workout.created_at) ||
      b.workout.id.localeCompare(a.workout.id),
  );

  if (filter.limit !== undefined && filter.limit >= 0) {
    return records.slice(0, filter.limit);
  }
  return records;
}

export function findWorkoutById(dataDir: string, id: string): StoredWorkoutRecord | null {
  const records = listWorkouts(dataDir);
  return records.find((r) => r.workout.id === id) ?? null;
}

export function saveWorkout(
  dataDir: string,
  workout: StoredWorkout,
  previousFile?: string | null,
): StoredWorkoutRecord {
  const validated = StoredWorkoutSchema.parse(workout);
  const paths = dataPaths(dataDir);
  const targetFile = join(paths.workoutsDir, workoutFilename(validated));
  const markdown = stringifyFrontmatter(validated, renderWorkoutMarkdown(validated));
  writeFileAtomic(targetFile, markdown);
  if (previousFile && previousFile !== targetFile && existsSync(previousFile)) {
    unlinkSync(previousFile);
  }
  clearDayState(dataDir, validated.date);
  return { file: targetFile, workout: validated };
}

export function createWorkout(
  dataDir: string,
  input: WorkoutLogInput,
  now: Date = new Date(),
): StoredWorkoutRecord {
  const parsed = WorkoutLogInputSchema.parse(input);
  let resolvedDate: string;
  if (parsed.date) {
    const checked = tryResolveDate(parsed.date, now);
    if (!checked) {
      throw new Error(`Invalid workout date: ${parsed.date}`);
    }
    resolvedDate = checked;
  } else {
    resolvedDate = resolveDate(parsed.day_hint ?? null, now);
  }

  const id = parsed.id ?? generateWorkoutId(resolvedDate);
  const existing = findWorkoutById(dataDir, id);
  if (existing) {
    throw new Error(`Workout with id "${id}" already exists`);
  }

  const defaultBodyweightKg = latestWeightOnOrBefore(dataDir, resolvedDate);
  const prepared = prepareWorkoutExercises(parsed.exercises, { defaultBodyweightKg });
  const ts = now.toISOString();
  const workout: StoredWorkout = {
    id,
    date: resolvedDate,
    split_label: parsed.split_label?.trim() || null,
    status: prepared.status,
    missing_fields: prepared.missing_fields,
    notes: (parsed.notes ?? parsed.note)?.trim() || null,
    created_at: ts,
    updated_at: ts,
    exercises: prepared.exercises,
  };

  return saveWorkout(dataDir, workout);
}

export function appendToWorkout(
  dataDir: string,
  id: string,
  input: WorkoutAppendInput,
  now: Date = new Date(),
): StoredWorkoutRecord {
  const existing = findWorkoutById(dataDir, id);
  if (!existing) {
    throw new Error(`Workout not found: ${id}`);
  }
  const parsed = WorkoutAppendInputSchema.parse(input);
  const existingInputs: ExerciseInput[] = existing.workout.exercises.map((ex) => ({
    raw_name: ex.raw_name,
    sets: ex.sets.map((s) => ({
      weight_kg: s.weight_kg,
      reps: s.reps,
      set_type: s.set_type,
      rpe: s.rpe,
      is_inferred: s.is_inferred,
      tags: s.tags,
      drops: s.drops,
      bodyweight_kg: s.bodyweight_kg,
      notes: s.notes,
    })),
  }));

  const defaultBodyweightKg = latestWeightOnOrBefore(dataDir, existing.workout.date);
  const prepared = prepareWorkoutExercises([...existingInputs, ...parsed.exercises], {
    defaultBodyweightKg,
  });
  const mergedNotes =
    parsed.notes !== undefined
      ? parsed.notes
      : existing.workout.notes;

  const updated: StoredWorkout = {
    ...existing.workout,
    split_label:
      parsed.split_label !== undefined
        ? (parsed.split_label?.trim() || null)
        : existing.workout.split_label,
    notes: mergedNotes,
    status: prepared.status,
    missing_fields: prepared.missing_fields,
    updated_at: now.toISOString(),
    exercises: prepared.exercises,
  };

  return saveWorkout(dataDir, updated, existing.file);
}

export function editWorkout(
  dataDir: string,
  id: string,
  input: WorkoutEditInput,
  now: Date = new Date(),
): StoredWorkoutRecord {
  const existing = findWorkoutById(dataDir, id);
  if (!existing) {
    throw new Error(`Workout not found: ${id}`);
  }
  const parsed = WorkoutEditInputSchema.parse(input);

  let nextDate = existing.workout.date;
  const dateSource = parsed.date ?? parsed.day_hint;
  if (dateSource !== undefined && dateSource !== null) {
    const resolved = tryResolveDate(dateSource, now, existing.workout.date);
    if (!resolved) {
      throw new Error(`Invalid workout date: ${dateSource}`);
    }
    nextDate = resolved;
  }

  const dateChanged = nextDate !== existing.workout.date;
  const oldDefaultBodyweightKg = dateChanged
    ? latestWeightOnOrBefore(dataDir, existing.workout.date)
    : null;
  const newDefaultBodyweightKg = latestWeightOnOrBefore(dataDir, nextDate);

  const nextExercisesSource: ExerciseInput[] =
    parsed.exercises !== undefined
      ? parsed.exercises
      : existing.workout.exercises.map((ex) => {
          const isBw = isBodyweightExercise(ex.exercise_id);
          return {
            raw_name: ex.raw_name,
            sets: ex.sets.map((s) => ({
              weight_kg: s.weight_kg,
              reps: s.reps,
              set_type: s.set_type,
              rpe: s.rpe,
              is_inferred: s.is_inferred,
              tags: s.tags,
              drops: s.drops,
              bodyweight_kg:
                dateChanged && isBw && (s.bodyweight_kg === null || s.bodyweight_kg === oldDefaultBodyweightKg)
                  ? undefined
                  : s.bodyweight_kg,
              notes: s.notes,
            })),
          };
        });

  const prepared = prepareWorkoutExercises(nextExercisesSource, {
    defaultBodyweightKg: newDefaultBodyweightKg,
  });
  const nextNotes =
    parsed.notes !== undefined
      ? (parsed.notes?.trim() || null)
      : parsed.note !== undefined
        ? (parsed.note?.trim() || null)
        : existing.workout.notes;

  const updated: StoredWorkout = {
    ...existing.workout,
    date: nextDate,
    split_label:
      parsed.split_label !== undefined
        ? (parsed.split_label?.trim() || null)
        : existing.workout.split_label,
    notes: nextNotes,
    status: prepared.status,
    missing_fields: prepared.missing_fields,
    updated_at: now.toISOString(),
    exercises: prepared.exercises,
  };

  return saveWorkout(dataDir, updated, existing.file);
}

export function deleteWorkoutById(
  dataDir: string,
  id: string,
): { deleted: boolean; id: string; file: string } {
  const existing = findWorkoutById(dataDir, id);
  if (!existing) {
    throw new Error(`Workout not found: ${id}`);
  }
  unlinkSync(existing.file);
  return { deleted: true, id, file: existing.file };
}
