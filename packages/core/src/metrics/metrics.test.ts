import { describe, expect, it } from 'vitest';
import { loadSeed } from '../seed/load.js';
import { topBodyParts } from './bodyParts.js';
import { bodyweightLoadFactor, isBodyweightExercise } from './bodyweight.js';
import { assumedRirFor, bestE1rm, brzycki, epley, estimate1RM } from './e1rm.js';
import { countWorkingSets, summarizeHardSets } from './hardSets.js';
import { buildVolumeHook } from './hook.js';
import { MUSCLE_GROUPS, groupOfMuscle, proratedWeeklyRange } from './muscleGroups.js';
import { gapsBetween, nudgeThresholdDays } from './nudge.js';
import { buildKnowledgeQueries } from './query.js';
import { allocateMuscleVolume } from './regions.js';
import { buildAssessmentVerdict } from './verdict.js';
import { computeVolume } from './volume.js';

describe('metrics/volume', () => {
  it('computes working volume, excludes warmups, counts drops and bodyweight', () => {
    const res = computeVolume([
      { weight_kg: 40, reps: 12, set_type: 'warmup', is_inferred: false },
      { weight_kg: 80, reps: 8, set_type: 'working', is_inferred: false },
      {
        weight_kg: 80,
        reps: 6,
        set_type: 'working',
        is_inferred: true,
        tags: ['drop'],
        drops: [
          { weight_kg: 60, reps: 6 },
          { weight_kg: null, reps: 4 },
        ],
      },
      { weight_kg: 10, bodyweight_kg: 75, reps: 10, set_type: 'working', is_inferred: false },
      { weight_kg: null, reps: 8, set_type: 'working', is_inferred: false },
    ]);

    expect(res.warmup_sets).toBe(1);
    expect(res.working_sets).toBe(3);
    expect(res.skipped_sets).toBe(1);
    expect(res.inferred_sets).toBe(1);
    expect(res.total_kg).toBe(640 + 480 + 360 + 320 + 850);
  });

  it('deduplicates drops that repeat the main segment', () => {
    const res = computeVolume([
      {
        weight_kg: 60,
        reps: 8,
        set_type: 'working',
        is_inferred: false,
        drops: [
          { weight_kg: 60, reps: 8 },
          { weight_kg: 40, reps: 10 },
        ],
      },
    ]);
    expect(res.total_kg).toBe(480 + 400);
    expect(res.working_sets).toBe(1);
  });
});

describe('metrics/muscleGroups and hardSets and regions', () => {
  it('partitions all 20 muscle regions uniquely across 9 display groups', () => {
    const seed = loadSeed();
    const seen = new Set<string>();
    for (const g of MUSCLE_GROUPS) {
      for (const m of g.members) {
        expect(seen.has(m)).toBe(false);
        seen.add(m);
        expect(groupOfMuscle(m)?.id).toBe(g.id);
      }
    }
    expect(seen.size).toBe(20);
    for (const r of seed.muscle_regions) {
      expect(seen.has(r.id)).toBe(true);
    }
    expect(proratedWeeklyRange(MUSCLE_GROUPS[0]!, 14)).toEqual({ low: 20, high: 40 });
  });

  it('weights primary 1.0, secondary 0.5, tertiary 0.25 and isolates unclassified sets', () => {
    const seed = structuredClone(loadSeed());
    const bench = seed.exercises.find((e) => e.id === 'bench_press')!;
    bench.tertiary_muscles = ['lats'];

    const hard = summarizeHardSets(
      [
        {
          exercise_id: 'bench_press',
          region_fallback: null,
          raw_name: '平板卧推',
          sets: [
            { weight_kg: 40, reps: 10, set_type: 'warmup', is_inferred: false },
            { weight_kg: 80, reps: 8, set_type: 'working', is_inferred: false },
            { weight_kg: 80, reps: 8, set_type: 'working', is_inferred: true },
          ],
        },
        {
          exercise_id: null,
          region_fallback: 'region_back',
          raw_name: '划船',
          sets: [{ weight_kg: 50, reps: 10, set_type: 'working', is_inferred: false }],
        },
        {
          exercise_id: null,
          region_fallback: null,
          raw_name: '神秘动作',
          sets: [{ weight_kg: 20, reps: 12, set_type: 'working', is_inferred: false }],
        },
      ],
      seed,
    );

    expect(countWorkingSets([{ weight_kg: 80, reps: 8, set_type: 'working', is_inferred: false }])).toBe(1);
    expect(hard.total).toBe(4);
    expect(hard.warmup_sets).toBe(1);
    expect(hard.inferred_hard_sets).toBe(1);
    expect(hard.by_muscle.chest).toBe(2);
    expect(hard.by_muscle.delt_ant).toBe(1);
    expect(hard.by_muscle.triceps).toBe(1);
    expect(hard.by_muscle.lats).toBe(0.5);
    expect(hard.by_group.chest).toBe(2);
    expect(hard.by_group.shoulders).toBe(1);
    expect(hard.by_group.arms).toBe(1);
    expect(hard.by_group.back).toBe(0.5);
    expect(hard.unclassified.hard_sets).toBe(2);
    expect(hard.unclassified.by_region.region_back).toBe(1);
    expect(hard.unclassified.unrecognized_hard_sets).toBe(1);

    const sumMuscle = Object.values(hard.by_muscle).reduce((a, b) => a + b, 0);
    const sumGroup = Object.values(hard.by_group).reduce((a, b) => a + b, 0);
    expect(Math.round(sumGroup * 100)).toBe(Math.round(sumMuscle * 100));

    const alloc = allocateMuscleVolume(
      [
        {
          exercise_id: 'bench_press',
          region_fallback: null,
          sets: [{ weight_kg: 100, reps: 10, set_type: 'working', is_inferred: false }],
        },
        {
          exercise_id: null,
          region_fallback: 'region_back',
          sets: [{ weight_kg: 50, reps: 10, set_type: 'working', is_inferred: false }],
        },
        {
          exercise_id: null,
          region_fallback: null,
          sets: [{ weight_kg: 10, reps: 10, set_type: 'working', is_inferred: false }],
        },
      ],
      seed,
    );
    expect(alloc.by_muscle.chest).toBe(1000);
    expect(alloc.by_muscle.triceps).toBe(500);
    expect(alloc.by_muscle.lats).toBe(250 + 500);
    expect(alloc.unrecognized_exercises).toBe(1);
    expect(topBodyParts(alloc.by_muscle, seed.muscle_regions).length).toBeGreaterThan(0);
  });
});

