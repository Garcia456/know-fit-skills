import type { AssessmentVerdict, StatsRange, VolumeHook } from '../contracts/metrics.js';
import {
  daysBetween,
  isValidDateKey,
  shiftDateKey,
  spanDays,
  toLocalDate,
  weekStartOf,
} from '../extraction/dates.js';
import { topBodyParts } from '../metrics/bodyParts.js';
import { bodyweightLoadFactor } from '../metrics/bodyweight.js';
import { bestE1rm } from '../metrics/e1rm.js';
import { countWorkingSets, summarizeHardSets, type HardSetSummary } from '../metrics/hardSets.js';
import { buildVolumeHook } from '../metrics/hook.js';
import {
  MUSCLE_GROUPS,
  REGION_FALLBACK_LABELS,
  proratedWeeklyRange,
} from '../metrics/muscleGroups.js';
import { gapsBetween, nudgeThresholdDays } from '../metrics/nudge.js';
import { buildKnowledgeQueries } from '../metrics/query.js';
import { allocateMuscleVolume } from '../metrics/regions.js';
import {
  buildAssessmentVerdict,
  type E1rmPoint,
  type ExerciseVerdictInput,
  type GroupVerdictInput,
} from '../metrics/verdict.js';
import { computeVolume, type VolumeSet, type VolumeSummary } from '../metrics/volume.js';
import { loadSeed } from '../seed/load.js';
import { latestWeightOnOrBefore, readBodyMetrics } from './bodyMetrics.js';
import { readDayStates, setDayState, type DaySource } from './dayStates.js';
import { readProfile } from './profile.js';
import {
  findWorkoutById,
  listWorkouts,
  type StoredExercise,
  type StoredWorkout,
} from './workouts.js';

const round2 = (n: number) => Math.round(n * 100) / 100;
const MAX_STATS_DAYS = 366;
const NUDGE_WINDOW_DAYS = 28;

function toVolumeSets(ex: StoredExercise): VolumeSet[] {
  return ex.sets.map((s) => ({
    weight_kg: s.weight_kg,
    reps: s.reps,
    set_type: s.set_type,
    rpe: s.rpe,
    is_inferred: s.is_inferred,
    bodyweight_kg: s.bodyweight_kg,
    tags: s.tags,
    drops: s.drops,
  }));
}

function isEarlierWorkout(a: StoredWorkout, b: StoredWorkout): boolean {
  if (a.date !== b.date) return a.date < b.date;
  if (a.created_at !== b.created_at) return a.created_at < b.created_at;
  return a.id < b.id;
}

function findPrevSameSplit(all: StoredWorkout[], current: StoredWorkout): StoredWorkout | null {
  const candidates = all.filter(
    (w) =>
      w.id !== current.id &&
      w.split_label === current.split_label &&
      isEarlierWorkout(w, current),
  );
  candidates.sort(
    (a, b) =>
      b.date.localeCompare(a.date) ||
      b.created_at.localeCompare(a.created_at) ||
      b.id.localeCompare(a.id),
  );
  return candidates[0] ?? null;
}

export interface WorkoutComputedMetrics {
  volume: VolumeSummary;
  hard_sets: HardSetSummary;
  by_muscle: Record<string, number>;
  unrecognized_exercises: number;
  hook: VolumeHook;
}

export function computeWorkoutMetrics(
  dataDir: string,
  workout: StoredWorkout,
): WorkoutComputedMetrics {
  const seed = loadSeed();
  const entries = workout.exercises.map((ex) => ({
    exercise_id: ex.exercise_id,
    region_fallback: ex.region_fallback,
    raw_name: ex.raw_name,
    sets: toVolumeSets(ex),
  }));

  const volume = computeVolume(entries.flatMap((e) => e.sets));
  const hardSets = summarizeHardSets(entries, seed);
  const muscleVolume = allocateMuscleVolume(entries, seed);

  const all = listWorkouts(dataDir).map((r) => r.workout);
  const prev = findPrevSameSplit(all, workout);
  const prevVolume = prev
    ? computeVolume(prev.exercises.flatMap((e) => toVolumeSets(e))).total_kg
    : null;
  const hook = buildVolumeHook({
    current: volume.total_kg,
    baseline: prevVolume,
    split_label: workout.split_label,
  });

  return {
    volume,
    hard_sets: hardSets,
    by_muscle: muscleVolume.by_muscle,
    unrecognized_exercises: muscleVolume.unrecognized_exercises,
    hook,
  };
}

