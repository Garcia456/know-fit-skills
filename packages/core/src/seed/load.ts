import { z } from 'zod';
import exercisesJson from './exercises.json' with { type: 'json' };

const MuscleRegionSchema = z.object({
  id: z.string(),
  name_zh: z.string(),
  name_en: z.string(),
  face: z.enum(['front', 'back']),
  coarse: z.string(),
});

const ExerciseSchema = z.object({
  id: z.string(),
  name_zh: z.string(),
  aliases: z.array(z.string()),
  equipment: z.array(z.string()),
  mechanic: z.string().nullable(),
  primary_muscles: z.array(z.string()),
  secondary_muscles: z.array(z.string()),
  tertiary_muscles: z.array(z.string()).default([]),
  coarse: z.array(z.string()),
});

const RegionFallbackSchema = z.object({
  id: z.string(),
  covers: z.array(z.string()),
  triggers: z.array(z.string()),
});

export const SeedSchema = z.object({
  $schema_version: z.string(),
  $source: z.string(),
  $generated: z.string(),
  $counts: z.object({
    muscle_regions: z.number().int(),
    exercises: z.number().int(),
    region_fallbacks: z.number().int(),
  }),
  $notes: z.array(z.string()),
  muscle_regions: z.array(MuscleRegionSchema),
  exercises: z.array(ExerciseSchema),
  region_fallbacks: z.array(RegionFallbackSchema),
  alias_rules: z.unknown().optional(),
});

export type Seed = z.infer<typeof SeedSchema>;
export type MuscleRegion = z.infer<typeof MuscleRegionSchema>;
export type Exercise = z.infer<typeof ExerciseSchema>;

let cachedSeed: Seed | null = null;

export function parseSeed(raw: unknown): Seed {
  const seed = SeedSchema.parse(raw);

  const known = new Set(seed.muscle_regions.map((m) => m.id));
  const unknown: string[] = [];
  const duplicated: string[] = [];

  for (const ex of seed.exercises) {
    const declared = [
      ...ex.primary_muscles,
      ...ex.secondary_muscles,
      ...ex.tertiary_muscles,
    ];
    for (const m of declared) {
      if (!known.has(m)) unknown.push(`exercise ${ex.id} -> ${m}`);
    }
    const seen = new Set<string>();
    for (const m of declared) {
      if (seen.has(m)) duplicated.push(`exercise ${ex.id} -> ${m}`);
      seen.add(m);
    }
  }
  for (const fb of seed.region_fallbacks) {
    for (const m of fb.covers) {
      if (!known.has(m)) unknown.push(`fallback ${fb.id} -> ${m}`);
    }
  }

  if (unknown.length) {
    throw new Error(`seed references unknown muscle id:\n  ${unknown.join('\n  ')}`);
  }
  if (duplicated.length) {
    throw new Error(`seed declares duplicate muscle in exercise:\n  ${duplicated.join('\n  ')}`);
  }
  return seed;
}

export function loadSeed(): Seed {
  cachedSeed ??= parseSeed(exercisesJson);
  return cachedSeed;
}
