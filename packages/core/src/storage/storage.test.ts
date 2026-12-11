import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  assessSession,
  checkNudge,
  computeStatsRange,
  computeWorkoutMetrics,
  getDayStatesInRange,
  markRestDay,
} from './analytics.js';
import {
  getWeightHistory,
  latestWeightOnOrBefore,
  readBodyMetrics,
  upsertBodyMetric,
} from './bodyMetrics.js';
import { readDayStates, setDayState } from './dayStates.js';
import { parseFrontmatter, stringifyFrontmatter } from './frontmatter.js';
import { dataPaths, resolveDataDir } from './paths.js';
import { initDataDir, readProfile, writeProfile } from './profile.js';
import {
  appendToWorkout,
  createWorkout,
  deleteWorkoutById,
  editWorkout,
  findWorkoutById,
  listWorkouts,
} from './workouts.js';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'knowfit-storage-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('storage/paths and frontmatter', () => {
  it('resolves data dir with priority: --dir > KNOWFIT_DATA_DIR > ~/know-fit-data', () => {
    expect(resolveDataDir('/custom/dir', { KNOWFIT_DATA_DIR: '/env/dir' })).toBe(
      resolve('/custom/dir'),
    );
    expect(resolveDataDir(undefined, { KNOWFIT_DATA_DIR: '/env/dir' })).toBe(resolve('/env/dir'));
    expect(resolveDataDir(undefined, {})).toBe(resolve(join(homedir(), 'know-fit-data')));
  });

  it('roundtrips YAML frontmatter with Chinese text, special characters, numbers, and arrays', () => {
    const data = {
      id: 'w_1',
      split_label: '推日: 胸/肩 #1',
      numbers: [0, 82.5, -1],
      note: '引号 "测试" 与 \'单引号\' | 管道符',
      nullable: null,
      flag: true,
    };
    const md = stringifyFrontmatter(data, '# 标题\n\n正文内容');
    const parsed = parseFrontmatter(md);
    expect(parsed.data).toEqual(data);
    expect(parsed.body).toBe('# 标题\n\n正文内容\n');
    expect(() => parseFrontmatter('no frontmatter')).toThrow(/Missing YAML frontmatter/);
  });
});

describe('storage/profile, bodyMetrics, dayStates', () => {
  it('initializes idempotently without overwriting existing profile', () => {
    const dir = makeTempDir();
    const first = initDataDir(dir, new Date('2026-12-01T00:00:00Z'));
    expect(first.created.length).toBeGreaterThanOrEqual(2);
    expect(existsSync(dataPaths(dir).profile)).toBe(true);

    writeProfile(dir, {
      height_cm: 178,
      goal: '增肌',
      training_frequency: 4,
      default_rpe: 8,
      training_started_on: '2025-01-15',
      unit_pref: 'kg',
      updated_at: '2026-12-02T00:00:00Z',
    });

    const second = initDataDir(dir, new Date('2026-12-10T00:00:00Z'));
    expect(second.created).toEqual([]);
    expect(second.profile.goal).toBe('增肌');
    expect(readProfile(dir)?.height_cm).toBe(178);
  });

  it('deduplicates body-metrics.jsonl by date in ascending order and rejects malformed JSONL', () => {
    const dir = makeTempDir();
    upsertBodyMetric(dir, { date: '2026-12-05', weight_kg: 76.2, body_fat_pct: 15.5 });
    upsertBodyMetric(dir, { date: '2026-12-01', weight_kg: 75.5, body_fat_pct: null });
    upsertBodyMetric(dir, { date: '2026-12-05', weight_kg: 76.0, body_fat_pct: 15.1 });

    const list = readBodyMetrics(dir);
    expect(list).toEqual([
      { date: '2026-12-01', weight_kg: 75.5, body_fat_pct: null },
      { date: '2026-12-05', weight_kg: 76, body_fat_pct: 15.1 },
    ]);
    expect(latestWeightOnOrBefore(dir, '2026-12-03')).toBe(75.5);
    expect(latestWeightOnOrBefore(dir, '2026-11-30')).toBeNull();

    const hist = getWeightHistory(dir, { from: '2026-12-01', to: '2026-12-10' });
    expect(hist.delta_kg).toBe(0.5);

    writeFileSync(dataPaths(dir).bodyMetrics, '{bad json\n', 'utf8');
    expect(() => readBodyMetrics(dir)).toThrow(/Invalid JSON/);
  });

  it('manages day-states.json and prioritizes logged workouts over rest marks', () => {
    const dir = makeTempDir();
    initDataDir(dir);
    const r1 = markRestDay(dir, { date: '2026-12-02', reason: 'planned_rest', source: 'user' });
    expect(r1.written).toBe(true);
    setDayState(dir, '2026-12-03', { status: 'unlogged', source: 'plan' });

    createWorkout(dir, {
      date: '2026-12-02',
      split_label: '推日',
      exercises: [{ raw_name: '平板卧推', sets: [{ weight_kg: 80, reps: 8 }] }],
    });

    expect(readDayStates(dir)['2026-12-02']).toBeUndefined();
    const conflict = markRestDay(dir, { date: '2026-12-02', reason: 'busy' });
    expect(conflict.written).toBe(false);
    expect(conflict.conflict).toBe('trained');

    const states = getDayStatesInRange(dir, '2026-12-01', '2026-12-04');
    expect(states.days.map((d) => d.state)).toEqual(['unknown', 'trained', 'unlogged', 'unknown']);
    expect(states.summary).toEqual({
      total_days: 4,
      trained_days: 1,
      rest_days: 0,
      unlogged_days: 1,
      unknown_days: 2,
    });
  });
});