export interface DayStateEntry {
  date: string;
  state: 'trained' | 'rest' | 'unlogged' | 'unknown';
  reason: string | null;
  source: DaySource | null;
  workout_ids: string[];
}

export function markRestDay(
  dataDir: string,
  input: { date: string; reason?: string | null; source?: DaySource },
): {
  date: string;
  status: 'rest';
  reason: string | null;
  source: DaySource;
  written: boolean;
  conflict: 'trained' | null;
} {
  if (!isValidDateKey(input.date)) {
    throw new Error(`Invalid date: ${input.date}`);
  }
  const source: DaySource = input.source ?? 'user';
  const reason = input.reason?.trim() || null;
  const existingWorkouts = listWorkouts(dataDir, { from: input.date, to: input.date });
  if (existingWorkouts.length > 0) {
    return {
      date: input.date,
      status: 'rest',
      reason,
      source,
      written: false,
      conflict: 'trained',
    };
  }
  setDayState(dataDir, input.date, { status: 'rest', reason, source });
  return {
    date: input.date,
    status: 'rest',
    reason,
    source,
    written: true,
    conflict: null,
  };
}

export function getDayStatesInRange(
  dataDir: string,
  from: string,
  to: string,
): {
  from: string;
  to: string;
  days: DayStateEntry[];
  summary: {
    total_days: number;
    trained_days: number;
    rest_days: number;
    unlogged_days: number;
    unknown_days: number;
  };
} {
  if (!isValidDateKey(from) || !isValidDateKey(to)) {
    throw new Error('from and to must be valid YYYY-MM-DD dates');
  }
  if (from > to) {
    throw new Error('from date must be on or before to date');
  }
  const totalDays = spanDays(from, to);
  if (totalDays > MAX_STATS_DAYS) {
    throw new Error(`Date range exceeds maximum of ${MAX_STATS_DAYS} days`);
  }

  const workouts = listWorkouts(dataDir, { from, to });
  const workoutsByDate = new Map<string, string[]>();
  for (const record of workouts) {
    const list = workoutsByDate.get(record.workout.date) ?? [];
    list.push(record.workout.id);
    workoutsByDate.set(record.workout.date, list);
  }

  const storedStates = readDayStates(dataDir);
  const days: DayStateEntry[] = [];
  let trained = 0;
  let rest = 0;
  let unlogged = 0;
  let unknown = 0;

  for (let i = 0; i < totalDays; i++) {
    const date = shiftDateKey(from, i);
    const ids = workoutsByDate.get(date) ?? [];
    if (ids.length > 0) {
      trained += 1;
      days.push({
        date,
        state: 'trained',
        reason: null,
        source: null,
        workout_ids: ids,
      });
      continue;
    }
    const mark = storedStates[date];
    if (mark) {
      if (mark.status === 'rest') rest += 1;
      else unlogged += 1;
      days.push({
        date,
        state: mark.status,
        reason: mark.reason ?? null,
        source: mark.source,
        workout_ids: [],
      });
      continue;
    }
    unknown += 1;
    days.push({
      date,
      state: 'unknown',
      reason: null,
      source: null,
      workout_ids: [],
    });
  }

  return {
    from,
    to,
    days,
    summary: {
      total_days: totalDays,
      trained_days: trained,
      rest_days: rest,
      unlogged_days: unlogged,
      unknown_days: unknown,
    },
  };
}

