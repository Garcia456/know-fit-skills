import { loadSeed } from '../seed/load.js';

let cached: Set<string> | null = null;

export function bodyweightExerciseIds(): Set<string> {
  cached ??= new Set(
    loadSeed()
      .exercises.filter((e) => e.equipment.includes('自重'))
      .map((e) => e.id),
  );
  return cached;
}

export function isBodyweightExercise(exerciseId: string | null): boolean {
  return exerciseId !== null && bodyweightExerciseIds().has(exerciseId);
}

const BODYWEIGHT_LOAD_FACTORS: Record<string, number> = {
  push_up: 0.64,
  dip: 1,
  pull_up: 1,
  chin_up: 1,
};

export function bodyweightLoadFactor(exerciseId: string | null): number {
  return exerciseId === null ? 0 : (BODYWEIGHT_LOAD_FACTORS[exerciseId] ?? 0);
}
