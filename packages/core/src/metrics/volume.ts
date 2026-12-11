export interface VolumeDrop {
  weight_kg: number | null;
  reps: number | null;
}

export interface VolumeSet {
  weight_kg: number | null;
  reps: number | null;
  set_type: 'warmup' | 'working';
  is_inferred: boolean;
  rpe?: number | null;
  bodyweight_kg?: number | null;
  tags?: ('failure' | 'drop' | 'rest_pause')[];
  drops?: VolumeDrop[] | null;
}

export interface VolumeSummary {
  total_kg: number;
  working_sets: number;
  warmup_sets: number;
  skipped_sets: number;
  inferred_sets: number;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

function effectiveWeight(weight: number | null, bodyweight: number | null): number | null {
  if (weight === null && bodyweight === null) return null;
  return (weight ?? 0) + (bodyweight ?? 0);
}

export function computeVolume(sets: VolumeSet[]): VolumeSummary {
  let total = 0;
  let working = 0;
  let warmup = 0;
  let skipped = 0;
  let inferred = 0;

  for (const s of sets) {
    if (s.set_type === 'warmup') {
      warmup += 1;
      continue;
    }

    const drops = s.drops ?? [];
    let counted = false;

    const dropsCarryMain =
      drops.length > 0 &&
      drops[0] !== undefined &&
      drops[0].weight_kg === s.weight_kg &&
      drops[0].reps === s.reps;

    if (!dropsCarryMain) {
      const w = effectiveWeight(s.weight_kg, s.bodyweight_kg ?? null);
      if (w !== null && s.reps !== null) {
        total += w * s.reps;
        counted = true;
      }
    }

    for (const d of drops) {
      const w = effectiveWeight(d.weight_kg ?? s.weight_kg, s.bodyweight_kg ?? null);
      if (w === null || d.reps === null) continue;
      total += w * d.reps;
      counted = true;
    }

    if (counted) {
      working += 1;
      if (s.is_inferred) inferred += 1;
    } else {
      skipped += 1;
    }
  }

  return {
    total_kg: round2(total),
    working_sets: working,
    warmup_sets: warmup,
    skipped_sets: skipped,
    inferred_sets: inferred,
  };
}
