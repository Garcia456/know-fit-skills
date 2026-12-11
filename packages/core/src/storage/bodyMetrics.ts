import { existsSync, readFileSync } from 'node:fs';
import { z } from 'zod';
import type { WeightHistory } from '../contracts/metrics.js';
import { isValidDateKey, mondayOfDate, shiftDateKey, toLocalDate } from '../extraction/dates.js';
import { writeFileAtomic } from './atomic.js';
import { dataPaths } from './paths.js';

export const BodyMetricSchema = z.object({
  date: z.string().refine((v) => isValidDateKey(v), 'date must be YYYY-MM-DD'),
  weight_kg: z.number().positive(),
  body_fat_pct: z.number().min(1).max(75).nullable().default(null),
});

export type BodyMetric = z.infer<typeof BodyMetricSchema>;

const round2 = (n: number) => Math.round(n * 100) / 100;

export function readBodyMetrics(dataDir: string): BodyMetric[] {
  const paths = dataPaths(dataDir);
  if (!existsSync(paths.bodyMetrics)) return [];

  const raw = readFileSync(paths.bodyMetrics, 'utf8');
  const byDate = new Map<string, BodyMetric>();
  const lines = raw.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!.trim();
    if (!line) continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      throw new Error(`Invalid JSON on line ${i + 1} of body-metrics.jsonl`);
    }
    const entry = BodyMetricSchema.parse(parsed);
    byDate.set(entry.date, {
      date: entry.date,
      weight_kg: round2(entry.weight_kg),
      body_fat_pct: entry.body_fat_pct === null ? null : round2(entry.body_fat_pct),
    });
  }

  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export function writeBodyMetrics(dataDir: string, entries: BodyMetric[]): string {
  const paths = dataPaths(dataDir);
  const byDate = new Map<string, BodyMetric>();
  for (const entry of entries) {
    const validated = BodyMetricSchema.parse(entry);
    byDate.set(validated.date, {
      date: validated.date,
      weight_kg: round2(validated.weight_kg),
      body_fat_pct: validated.body_fat_pct === null ? null : round2(validated.body_fat_pct),
    });
  }
  const sorted = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
  const content = sorted.map((item) => JSON.stringify(item)).join('\n') + (sorted.length ? '\n' : '');
  writeFileAtomic(paths.bodyMetrics, content);
  return paths.bodyMetrics;
}

export function upsertBodyMetric(
  dataDir: string,
  input: { date: string; weight_kg: number; body_fat_pct?: number | null },
): { entry: BodyMetric; total_records: number; file: string } {
  const current = readBodyMetrics(dataDir);
  const entry = BodyMetricSchema.parse({
    date: input.date,
    weight_kg: round2(input.weight_kg),
    body_fat_pct: input.body_fat_pct ?? null,
  });
  const byDate = new Map(current.map((item) => [item.date, item]));
  byDate.set(entry.date, entry);
  const next = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
  const file = writeBodyMetrics(dataDir, next);
  return { entry, total_records: next.length, file };
}

export function latestWeightOnOrBefore(dataDir: string, date: string): number | null {
  const metrics = readBodyMetrics(dataDir);
  let found: number | null = null;
  for (const row of metrics) {
    if (row.date <= date) found = row.weight_kg;
    else break;
  }
  return found;
}

function clampWeeks(n: number): number {
  return Math.min(Math.max(Math.trunc(n), 1), 52);
}

export function getWeightHistory(
  dataDir: string,
  options: { weeks?: number; from?: string; to?: string; now?: Date } = {},
): WeightHistory & { from: string; to: string | null; weeks: number | null } {
  const metrics = readBodyMetrics(dataDir);
  let from: string;
  const to: string | null = options.to ?? null;
  let weeks: number | null = null;

  if (options.from) {
    from = options.from;
  } else {
    weeks = clampWeeks(options.weeks ?? 8);
    const monday = mondayOfDate(options.now ?? new Date());
    from = shiftDateKey(toLocalDate(monday), -7 * (weeks - 1));
  }

  const points = metrics
    .filter((m) => m.date >= from && (to === null || m.date <= to))
    .map((m) => ({
      date: m.date,
      weight_kg: m.weight_kg,
      body_fat_pct: m.body_fat_pct,
    }));

  const latest = points.at(-1) ?? null;
  const first = points[0];

  return {
    from,
    to,
    weeks,
    points,
    latest,
    delta_kg: points.length >= 2 && latest && first ? round2(latest.weight_kg - first.weight_kg) : null,
  };
}