describe('metrics/bodyweight and e1rm', () => {
  it('identifies bodyweight exercises and load factors', () => {
    expect(isBodyweightExercise('pull_up')).toBe(true);
    expect(isBodyweightExercise('bench_press')).toBe(false);
    expect(bodyweightLoadFactor('push_up')).toBe(0.64);
    expect(bodyweightLoadFactor('pull_up')).toBe(1);
    expect(bodyweightLoadFactor('bench_press')).toBe(0);
  });

  it('estimates 1RM with Epley/Brzycki average and RPE/RIR adjustment', () => {
    expect(epley(100, 1)).toBe(100);
    expect(brzycki(100, 1)).toBe(100);
    expect(estimate1RM(100, 1)).toEqual({ value: 100, low: 100, high: 100 });
    expect(estimate1RM(100, 11)).toBeNull();
    const est5 = estimate1RM(100, 5)!;
    expect(est5.value).toBeGreaterThan(110);
    expect(est5.low).toBeLessThanOrEqual(est5.value);
    expect(est5.high).toBeGreaterThanOrEqual(est5.value);

    expect(
      assumedRirFor({ weight_kg: 80, reps: 5, set_type: 'working', is_inferred: false, rpe: 8 }, 9),
    ).toBe(2);
    expect(
      assumedRirFor(
        { weight_kg: 80, reps: 5, set_type: 'working', is_inferred: false, tags: ['failure'] },
        8,
      ),
    ).toBeNull();

    const best = bestE1rm(
      [
        { weight_kg: 40, reps: 5, set_type: 'warmup', is_inferred: false },
        { weight_kg: 100, reps: 5, set_type: 'working', is_inferred: false, rpe: 8 },
        { weight_kg: 80, reps: 12, set_type: 'working', is_inferred: false },
      ],
      { assumedRpe: 9 },
    );
    expect(best).not.toBeNull();
    expect(best!.reps).toBe(5);
    expect(best!.assumedRir).toBe(2);
    expect(best!.effectiveReps).toBe(7);
  });
});

describe('metrics/verdict, hook, nudge, query', () => {
  it('never picks tonnage as headline and builds digit-free knowledge queries', () => {
    const seed = loadSeed();
    const hard = summarizeHardSets(
      [
        {
          exercise_id: 'bench_press',
          region_fallback: null,
          raw_name: '平板卧推',
          sets: [
            { weight_kg: 85, reps: 5, set_type: 'working', is_inferred: false, tags: ['failure'] },
            { weight_kg: 85, reps: 5, set_type: 'working', is_inferred: false },
          ],
        },
      ],
      seed,
    );

    const verdict = buildAssessmentVerdict({
      session: { session_id: 'w_1', session_date: '2026-12-10', split_label: '推日' },
      hard,
      exercises: [
        {
          exercise_id: 'bench_press',
          label: '平板卧推',
          hard_sets: 2,
          current_e1rm: 99,
          current_reps: 5,
          current_assumed_rir: null,
          current_to_failure: true,
          bodyweight_factor: 0,
          history: [
            {
              date: '2026-12-03',
              e1rm: 94,
              bodyweight: 75,
              reps: 5,
              assumedRir: null,
              toFailure: true,
            },
          ],
        },
      ],
      groups: [
        {
          id: 'chest',
          label: '胸',
          current: 12,
          prior_4w_avg: 8,
          from: '2026-12-07',
          to: '2026-12-10',
          confidence: 'high',
        },
      ],
      tonnage: { current: 2000, baseline: 1000 },
      prev_split_hard_sets: 2,
      bodyweight: 75,
      default_rpe: 8,
    });

    expect(verdict.version).toBe(2);
    expect(verdict.signals[verdict.headline_signal]!.metric).toBe('e1rm');
    expect(verdict.signals[verdict.headline_signal]!.metric).not.toBe('tonnage');

    const queries = buildKnowledgeQueries(verdict, '增肌', ['胸', '三头']);
    expect(queries.length).toBeGreaterThanOrEqual(1);
    for (const q of queries) {
      expect(/\d/.test(q)).toBe(false);
    }

    expect(buildVolumeHook({ current: 1200, baseline: 1000, split_label: '推日' }).delta_pct).toBe(20);
    expect(buildVolumeHook({ current: 1200, baseline: null, split_label: '推日' }).delta_pct).toBeNull();
    expect(nudgeThresholdDays(gapsBetween(['2026-12-01', '2026-12-05', '2026-12-09']))).toBe(8);
    expect(nudgeThresholdDays([1])).toBe(7);
    expect(nudgeThresholdDays([10, 10])).toBe(14);
  });
});
