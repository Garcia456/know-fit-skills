import type { MissingField, RecordStatus } from '../contracts/extraction.js';

export interface StatusSet {
  weight_kg: number | null;
  reps: number | null;
  tags?: ('failure' | 'drop' | 'rest_pause')[];
  drops?: { weight_kg: number | null; reps: number | null }[] | null;
}

export interface StatusExercise {
  is_bodyweight: boolean;
  sets: StatusSet[];
}

export interface RecordCompleteness {
  status: RecordStatus;
  missing_fields: MissingField[];
}

export function computeStatus(exercises: StatusExercise[]): RecordCompleteness {
  const missing: MissingField[] = [];

  if (exercises.length === 0) missing.push('exercises');

  const sets = exercises.flatMap((e) => e.sets.map((s) => ({ ...s, is_bodyweight: e.is_bodyweight })));
  if (sets.some((s) => s.reps === null || s.drops?.some((d) => d.reps === null))) {
    missing.push('reps');
  }

  const weightMissing = sets.some((s) => {
    if (s.is_bodyweight) return false;
    if (s.weight_kg !== null) return false;
    if (s.drops && s.drops.length > 0) return s.drops.every((d) => d.weight_kg === null);
    return true;
  });
  if (weightMissing) missing.push('weight_kg');

  return {
    status: missing.length ? 'incomplete' : 'complete',
    missing_fields: missing,
  };
}