export function computeStatsRange(
  dataDir: string,
  input: { from: string; to: string },
): StatsRange {
  const { from, to } = input;
  if (!isValidDateKey(from) || !isValidDateKey(to)) {
    throw new Error('from and to must be valid YYYY-MM-DD dates');
  }
  if (from > to) {
    throw new Error('from date must be on or before to date');
  }
  const span = spanDays(from, to);
  if (span > MAX_STATS_DAYS) {
    throw new Error(`Date range exceeds maximum of ${MAX_STATS_DAYS} days`);
  }

  const seed = loadSeed();
  const prevTo = shiftDateKey(from, -1);
  const prevFrom = shiftDateKey(prevTo, -(span - 1));

  const allRecords = listWorkouts(dataDir, { from: prevFrom, to });

  let previousHardSets = 0;
  const currentEntries: {
    date: string;
    exercise_id: string | null;
    region_fallback: string | null;
    raw_name: string;
    sets: VolumeSet[];
  }[] = [];

  for (const { workout } of allRecords) {
    if (workout.date < from) {
      for (const ex of workout.exercises) {
        previousHardSets += countWorkingSets(toVolumeSets(ex));
      }
      continue;
    }
    for (const ex of workout.exercises) {
      currentEntries.push({
        date: workout.date,
        exercise_id: ex.exercise_id,
        region_fallback: ex.region_fallback,
        raw_name: ex.raw_name,
        sets: toVolumeSets(ex),
      });
    }
  }

  const byDate = new Map<string, { total: number; sets: number; hard: number }>();
  for (const entry of currentEntries) {
    const summary = computeVolume(entry.sets);
    const bucket = byDate.get(entry.date) ?? { total: 0, sets: 0, hard: 0 };
    bucket.total += summary.total_kg;
    bucket.sets += summary.working_sets;
    bucket.hard += countWorkingSets(entry.sets);
    byDate.set(entry.date, bucket);
  }

  const days = Array.from(byDate.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, v]) => ({
      date,
      total_volume_kg: round2(v.total),
      working_sets: v.sets,
      hard_sets: v.hard,
    }));

  const muscle = allocateMuscleVolume(currentEntries, seed);
  const hard = summarizeHardSets(currentEntries, seed);
  const regionNames = new Map(seed.muscle_regions.map((r) => [r.id, r.name_zh]));

  const muscleGroups = MUSCLE_GROUPS.map((group) => {
    const prorated = proratedWeeklyRange(group, span);
    return {
      id: group.id,
      name_zh: group.name_zh,
      weekly_low: group.weekly_low,
      weekly_high: group.weekly_high,
      prorated_low: prorated.low,
      prorated_high: prorated.high,
      hard_sets: hard.by_group[group.id] ?? 0,
      muscles: group.members.map((id) => ({
        id,
        name_zh: regionNames.get(id) ?? id,
        hard_sets: hard.by_muscle[id] ?? 0,
        sources: hard.by_muscle_sources[id] ?? [],
      })),
    };
  });

  const weightPoints = readBodyMetrics(dataDir)
    .filter((m) => m.date >= from && m.date <= to)
    .map((m) => ({
      date: m.date,
      weight_kg: m.weight_kg,
      body_fat_pct: m.body_fat_pct,
    }));
  const weightLatest = weightPoints.at(-1) ?? null;
  const weightFirst = weightPoints[0];

  const delta = hard.total - previousHardSets;

  return {
    from,
    to,
    days,
    total_volume_kg: round2(days.reduce((sum, d) => sum + d.total_volume_kg, 0)),
    working_sets: days.reduce((sum, d) => sum + d.working_sets, 0),
    hard_sets: hard.total,
    by_muscle_sets: hard.by_muscle,
    by_group_sets: hard.by_group,
    muscle_groups: muscleGroups,
    unclassified: {
      ...hard.unclassified,
      region_labels: REGION_FALLBACK_LABELS,
    },
    previous: {
      from: prevFrom,
      to: prevTo,
      hard_sets: previousHardSets,
      delta,
      delta_pct: previousHardSets === 0 ? null : round2((delta / previousHardSets) * 100),
    },
    inferred_hard_sets: hard.inferred_hard_sets,
    warmup_sets: hard.warmup_sets,
    training_days: days.length,
    by_muscle: muscle.by_muscle,
    weight_points: weightPoints,
    weight_latest: weightLatest,
    weight_delta_kg:
      weightPoints.length >= 2 && weightLatest && weightFirst
        ? round2(weightLatest.weight_kg - weightFirst.weight_kg)
        : null,
  };
}