describe('storage/workouts and analytics', () => {
  it('supports lossless workout roundtrip, append, edit with rename, delete, stats, assess, and nudge', () => {
    const dir = makeTempDir();
    initDataDir(dir);
    writeProfile(dir, {
      height_cm: 180,
      goal: '增肌',
      training_frequency: 4,
      default_rpe: 8,
      training_started_on: '2025-01-01',
      unit_pref: 'kg',
      updated_at: '2026-12-01T00:00:00Z',
    });
    upsertBodyMetric(dir, { date: '2026-11-20', weight_kg: 75 });
    upsertBodyMetric(dir, { date: '2026-12-10', weight_kg: 76 });

    const past = createWorkout(dir, {
      id: 'w_past',
      date: '2026-12-03',
      split_label: '推日',
      exercises: [
        {
          raw_name: '平板卧推',
          sets: [
            { weight_kg: 80, reps: 6, set_type: 'working', rpe: 8, tags: ['failure'] },
            { weight_kg: 80, reps: 6, set_type: 'working' },
          ],
        },
      ],
    });
    expect(past.workout.status).toBe('complete');

    const created = createWorkout(dir, {
      id: 'w_curr',
      date: '2026-12-09',
      split_label: '推日',
      notes: '手感极佳 | 注意肩胛骨',
      exercises: [
        {
          raw_name: '平板卧推',
          sets: [
            { weight: 100, unit: 'lb', reps: 10, set_type: 'warmup' },
            {
              weight_kg: 90,
              reps: 6,
              set_type: 'working',
              rpe: 9,
              tags: ['failure', 'drop'],
              drops: [{ weight_kg: 60, reps: 8 }],
              notes: '最后一下咬牙推起: 稳定',
            },
          ],
        },
      ],
    });

    const mdContent = readFileSync(created.file, 'utf8');
    expect(mdContent).toContain('| 组 | 类型 | 重量(kg) |');
    expect(created.workout.exercises[0]!.sets[0]!.weight_kg).toBe(45.36);

    const appended = appendToWorkout(dir, 'w_curr', {
      exercises: [
        {
          raw_name: '引体向上',
          sets: [{ weight_kg: null, reps: 10, bodyweight_kg: 76 }],
        },
      ],
    });
    expect(appended.workout.exercises).toHaveLength(2);
    expect(appended.workout.status).toBe('complete');

    const oldFile = appended.file;
    const edited = editWorkout(dir, 'w_curr', {
      date: '2026-12-10',
      split_label: '推日',
    });
    expect(edited.workout.date).toBe('2026-12-10');
    expect(edited.file).not.toBe(oldFile);
    expect(existsSync(oldFile)).toBe(false);
    expect(findWorkoutById(dir, 'w_curr')?.workout.exercises[0]!.sets[1]!.drops).toEqual([
      { weight_kg: 60, reps: 8 },
    ]);

    const stats = computeStatsRange(dir, { from: '2026-12-07', to: '2026-12-13' });
    expect(stats.training_days).toBe(1);
    expect(stats.hard_sets).toBe(2);
    expect(stats.previous.hard_sets).toBe(2);
    expect(stats.weight_latest?.weight_kg).toBe(76);

    expect(() => computeStatsRange(dir, { from: '2025-01-01', to: '2026-12-31' })).toThrow(
      /exceeds maximum/,
    );

    const assessed = assessSession(dir, 'w_curr');
    expect(assessed.verdict).not.toBeNull();
    expect(assessed.verdict!.signals[assessed.verdict!.headline_signal]!.metric).toBe('e1rm');
    expect(assessed.recommended_queries.length).toBeGreaterThan(0);

    const nudgeStalled = checkNudge(dir, '2026-12-20');
    expect(nudgeStalled.inactivity.is_stalled).toBe(true);
    expect(nudgeStalled.primary_nudge?.type).toBe('stalled');

    createWorkout(dir, {
      id: 'w_inc',
      date: '2026-12-11',
      split_label: '腿日',
      exercises: [{ raw_name: '深蹲', sets: [{ weight_kg: null, reps: 8 }] }],
    });
    const nudgeIncomplete = checkNudge(dir, '2026-12-12');
    expect(nudgeIncomplete.primary_nudge?.type).toBe('incomplete');

    deleteWorkoutById(dir, 'w_inc');
    expect(listWorkouts(dir)).toHaveLength(2);
  });

  it('auto-backfills bodyweight_kg for bodyweight exercises across log, append, edit, stats, and assess', () => {
    const dir = makeTempDir();
    initDataDir(dir);
    upsertBodyMetric(dir, { date: '2026-12-01', weight_kg: 75 });
    upsertBodyMetric(dir, { date: '2026-12-12', weight_kg: 78 });

    const created = createWorkout(dir, {
      id: 'w_bw',
      date: '2026-12-10',
      split_label: '自重日',
      exercises: [
        {
          raw_name: '引体向上',
          sets: [
            { weight_kg: 0, reps: 10 },
            { weight_kg: null, reps: 8 },
          ],
        },
        {
          raw_name: '俯卧撑',
          sets: [{ weight_kg: null, reps: 20 }],
        },
        {
          raw_name: '平板卧推',
          sets: [{ weight_kg: 60, reps: 10 }],
        },
      ],
    });

    expect(created.workout.exercises[0]!.sets.map((s) => s.bodyweight_kg)).toEqual([75, 75]);
    expect(created.workout.exercises[1]!.sets.map((s) => s.bodyweight_kg)).toEqual([75]);
    expect(created.workout.exercises[2]!.sets.map((s) => s.bodyweight_kg)).toEqual([null]);

    const logMetrics = computeWorkoutMetrics(dir, created.workout);
    expect(logMetrics.volume.skipped_sets).toBe(0);
    expect(logMetrics.volume.working_sets).toBe(4);
    expect(logMetrics.volume.total_kg).toBe(75 * 10 + 75 * 8 + 75 * 20 + 60 * 10);

    const mdContent = readFileSync(created.file, 'utf8');
    expect(mdContent).toContain('bodyweight_kg: 75');
    expect(mdContent).toContain('| 1 | 正式 | 0 | 10 | - | 75 |');

    const appended = appendToWorkout(dir, 'w_bw', {
      exercises: [
        {
          raw_name: '双杠臂屈伸',
          sets: [
            { weight_kg: 10, reps: 8 },
            { weight_kg: 0, reps: 8, bodyweight_kg: 80 },
          ],
        },
      ],
    });
    expect(appended.workout.exercises[3]!.sets.map((s) => s.bodyweight_kg)).toEqual([75, 80]);

    const stats = computeStatsRange(dir, { from: '2026-12-10', to: '2026-12-10' });
    const expectedTotal = 75 * 10 + 75 * 8 + 75 * 20 + 60 * 10 + 85 * 8 + 80 * 8;
    expect(stats.total_volume_kg).toBe(expectedTotal);
    expect(stats.working_sets).toBe(6);

    const assessed = assessSession(dir, 'w_bw');
    expect(assessed.summary.total_volume_kg).toBe(expectedTotal);
    expect(assessed.summary.working_sets).toBe(6);
    const e1rmPullUp = assessed.verdict!.signals.find(
      (s) => s.metric === 'e1rm' && s.scope.id === 'pull_up',
    );
    expect(e1rmPullUp).toBeDefined();
    expect(e1rmPullUp!.current).toBeGreaterThan(75);

    const movedDate = editWorkout(dir, 'w_bw', { date: '2026-12-15' });
    expect(movedDate.workout.exercises[0]!.sets.map((s) => s.bodyweight_kg)).toEqual([78, 78]);
    expect(movedDate.workout.exercises[3]!.sets.map((s) => s.bodyweight_kg)).toEqual([78, 80]);

    const switched = editWorkout(dir, 'w_bw', {
      exercises: [
        {
          raw_name: '高位下拉',
          sets: [{ weight_kg: 50, reps: 10 }],
        },
        {
          raw_name: '俯卧撑',
          sets: [{ weight_kg: null, reps: 15 }],
        },
      ],
    });
    expect(switched.workout.exercises[0]!.exercise_id).toBe('lat_pulldown');
    expect(switched.workout.exercises[0]!.sets[0]!.bodyweight_kg).toBeNull();
    expect(switched.workout.exercises[1]!.sets[0]!.bodyweight_kg).toBe(78);

    const noWeightDir = makeTempDir();
    initDataDir(noWeightDir);
    const withoutWeight = createWorkout(noWeightDir, {
      id: 'w_no_bw',
      date: '2026-12-10',
      exercises: [{ raw_name: '引体向上', sets: [{ weight_kg: null, reps: 8 }] }],
    });
    expect(withoutWeight.workout.exercises[0]!.sets[0]!.bodyweight_kg).toBeNull();
  });
});
