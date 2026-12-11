import type { Exercise } from '../seed/load.js';

export const MUSCLE_WEIGHTS = {
  primary: 1.0,
  secondary: 0.5,
  tertiary: 0.25,
  fallback: 1.0,
} as const;

export interface MuscleWeight {
  muscle: string;
  weight: number;
}

export function muscleWeightsOf(
  exercise: Pick<Exercise, 'primary_muscles' | 'secondary_muscles'> & {
    tertiary_muscles?: string[];
  },
): MuscleWeight[] {
  return [
    ...exercise.primary_muscles.map((muscle) => ({ muscle, weight: MUSCLE_WEIGHTS.primary })),
    ...exercise.secondary_muscles.map((muscle) => ({ muscle, weight: MUSCLE_WEIGHTS.secondary })),
    ...(exercise.tertiary_muscles ?? []).map((muscle) => ({
      muscle,
      weight: MUSCLE_WEIGHTS.tertiary,
    })),
  ];
}