export interface SessionAssessmentResult {
  session_id: string;
  date: string;
  split_label: string | null;
  status: 'complete' | 'incomplete';
  verdict: AssessmentVerdict | null;
  volume_hook: VolumeHook;
  body_parts: string[];
  recommended_queries: string[];
  summary: {
    total_volume_kg: number;
    working_sets: number;
    hard_sets: number;
    warmup_sets: number;
  };
}

export function assessSession(dataDir: string, sessionId: string): SessionAssessmentResult {
  const found = findWorkoutById(dataDir, sessionId);
  if (!found) {
    throw new Error(`Workout session not found: ${sessionId}`);
  }
  const { workout } = found;
  const seed = loadSeed();
  const allWorkouts = listWorkouts(dataDir).map((r) => r.workout);
  const profile = readProfile(dataDir);
  const defaultRpe = profile?.default_rpe ?? null;

  const entries = workout.exercises.map((ex) => ({
    exercise_id: ex.exercise_id,
    region_fallback: ex.region_fallback,
    raw_name: ex.raw_name,
    sets: toVolumeSets(ex),
  }));

  const volume = computeVolume(entries.flatMap((e) => e.sets));
  const hard = summarizeHardSets(entries, seed);
  const muscle = allocateMuscleVolume(entries, seed);
  const bodyParts = topBodyParts(muscle.by_muscle, seed.muscle_regions);

  const prev = findPrevSameSplit(allWorkouts, workout);
  let prevVolumeKg: number | null = null;
  let prevHardSets: number | null = null;
  if (prev) {
    const prevEntries = prev.exercises.map((ex) => ({
      exercise_id: ex.exercise_id,
      region_fallback: ex.region_fallback,
      raw_name: ex.raw_name,
      sets: toVolumeSets(ex),
    }));
    prevVolumeKg = computeVolume(prevEntries.flatMap((e) => e.sets)).total_kg;
    prevHardSets = prevEntries.length > 0 ? summarizeHardSets(prevEntries, seed).total : null;
  }

  const volumeHook = buildVolumeHook({
    current: volume.total_kg,
    baseline: prevVolumeKg,
    split_label: workout.split_label,
  });

  if (hard.total === 0) {
    return {
      session_id: workout.id,
      date: workout.date,
      split_label: workout.split_label,
      status: workout.status,
      verdict: null,
      volume_hook: volumeHook,
      body_parts: bodyParts,
      recommended_queries: buildKnowledgeQueries(null, profile?.goal ?? null, bodyParts),
      summary: {
        total_volume_kg: volume.total_kg,
        working_sets: volume.working_sets,
        hard_sets: hard.total,
        warmup_sets: hard.warmup_sets,
      },
    };
  }

  const allBodyMetrics = readBodyMetrics(dataDir);
  const weightAtOrBefore = (date: string): number | null => {
    let bw: number | null = null;
    for (const row of allBodyMetrics) {
      if (row.date <= date) bw = row.weight_kg;
      else break;
    }
    return bw;
  };

  const sessionBodyweight =
    latestWeightOnOrBefore(dataDir, workout.date) ??
    entries.flatMap((e) => e.sets).find((s) => s.bodyweight_kg != null)?.bodyweight_kg ??
    null;

  const byExercise = new Map<string, { label: string; hard_sets: number; sets: VolumeSet[] }>();
  for (const entry of entries) {
    if (!entry.exercise_id) continue;
    const working = countWorkingSets(entry.sets);
    if (working === 0) continue;
    const bucket = byExercise.get(entry.exercise_id) ?? { label: '', hard_sets: 0, sets: [] };
    bucket.hard_sets += working;
    bucket.sets.push(...entry.sets);
    if (!bucket.label) bucket.label = entry.raw_name.trim() || entry.exercise_id;
    byExercise.set(entry.exercise_id, bucket);
  }

  const historyFrom = shiftDateKey(workout.date, -56);
  const exercises: ExerciseVerdictInput[] = [];

  for (const [exercise_id, bucket] of [...byExercise.entries()]
    .sort((a, b) => b[1].hard_sets - a[1].hard_sets)
    .slice(0, 3)) {
    const factor = bodyweightLoadFactor(exercise_id);
    const usableSets =
      factor > 0 && sessionBodyweight !== null
        ? bucket.sets.map((s) =>
            s.bodyweight_kg == null ? { ...s, bodyweight_kg: sessionBodyweight } : s,
          )
        : bucket.sets;
    const current = bestE1rm(usableSets, {
      bodyweightFactor: factor,
      assumedRpe: defaultRpe,
    });

    const history: E1rmPoint[] = [];
    if (current !== null) {
      const setsByDate = new Map<string, VolumeSet[]>();
      for (const past of allWorkouts) {
        if (past.date < historyFrom || past.date >= workout.date) continue;
        for (const ex of past.exercises) {
          if (ex.exercise_id !== exercise_id) continue;
          const list = setsByDate.get(past.date) ?? [];
          list.push(...toVolumeSets(ex));
          setsByDate.set(past.date, list);
        }
      }

      for (const date of [...setsByDate.keys()].sort()) {
        const sets = setsByDate.get(date)!;
        const bw = weightAtOrBefore(date);
        const histUsable =
          factor > 0 && bw !== null
            ? sets.map((s) => (s.bodyweight_kg == null ? { ...s, bodyweight_kg: bw } : s))
            : sets;
        const est = bestE1rm(histUsable, {
          bodyweightFactor: factor,
          assumedRpe: defaultRpe,
        });
        if (!est) continue;
        const setBw = sets.find((s) => s.bodyweight_kg != null)?.bodyweight_kg ?? null;
        history.push({
          date,
          e1rm: est.value,
          bodyweight: bw ?? setBw,
          reps: est.reps,
          assumedRir: est.assumedRir,
          toFailure: est.toFailure,
        });
      }
    }

    exercises.push({
      exercise_id,
      label: bucket.label,
      hard_sets: bucket.hard_sets,
      current_e1rm: current?.value ?? null,
      current_reps: current?.reps ?? null,
      current_assumed_rir: current?.assumedRir ?? null,
      current_to_failure: current?.toFailure ?? false,
      bodyweight_factor: factor,
      history,
    });
  }

  const monday = weekStartOf(workout.date);
  const currentWeek = computeStatsRange(dataDir, { from: monday, to: workout.date });
  const prior = computeStatsRange(dataDir, {
    from: shiftDateKey(monday, -28),
    to: shiftDateKey(monday, -1),
  });

  const groups: GroupVerdictInput[] = [];
  const involved = Object.entries(hard.by_group)
    .filter(([, sets]) => sets > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2);
  for (const [groupId] of involved) {
    const group = MUSCLE_GROUPS.find((g) => g.id === groupId);
    if (!group) continue;
    groups.push({
      id: group.id,
      label: group.name_zh,
      current: currentWeek.by_group_sets[group.id] ?? 0,
      prior_4w_avg:
        prior.training_days === 0 ? null : round2((prior.by_group_sets[group.id] ?? 0) / 4),
      from: monday,
      to: workout.date,
      confidence: prior.training_days >= 8 ? 'high' : prior.training_days > 0 ? 'medium' : 'low',
    });
  }

  const verdict = buildAssessmentVerdict({
    session: {
      session_id: workout.id,
      session_date: workout.date,
      split_label: workout.split_label,
    },
    hard,
    exercises,
    groups,
    tonnage: {
      current: volume.total_kg,
      baseline: prevVolumeKg,
    },
    prev_split_hard_sets: prevHardSets,
    bodyweight: sessionBodyweight,
    default_rpe: defaultRpe,
  });

  return {
    session_id: workout.id,
    date: workout.date,
    split_label: workout.split_label,
    status: workout.status,
    verdict,
    volume_hook: volumeHook,
    body_parts: bodyParts,
    recommended_queries: buildKnowledgeQueries(verdict, profile?.goal ?? null, bodyParts),
    summary: {
      total_volume_kg: volume.total_kg,
      working_sets: volume.working_sets,
      hard_sets: hard.total,
      warmup_sets: hard.warmup_sets,
    },
  };
}

