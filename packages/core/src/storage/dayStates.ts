import { existsSync, readFileSync } from 'node:fs';
import { z } from 'zod';
import { isValidDateKey } from '../extraction/dates.js';
import { writeFileAtomic } from './atomic.js';
import { dataPaths } from './paths.js';

export const DaySourceSchema = z.enum(['user', 'plan', 'import']);

export const DayStateRecordSchema = z.object({
  status: z.enum(['rest', 'unlogged']),
  reason: z.string().nullable().optional(),
  source: DaySourceSchema.default('user'),
});

export const DayStatesMapSchema = z.record(
  z.string().refine((v) => isValidDateKey(v), 'date key must be YYYY-MM-DD'),
  DayStateRecordSchema,
);

export type DaySource = z.infer<typeof DaySourceSchema>;
export type DayStateRecord = z.infer<typeof DayStateRecordSchema>;
export type DayStatesMap = Record<string, DayStateRecord>;

export function readDayStates(dataDir: string): DayStatesMap {
  const paths = dataPaths(dataDir);
  if (!existsSync(paths.dayStates)) return {};
  const raw = readFileSync(paths.dayStates, 'utf8');
  if (!raw.trim()) return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('Invalid JSON in day-states.json');
  }
  return DayStatesMapSchema.parse(parsed);
}

export function writeDayStates(dataDir: string, states: DayStatesMap): string {
  const paths = dataPaths(dataDir);
  const validated = DayStatesMapSchema.parse(states);
  const sorted: DayStatesMap = {};
  for (const key of Object.keys(validated).sort()) {
    const item = validated[key]!;
    sorted[key] =
      item.reason !== undefined && item.reason !== null
        ? { status: item.status, reason: item.reason, source: item.source }
        : { status: item.status, source: item.source };
  }
  writeFileAtomic(paths.dayStates, `${JSON.stringify(sorted, null, 2)}\n`);
  return paths.dayStates;
}

export function setDayState(dataDir: string, date: string, record: DayStateRecord): string {
  if (!isValidDateKey(date)) {
    throw new Error(`Invalid date: ${date}`);
  }
  const current = readDayStates(dataDir);
  current[date] = DayStateRecordSchema.parse(record);
  return writeDayStates(dataDir, current);
}

export function clearDayState(dataDir: string, date: string): boolean {
  const current = readDayStates(dataDir);
  if (!(date in current)) return false;
  const next: DayStatesMap = Object.fromEntries(
    Object.entries(current).filter(([key]) => key !== date),
  );
  writeDayStates(dataDir, next);
  return true;
}
