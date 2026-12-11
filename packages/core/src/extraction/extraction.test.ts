import { describe, expect, it } from 'vitest';
import { loadSeed } from '../seed/load.js';
import {
  daysBetween,
  isValidDateKey,
  monthsSince,
  resolveDate,
  shiftDateKey,
  spanDays,
  toLocalDate,
  tryResolveDate,
  weekStartOf,
} from './dates.js';
import { buildIndex, normalizeExerciseName, normalizeKey } from './normalize.js';
import { computeStatus } from './status.js';
import { toKilograms } from './units.js';

describe('extraction/dates', () => {
  const now = new Date(2026, 11, 11, 12, 0, 0);

  it('resolves relative Chinese dates and absolute formats', () => {
    expect(toLocalDate(now)).toBe('2026-12-11');
    expect(tryResolveDate('今天', now)).toBe('2026-12-11');
    expect(tryResolveDate('昨天', now)).toBe('2026-12-10');
    expect(tryResolveDate('前天', now)).toBe('2026-12-09');
    expect(tryResolveDate('2026-05-03', now)).toBe('2026-05-03');
    expect(tryResolveDate('2025年3月9号', now)).toBe('2025-03-09');
    expect(tryResolveDate('8月15日', now)).toBe('2026-08-15');
    expect(tryResolveDate('28号', now, '2026-02-01')).toBe('2026-02-28');
    expect(tryResolveDate('30号', now, '2026-02-01')).toBeNull();
    expect(tryResolveDate('2026-02-30', now)).toBeNull();
    expect(resolveDate('不认识的时间', now)).toBe('2026-12-11');
  });

  it('computes calendar helpers deterministically', () => {
    expect(isValidDateKey('2026-12-11')).toBe(true);
    expect(isValidDateKey('2026-02-29')).toBe(false);
    expect(monthsSince('2026-06-01', now)).toBe(6);
    expect(monthsSince('2027-01-01', now)).toBe(0);
    expect(shiftDateKey('2026-12-31', 1)).toBe('2027-01-01');
    expect(weekStartOf('2026-12-11')).toBe('2026-12-07');
    expect(daysBetween('2026-12-01', '2026-12-11')).toBe(10);
    expect(spanDays('2026-12-01', '2026-12-11')).toBe(11);
  });
});

describe('extraction/units', () => {
  it('converts pounds to kilograms and preserves inferred flag', () => {
    expect(toKilograms(100, 'lb', false)).toEqual({ weight_kg: 45.36, is_inferred: false });
    expect(toKilograms(80, 'kg', false)).toEqual({ weight_kg: 80, is_inferred: false });
    expect(toKilograms(80, null, true)).toEqual({ weight_kg: 80, is_inferred: true });
    expect(toKilograms(null, 'lb', true)).toEqual({ weight_kg: null, is_inferred: true });
  });
});

describe('extraction/normalize', () => {
  it('normalizes every one of the 64 seed exercises at level 1', () => {
    const seed = loadSeed();
    expect(seed.exercises).toHaveLength(64);
    for (const ex of seed.exercises) {
      const res = normalizeExerciseName(ex.name_zh);
      expect(res.level).toBe(1);
      expect(res.exercise_id).toBe(ex.id);
      expect(res.name_zh).toBe(ex.name_zh);
    }
  });

  it('handles resolvable aliases, punctuation, guards, ambiguity, and unknown names', () => {
    expect(normalizeKey(' 平板卧推（杠铃）！ ')).toBe('平板卧推杠铃');

    expect(normalizeExerciseName('平板卧推')).toEqual({
      exercise_id: 'bench_press',
      name_zh: '杠铃卧推',
      region_fallback: null,
      level: 1,
    });
    expect(normalizeExerciseName('哑铃划船')).toEqual({
      exercise_id: 'dumbbell_row',
      name_zh: '单臂哑铃划船',
      region_fallback: null,
      level: 1,
    });
    expect(normalizeExerciseName('前蹲')).toMatchObject({ exercise_id: 'front_squat', level: 1 });
    expect(normalizeExerciseName('哈克深蹲')).toMatchObject({ exercise_id: 'hack_squat', level: 1 });
    expect(normalizeExerciseName('保加利亚分腿蹲')).toMatchObject({
      exercise_id: 'bulgarian_split_squat',
      level: 1,
    });
    expect(normalizeExerciseName('直腿硬拉')).toMatchObject({ exercise_id: 'rdl', level: 1 });
    expect(normalizeExerciseName('相扑硬拉')).toMatchObject({ exercise_id: 'sumo_deadlift', level: 1 });
    expect(normalizeExerciseName('六角杠硬拉')).toMatchObject({
      exercise_id: 'trap_bar_deadlift',
      level: 1,
    });
    expect(normalizeExerciseName('锤式弯举')).toMatchObject({ exercise_id: 'hammer_curl', level: 1 });
    expect(normalizeExerciseName('牧师凳弯举')).toMatchObject({ exercise_id: 'preacher_curl', level: 1 });

    expect(normalizeExerciseName('飞鸟')).toEqual({
      exercise_id: null,
      name_zh: null,
      region_fallback: null,
      level: 2,
    });
    expect(normalizeExerciseName('划船')).toEqual({
      exercise_id: null,
      name_zh: null,
      region_fallback: 'region_back',
      level: 2,
    });
    expect(normalizeExerciseName('推肩')).toEqual({
      exercise_id: null,
      name_zh: null,
      region_fallback: 'region_shoulder',
      level: 2,
    });

    expect(normalizeExerciseName('未知神秘动作')).toEqual({
      exercise_id: null,
      name_zh: null,
      region_fallback: null,
      level: 3,
    });
    expect(normalizeExerciseName('   ')).toEqual({
      exercise_id: null,
      name_zh: null,
      region_fallback: null,
      level: 3,
    });
  });

  it('builds index cleanly from seed without conflicts', () => {
    const idx = buildIndex(loadSeed());
    expect(idx.exact.size).toBeGreaterThan(64);
    expect(idx.byLength.length).toBe(idx.exact.size);
  });
});

describe('extraction/status', () => {
  it('computes complete and incomplete status accurately', () => {
    expect(computeStatus([])).toEqual({ status: 'incomplete', missing_fields: ['exercises'] });
    expect(
      computeStatus([
        {
          is_bodyweight: false,
          sets: [{ weight_kg: 80, reps: 8 }],
        },
      ]),
    ).toEqual({ status: 'complete', missing_fields: [] });

    expect(
      computeStatus([
        {
          is_bodyweight: true,
          sets: [{ weight_kg: null, reps: 10 }],
        },
      ]),
    ).toEqual({ status: 'complete', missing_fields: [] });

    expect(
      computeStatus([
        {
          is_bodyweight: false,
          sets: [{ weight_kg: null, reps: null }],
        },
      ]),
    ).toEqual({ status: 'incomplete', missing_fields: ['reps', 'weight_kg'] });

    expect(
      computeStatus([
        {
          is_bodyweight: false,
          sets: [
            {
              weight_kg: null,
              reps: 8,
              drops: [{ weight_kg: 60, reps: 6 }],
            },
          ],
        },
      ]),
    ).toEqual({ status: 'complete', missing_fields: [] });
  });
});
