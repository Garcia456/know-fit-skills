import { daysBetween } from '../extraction/dates.js';

const DEFAULT_THRESHOLD_DAYS = 7;
const MIN_THRESHOLD_DAYS = 7;
const MAX_THRESHOLD_DAYS = 14;

export function nudgeThresholdDays(gaps: number[]): number {
  const valid = gaps.filter((g) => Number.isFinite(g) && g > 0);
  if (valid.length < 2) return DEFAULT_THRESHOLD_DAYS;
  const avg = valid.reduce((sum, g) => sum + g, 0) / valid.length;
  return Math.min(MAX_THRESHOLD_DAYS, Math.max(MIN_THRESHOLD_DAYS, Math.round(avg * 2)));
}

export function gapsBetween(dates: string[]): number[] {
  const unique = [...new Set(dates)].sort();
  const gaps: number[] = [];
  for (let i = 1; i < unique.length; i++) {
    gaps.push(daysBetween(unique[i - 1]!, unique[i]!));
  }
  return gaps;
}
