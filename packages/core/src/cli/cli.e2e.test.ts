import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, '..', '..', '..', '..');
const builtBundle = resolve(repoRoot, 'dist', 'knowfit.mjs');

interface ExecResult {
  exitCode: number;
  json: Record<string, unknown>;
}

let isolatedBinDir = '';
let isolatedBundle = '';
let dataDir = '';
let scratchDir = '';

function runBundle(args: string[], envOverrides?: Record<string, string>): ExecResult {
  const env = { ...process.env, ...envOverrides };
  try {
    const stdout = execFileSync(process.execPath, [isolatedBundle, ...args], {
      cwd: isolatedBinDir,
      encoding: 'utf8',
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return { exitCode: 0, json: JSON.parse(stdout) as Record<string, unknown> };
  } catch (error) {
    const err = error as { status?: number; stdout?: string | Buffer };
    const raw = typeof err.stdout === 'string' ? err.stdout : (err.stdout?.toString('utf8') ?? '');
    return {
      exitCode: err.status ?? 1,
      json: JSON.parse(raw) as Record<string, unknown>,
    };
  }
}

beforeAll(() => {
  expect(existsSync(builtBundle)).toBe(true);
  isolatedBinDir = mkdtempSync(join(tmpdir(), 'knowfit-bin-'));
  dataDir = mkdtempSync(join(tmpdir(), 'knowfit-data-'));
  scratchDir = mkdtempSync(join(tmpdir(), 'knowfit-scratch-'));
  isolatedBundle = join(isolatedBinDir, 'knowfit.mjs');
  copyFileSync(builtBundle, isolatedBundle);
});

afterAll(() => {
  for (const dir of [isolatedBinDir, dataDir, scratchDir]) {
    if (dir && existsSync(dir)) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('isolated dist/knowfit.mjs end-to-end CLI', () => {
  it('runs all 9 command groups with zero node_modules and strict JSON output', () => {
    const init1 = runBundle(['init', '--dir', dataDir]);
    expect(init1.exitCode).toBe(0);
    expect(init1.json.ok).toBe(true);

    const init2 = runBundle(['init', '--dir', dataDir]);
    expect(init2.exitCode).toBe(0);
    expect((init2.json.data as { created: string[] }).created).toEqual([]);

    const profileSet = runBundle([
      'profile',
      'set',
      '--dir',
      dataDir,
      '--date',
      '2026-12-01',
      '--json',
      JSON.stringify({
        height_cm: 178,
        goal: '增肌',
        training_frequency: 4,
        default_rpe: 8,
        training_started_on: '2025-06-01',
        weight_kg: 75.5,
      }),
    ]);
    expect(profileSet.exitCode).toBe(0);
    expect(profileSet.json.ok).toBe(true);
    expect(
      (profileSet.json.data as { body_metric_recorded: { weight_kg: number } }).body_metric_recorded
        .weight_kg,
    ).toBe(75.5);

    const profileFile = join(scratchDir, 'profile-patch.json');
    writeFileSync(profileFile, JSON.stringify({ unit_pref: 'kg', default_rpe: 8 }), 'utf8');
    const profileSetFile = runBundle(['profile', 'set', '--file', profileFile], {
      KNOWFIT_DATA_DIR: dataDir,
    });
    expect(profileSetFile.exitCode).toBe(0);

    const profileGet = runBundle(['profile', 'get', '--dir', dataDir]);
    expect(profileGet.exitCode).toBe(0);
    expect((profileGet.json.data as { profile: { goal: string } }).profile.goal).toBe('增肌');

    const normNames = runBundle(['normalize', '--names', '平板卧推,哑铃划船,飞鸟,未知动作']);
    expect(normNames.exitCode).toBe(0);
    const normList = (normNames.json.data as { results: { exercise_id: string | null; level: number }[] })
      .results;
    expect(normList.map((r) => [r.exercise_id, r.level])).toEqual([
      ['bench_press', 1],
      ['dumbbell_row', 1],
      [null, 2],
      [null, 3],
    ]);

    const normJson = runBundle(['normalize', '--json', JSON.stringify(['深蹲', '前蹲'])]);
    expect(normJson.exitCode).toBe(0);
    expect(
      (normJson.json.data as { results: { exercise_id: string }[] }).results.map(
        (r) => r.exercise_id,
      ),
    ).toEqual(['back_squat', 'front_squat']);

    const w1 = runBundle([
      'workout',
      'log',
      '--dir',
      dataDir,
      '--json',
      JSON.stringify({
        date: '2026-12-03',
        split_label: '推日',
        exercises: [
          {
            raw_name: '平板卧推',
            sets: [
              { weight_kg: 80, reps: 5, set_type: 'working', tags: ['failure'] },
              { weight_kg: 80, reps: 5, set_type: 'working' },
            ],
          },
        ],
      }),
    ]);
    expect(w1.exitCode).toBe(0);

    const w2 = runBundle([
      'workout',
      'log',
      '--dir',
      dataDir,
      '--json',
      JSON.stringify({
        date: '2026-12-10',
        split_label: '推日',
        exercises: [
          {
            raw_name: '平板卧推',
            sets: [
              { weight: 100, unit: 'lb', reps: 10, set_type: 'warmup' },
              { weight_kg: 85, reps: 5, set_type: 'working', tags: ['failure'] },
              { weight_kg: 85, reps: 5, set_type: 'working', drops: [{ weight_kg: 60, reps: 8 }] },
            ],
          },
        ],
      }),
    ]);
    expect(w2.exitCode).toBe(0);
    const w2Id = (w2.json.data as { workout: { id: string } }).workout.id;

    const appended = runBundle([
      'workout',
      'append',
      '--dir',
      dataDir,
      '--id',
      w2Id,
      '--json',
      JSON.stringify({
        exercises: [{ raw_name: '绳索下压', sets: [{ weight_kg: 30, reps: 12 }] }],
      }),
    ]);
    expect(appended.exitCode).toBe(0);
    expect(
      (appended.json.data as { workout: { exercises: unknown[] } }).workout.exercises,
    ).toHaveLength(2);

    const edited = runBundle([
      'workout',
      'edit',
      '--dir',
      dataDir,
      '--id',
      w2Id,
      '--json',
      JSON.stringify({ notes: '状态很好' }),
    ]);
    expect(edited.exitCode).toBe(0);
    expect((edited.json.data as { workout: { notes: string } }).workout.notes).toBe('状态很好');

    const fetched = runBundle(['workout', 'get', '--dir', dataDir, '--id', w2Id]);
    expect(fetched.exitCode).toBe(0);
    expect((fetched.json.data as { workout: { id: string } }).workout.id).toBe(w2Id);

    const listed = runBundle([
      'workout',
      'list',
      '--dir',
      dataDir,
      '--from',
      '2026-12-01',
      '--to',
      '2026-12-31',
      '--limit',
      '5',
    ]);
    expect(listed.exitCode).toBe(0);
    expect((listed.json.data as { total: number }).total).toBe(2);

    const restOk = runBundle([
      'day',
      'rest',
      '--dir',
      dataDir,
      '--date',
      '2026-12-09',
      '--reason',
      'planned_rest',
    ]);
    expect(restOk.exitCode).toBe(0);
    expect((restOk.json.data as { written: boolean }).written).toBe(true);

    const dayStates = runBundle([
      'day',
      'states',
      '--dir',
      dataDir,
      '--from',
      '2026-12-09',
      '--to',
      '2026-12-10',
    ]);
    expect(dayStates.exitCode).toBe(0);
    expect(
      (dayStates.json.data as { days: { state: string }[] }).days.map((d) => d.state),
    ).toEqual(['rest', 'trained']);

    const wLog = runBundle([
      'weight',
      'log',
      '--dir',
      dataDir,
      '--weight',
      '76.2',
      '--date',
      '2026-12-10',
      '--body-fat',
      '14.8',
    ]);
    expect(wLog.exitCode).toBe(0);

    const wHist = runBundle([
      'weight',
      'history',
      '--dir',
      dataDir,
      '--from',
      '2026-12-01',
      '--to',
      '2026-12-31',
    ]);
    expect(wHist.exitCode).toBe(0);
    expect((wHist.json.data as { delta_kg: number }).delta_kg).toBe(0.7);

    const stats = runBundle([
      'stats',
      '--dir',
      dataDir,
      '--from',
      '2026-12-07',
      '--to',
      '2026-12-13',
    ]);
    expect(stats.exitCode).toBe(0);
    const statsData = stats.json.data as {
      hard_sets: number;
      previous: { hard_sets: number };
      muscle_groups: unknown[];
    };
    expect(statsData.hard_sets).toBe(3);
    expect(statsData.previous.hard_sets).toBe(2);
    expect(statsData.muscle_groups).toHaveLength(9);

    const assess = runBundle(['assess', '--dir', dataDir, '--session', w2Id]);
    expect(assess.exitCode).toBe(0);
    const assessData = assess.json.data as {
      verdict: { version: number; signals: { metric: string }[]; headline_signal: number };
      recommended_queries: string[];
    };
    expect(assessData.verdict.version).toBe(2);
    expect(assessData.verdict.signals[assessData.verdict.headline_signal]!.metric).toBe('e1rm');
    expect(assessData.recommended_queries.length).toBeGreaterThan(0);

    const beforeFiles = readdirSync(dataDir).sort();
    const beforeProfile = readFileSync(join(dataDir, 'profile.md'), 'utf8');
    const nudge = runBundle(['nudge', '--dir', dataDir, '--date', '2026-12-20']);
    expect(nudge.exitCode).toBe(0);
    expect(
      (nudge.json.data as { primary_nudge: { type: string } }).primary_nudge.type,
    ).toBe('stalled');
    expect(readdirSync(dataDir).sort()).toEqual(beforeFiles);
    expect(readFileSync(join(dataDir, 'profile.md'), 'utf8')).toBe(beforeProfile);

    const w1Id = (w1.json.data as { workout: { id: string } }).workout.id;
    const del = runBundle(['workout', 'delete', '--dir', dataDir, '--id', w1Id]);
    expect(del.exitCode).toBe(0);
    expect((del.json.data as { deleted: boolean }).deleted).toBe(true);
  });

  it('returns non-zero exit code and structured JSON error on invalid commands or inputs', () => {
    const unknown = runBundle(['nonexistent']);
    expect(unknown.exitCode).toBe(1);
    expect(unknown.json.ok).toBe(false);
    expect((unknown.json.error as { code: string }).code).toBe('UNKNOWN_COMMAND');

    const badJson = runBundle(['workout', 'log', '--dir', dataDir, '--json', '{invalid']);
    expect(badJson.exitCode).toBe(1);
    expect((badJson.json.error as { code: string }).code).toBe('INVALID_JSON');

    const tooLong = runBundle([
      'stats',
      '--dir',
      dataDir,
      '--from',
      '2025-01-01',
      '--to',
      '2026-12-31',
    ]);
    expect(tooLong.exitCode).toBe(1);
    expect((tooLong.json.error as { code: string }).code).toBe('RANGE_TOO_LARGE');

    const missing = runBundle(['assess', '--dir', dataDir, '--session', 'w_does_not_exist']);
    expect(missing.exitCode).toBe(1);
    expect((missing.json.error as { code: string }).code).toBe('NOT_FOUND');
  });

  it('auto-backfills bodyweight_kg for bodyweight exercises consistently across log, append, edit, stats, and assess', () => {
    const bwDataDir = mkdtempSync(join(tmpdir(), 'knowfit-bw-data-'));
    try {
      expect(runBundle(['init', '--dir', bwDataDir]).exitCode).toBe(0);
      expect(
        runBundle([
          'weight',
          'log',
          '--dir',
          bwDataDir,
          '--weight',
          '75',
          '--date',
          '2026-12-01',
        ]).exitCode,
      ).toBe(0);

      const logged = runBundle([
        'workout',
        'log',
        '--dir',
        bwDataDir,
        '--json',
        JSON.stringify({
          date: '2026-12-10',
          split_label: '自重训练',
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
          ],
        }),
      ]);
      expect(logged.exitCode).toBe(0);
      const logData = logged.json.data as {
        file: string;
        workout: {
          id: string;
          exercises: { sets: { bodyweight_kg: number | null }[] }[];
        };
        metrics: {
          volume: { total_kg: number; working_sets: number; skipped_sets: number };
        };
      };
      expect(logData.workout.exercises[0]!.sets.map((s) => s.bodyweight_kg)).toEqual([75, 75]);
      expect(logData.workout.exercises[1]!.sets.map((s) => s.bodyweight_kg)).toEqual([75]);
      expect(logData.metrics.volume.skipped_sets).toBe(0);
      expect(logData.metrics.volume.working_sets).toBe(3);
      expect(logData.metrics.volume.total_kg).toBe(2850);

      const md = readFileSync(logData.file, 'utf8');
      expect(md).toContain('bodyweight_kg: 75');

      const statsBefore = runBundle([
        'stats',
        '--dir',
        bwDataDir,
        '--from',
        '2026-12-10',
        '--to',
        '2026-12-10',
      ]);
      expect(statsBefore.exitCode).toBe(0);
      expect((statsBefore.json.data as { total_volume_kg: number }).total_volume_kg).toBe(2850);

      const assessBefore = runBundle([
        'assess',
        '--dir',
        bwDataDir,
        '--session',
        logData.workout.id,
      ]);
      expect(assessBefore.exitCode).toBe(0);
      const assessData = assessBefore.json.data as {
        summary: { total_volume_kg: number; working_sets: number };
        verdict: {
          signals: { metric: string; scope: { id: string | null }; current: number | null }[];
        };
      };
      expect(assessData.summary.total_volume_kg).toBe(2850);
      expect(assessData.summary.working_sets).toBe(3);
      const pullUpE1rm = assessData.verdict.signals.find(
        (s) => s.metric === 'e1rm' && s.scope.id === 'pull_up',
      );
      expect(pullUpE1rm).toBeDefined();
      expect(pullUpE1rm!.current).toBeGreaterThan(75);

      const appended = runBundle([
        'workout',
        'append',
        '--dir',
        bwDataDir,
        '--id',
        logData.workout.id,
        '--json',
        JSON.stringify({
          exercises: [{ raw_name: '双杠臂屈伸', sets: [{ weight_kg: 10, reps: 8 }] }],
        }),
      ]);
      expect(appended.exitCode).toBe(0);
      const appData = appended.json.data as {
        workout: { exercises: { sets: { bodyweight_kg: number | null }[] }[] };
        metrics: { volume: { total_kg: number; skipped_sets: number } };
      };
      expect(appData.workout.exercises[2]!.sets[0]!.bodyweight_kg).toBe(75);
      expect(appData.metrics.volume.skipped_sets).toBe(0);
      expect(appData.metrics.volume.total_kg).toBe(2850 + 85 * 8);

      const edited = runBundle([
        'workout',
        'edit',
        '--dir',
        bwDataDir,
        '--id',
        logData.workout.id,
        '--json',
        JSON.stringify({
          exercises: [{ raw_name: '高位下拉', sets: [{ weight_kg: 50, reps: 10 }] }],
        }),
      ]);
      expect(edited.exitCode).toBe(0);
      const editData = edited.json.data as {
        workout: { exercises: { sets: { bodyweight_kg: number | null }[] }[] };
        metrics: { volume: { total_kg: number } };
      };
      expect(editData.workout.exercises[0]!.sets[0]!.bodyweight_kg).toBeNull();
      expect(editData.metrics.volume.total_kg).toBe(500);
    } finally {
      rmSync(bwDataDir, { recursive: true, force: true });
    }
  });
});
