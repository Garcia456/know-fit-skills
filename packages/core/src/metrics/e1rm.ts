import type { VolumeSet } from './volume.js';

export const MAX_E1RM_REPS = 10;

const round2 = (n: number) => Math.round(n * 100) / 100;

export interface E1rmOptions {
  bodyweightFactor?: number;
  maxReps?: number;
  assumedRpe?: number | null;
}

export interface E1rmResult {
  value: number;
  low: number;
  high: number;
  reps: number;
  effectiveReps: number;
  assumedRir: number | null;
  totalLoad: number;
  externalLoad: number;
  bodyweightLoad: number;
  toFailure: boolean;
}

export function epley(weightKg: number, reps: number): number {
  if (reps <= 1) return weightKg;
  return weightKg * (1 + reps / 30);
}

export function brzycki(weightKg: number, reps: number): number {
  if (reps <= 1) return weightKg;
  return (weightKg * 36) / (37 - reps);
}

export function estimate1RM(
  weightKg: number,
  reps: number,
  maxReps = MAX_E1RM_REPS,
): { value: number; low: number; high: number } | null {
  if (!Number.isFinite(weightKg) || weightKg <= 0) return null;
  if (!Number.isInteger(reps) || reps < 1 || reps > maxReps) return null;
  if (reps === 1) {
    return { value: round2(weightKg), low: round2(weightKg), high: round2(weightKg) };
  }
  const e = epley(weightKg, reps);
  const b = brzycki(weightKg, reps);
  return {
    value: round2((e + b) / 2),
    low: round2(Math.min(e, b)),
    high: round2(Math.max(e, b)),
  };
}

export function effectiveLoad(set: VolumeSet, bodyweightFactor = 0): number {
  const external = set.weight_kg ?? 0;
  const bodyweight = set.bodyweight_kg ?? 0;
  return external + bodyweight * bodyweightFactor;
}

export function usableForE1rm(set: VolumeSet, options: E1rmOptions = {}): boolean {
  const maxReps = options.maxReps ?? MAX_E1RM_REPS;
  const factor = options.bodyweightFactor ?? 0;
  return (
    set.set_type === 'working' &&
    !set.is_inferred &&
    set.reps !== null &&
    Number.isInteger(set.reps) &&
    set.reps >= 1 &&
    set.reps <= maxReps &&
    effectiveLoad(set, factor) > 0
  );
}

export function assumedRirFor(set: VolumeSet, assumedRpe: number | null | undefined): number | null {
  if (set.tags?.includes('failure')) return null;
  const effectiveRpe =
    set.rpe !== null && set.rpe !== undefined && Number.isFinite(set.rpe)
      ? set.rpe
      : assumedRpe;
  if (effectiveRpe === null || effectiveRpe === undefined) return null;
  if (!Number.isFinite(effectiveRpe) || effectiveRpe < 7 || effectiveRpe > 10) return null;
  return Math.round(10 - effectiveRpe);
}

export function bestE1rm(sets: VolumeSet[], options: E1rmOptions = {}): E1rmResult | null {
  const factor = options.bodyweightFactor ?? 0;
  let best: E1rmResult | null = null;

  for (const set of sets) {
    if (!usableForE1rm(set, options)) continue;
    const totalLoad = effectiveLoad(set, factor);
    const assumedRir = assumedRirFor(set, options.assumedRpe);
    const effectiveReps = set.reps! + (assumedRir ?? 0);
    if (effectiveReps > (options.maxReps ?? MAX_E1RM_REPS)) continue;
    const estimate = estimate1RM(totalLoad, effectiveReps, options.maxReps);
    if (!estimate) continue;
    const externalLoad = set.weight_kg ?? 0;
    const candidate: E1rmResult = {
      value: estimate.value,
      low: estimate.low,
      high: estimate.high,
      reps: set.reps!,
      effectiveReps,
      assumedRir,
      totalLoad: round2(totalLoad),
      externalLoad: round2(externalLoad),
      bodyweightLoad: round2(totalLoad - externalLoad),
      toFailure: set.tags?.includes('failure') ?? false,
    };
    if (best === null || candidate.value > best.value) best = candidate;
  }

  return best;
}
