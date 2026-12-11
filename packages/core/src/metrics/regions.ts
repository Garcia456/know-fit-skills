import { MUSCLE_WEIGHTS, muscleWeightsOf } from './config.js';
import { computeVolume, type VolumeSet } from './volume.js';
import type { Seed } from '../seed/load.js';

export interface AllocExercise {
  exercise_id: string | null;
  region_fallback: string | null;
  sets: VolumeSet[];
}

export interface MuscleVolume {
  by_muscle: Record<string, number>;
  unrecognized_exercises: number;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export function allocateMuscleVolume(exercises: AllocExercise[], seed: Seed): MuscleVolume {
  const byMuscle: Record<string, number> = {};
  for (const region of seed.muscle_regions) byMuscle[region.id] = 0;

  const musclesById = new Map(seed.exercises.map((e) => [e.id, e]));
  const coversById = new Map(seed.region_fallbacks.map((f) => [f.id, f.covers]));

  let unrecognized = 0;

  for (const ex of exercises) {
    const volume = computeVolume(ex.sets).total_kg;

    const known = ex.exercise_id ? musclesById.get(ex.exercise_id) : undefined;
    if (known) {
      for (const { muscle, weight } of muscleWeightsOf(known)) {
        byMuscle[muscle] = (byMuscle[muscle] ?? 0) + volume * weight;
      }
      continue;
    }

    const covers = ex.region_fallback ? coversById.get(ex.region_fallback) : undefined;
    if (covers) {
      for (const m of covers) byMuscle[m] = (byMuscle[m] ?? 0) + volume * MUSCLE_WEIGHTS.fallback;
      continue;
    }

    unrecognized += 1;
  }

  for (const m of Object.keys(byMuscle)) byMuscle[m] = round2(byMuscle[m] ?? 0);
  return { by_muscle: byMuscle, unrecognized_exercises: unrecognized };
}