export interface NudgeReport {
  as_of: string;
  incomplete_workouts: {
    id: string;
    date: string;
    split_label: string | null;
    missing_fields: ('exercises' | 'reps' | 'weight_kg')[];
  }[];
  inactivity: {
    last_workout_id: string | null;
    last_workout_date: string | null;
    days_since_last: number | null;
    threshold_days: number;
    is_stalled: boolean;
    recent_gaps_days: number[];
  };
  primary_nudge:
    | {
        type: 'incomplete';
        session_id: string;
        date: string;
        split_label: string | null;
        missing_fields: ('exercises' | 'reps' | 'weight_kg')[];
        message: string;
      }
    | {
        type: 'stalled';
        session_id: string;
        date: string;
        idle_days: number;
        threshold_days: number;
        message: string;
      }
    | null;
}

export function checkNudge(dataDir: string, asOfDate?: string, now: Date = new Date()): NudgeReport {
  const today = asOfDate ?? toLocalDate(now);
  if (!isValidDateKey(today)) {
    throw new Error(`Invalid date: ${today}`);
  }

  const all = listWorkouts(dataDir).map((r) => r.workout);
  const incompleteWorkouts = all
    .filter((w) => w.status === 'incomplete')
    .map((w) => ({
      id: w.id,
      date: w.date,
      split_label: w.split_label,
      missing_fields: w.missing_fields,
    }));

  const ascWorkouts = all
    .slice()
    .sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        a.created_at.localeCompare(b.created_at) ||
        a.id.localeCompare(b.id),
    );
  const last = ascWorkouts.at(-1) ?? null;

  const windowStart = shiftDateKey(today, -NUDGE_WINDOW_DAYS);
  const inWindowDates = ascWorkouts
    .filter((w) => w.date >= windowStart && w.date <= today)
    .map((w) => w.date);
  const recentGaps = gapsBetween(inWindowDates);
  const thresholdDays = nudgeThresholdDays(recentGaps);

  const daysSinceLast = last ? Math.max(0, daysBetween(last.date, today)) : null;
  const isStalled = daysSinceLast !== null && daysSinceLast >= thresholdDays;

  let primaryNudge: NudgeReport['primary_nudge'] = null;
  const latestIncomplete = incompleteWorkouts[0];
  if (latestIncomplete) {
    const label = latestIncomplete.split_label ?? '上次训练';
    primaryNudge = {
      type: 'incomplete',
      session_id: latestIncomplete.id,
      date: latestIncomplete.date,
      split_label: latestIncomplete.split_label,
      missing_fields: latestIncomplete.missing_fields,
      message: `${label} (${latestIncomplete.date}) 尚未记完，缺少 ${latestIncomplete.missing_fields.join(', ')}`,
    };
  } else if (last && isStalled && daysSinceLast !== null) {
    primaryNudge = {
      type: 'stalled',
      session_id: last.id,
      date: last.date,
      idle_days: daysSinceLast,
      threshold_days: thresholdDays,
      message: `上次训练是 ${daysSinceLast} 天前 (${last.date})`,
    };
  }

  return {
    as_of: today,
    incomplete_workouts: incompleteWorkouts,
    inactivity: {
      last_workout_id: last?.id ?? null,
      last_workout_date: last?.date ?? null,
      days_since_last: daysSinceLast,
      threshold_days: thresholdDays,
      is_stalled: isStalled,
      recent_gaps_days: recentGaps,
    },
    primary_nudge: primaryNudge,
  };
}
