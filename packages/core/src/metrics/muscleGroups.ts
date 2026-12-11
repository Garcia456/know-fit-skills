export type MuscleGroupId =
  | 'chest'
  | 'back'
  | 'shoulders'
  | 'quads'
  | 'hamstrings'
  | 'glutes'
  | 'arms'
  | 'core'
  | 'calves';

export interface MuscleGroup {
  id: MuscleGroupId;
  name_zh: string;
  members: readonly string[];
  weekly_low: number;
  weekly_high: number;
}

export const MUSCLE_GROUPS: readonly MuscleGroup[] = [
  {
    id: 'chest',
    name_zh: '胸',
    members: ['chest'],
    weekly_low: 10,
    weekly_high: 20,
  },
  {
    id: 'back',
    name_zh: '背',
    members: ['lats', 'back_mid', 'traps_upper', 'lower_back'],
    weekly_low: 10,
    weekly_high: 20,
  },
  {
    id: 'shoulders',
    name_zh: '肩',
    members: ['delt_ant', 'delt_lat', 'delt_post'],
    weekly_low: 10,
    weekly_high: 20,
  },
  {
    id: 'quads',
    name_zh: '股四',
    members: ['quads'],
    weekly_low: 10,
    weekly_high: 20,
  },
  {
    id: 'hamstrings',
    name_zh: '腘绳',
    members: ['hamstrings'],
    weekly_low: 10,
    weekly_high: 20,
  },
  {
    id: 'glutes',
    name_zh: '臀',
    members: ['glutes', 'adductors', 'abductors'],
    weekly_low: 10,
    weekly_high: 20,
  },
  {
    id: 'arms',
    name_zh: '手臂',
    members: ['biceps', 'triceps', 'forearm'],
    weekly_low: 8,
    weekly_high: 16,
  },
  {
    id: 'core',
    name_zh: '核心',
    members: ['abs_upper', 'abs_lower', 'obliques'],
    weekly_low: 8,
    weekly_high: 16,
  },
  {
    id: 'calves',
    name_zh: '小腿',
    members: ['calves'],
    weekly_low: 8,
    weekly_high: 16,
  },
];

const GROUP_BY_MUSCLE = new Map<string, MuscleGroup>(
  MUSCLE_GROUPS.flatMap((group) => group.members.map((muscle) => [muscle, group] as const)),
);

export const REGION_FALLBACK_LABELS: Record<string, string> = {
  region_chest: '胸',
  region_back: '背',
  region_shoulder: '肩',
  region_leg: '腿',
  region_arm: '手臂',
};

export function groupOfMuscle(muscleId: string): MuscleGroup | undefined {
  return GROUP_BY_MUSCLE.get(muscleId);
}

export function proratedWeeklyRange(
  group: Pick<MuscleGroup, 'weekly_low' | 'weekly_high'>,
  days: number,
): { low: number; high: number } {
  const factor = Math.max(0, days) / 7;
  return {
    low: Math.round(group.weekly_low * factor * 10) / 10,
    high: Math.round(group.weekly_high * factor * 10) / 10,
  };
}
