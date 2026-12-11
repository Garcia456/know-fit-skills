import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { z } from 'zod';
import { isValidDateKey } from '../extraction/dates.js';
import { writeFileAtomic } from './atomic.js';
import { parseFrontmatter, stringifyFrontmatter } from './frontmatter.js';
import { dataPaths } from './paths.js';

export const ProfileSchema = z.object({
  height_cm: z.number().positive().nullable().default(null),
  goal: z.string().nullable().default(null),
  training_frequency: z.number().int().min(1).max(14).nullable().default(null),
  default_rpe: z.number().min(7).max(10).nullable().default(null),
  training_started_on: z
    .string()
    .refine((v) => isValidDateKey(v), 'training_started_on must be YYYY-MM-DD')
    .nullable()
    .default(null),
  unit_pref: z.enum(['kg', 'lb']).default('kg'),
  updated_at: z.string(),
});

export const ProfilePatchSchema = z.object({
  height_cm: z.number().positive().nullable().optional(),
  goal: z.string().nullable().optional(),
  training_frequency: z.number().int().min(1).max(14).nullable().optional(),
  default_rpe: z.number().min(7).max(10).nullable().optional(),
  training_started_on: z
    .string()
    .refine((v) => isValidDateKey(v), 'training_started_on must be YYYY-MM-DD')
    .nullable()
    .optional(),
  unit_pref: z.enum(['kg', 'lb']).optional(),
  weight_kg: z.number().positive().optional(),
  body_fat_pct: z.number().min(1).max(75).nullable().optional(),
  date: z
    .string()
    .refine((v) => isValidDateKey(v), 'date must be YYYY-MM-DD')
    .optional(),
});

export type Profile = z.infer<typeof ProfileSchema>;
export type ProfilePatch = z.infer<typeof ProfilePatchSchema>;

export function defaultProfile(now: Date = new Date()): Profile {
  return {
    height_cm: null,
    goal: null,
    training_frequency: null,
    default_rpe: null,
    training_started_on: null,
    unit_pref: 'kg',
    updated_at: now.toISOString(),
  };
}

function fmt(value: string | number | null): string {
  return value === null ? '-' : String(value);
}

export function renderProfileMarkdown(profile: Profile): string {
  const lines = [
    '# 训练档案',
    '',
    '| 字段 | 当前值 |',
    '| --- | --- |',
    `| 身高 (cm) | ${fmt(profile.height_cm)} |`,
    `| 训练目标 | ${fmt(profile.goal)} |`,
    `| 每周训练频次 | ${fmt(profile.training_frequency)} |`,
    `| 默认 RPE | ${fmt(profile.default_rpe)} |`,
    `| 开始训练日期 | ${fmt(profile.training_started_on)} |`,
    `| 重量单位偏好 | ${profile.unit_pref} |`,
    `| 更新时间 | ${profile.updated_at} |`,
  ];
  return lines.join('\n');
}

export function readProfile(dataDir: string): Profile | null {
  const paths = dataPaths(dataDir);
  if (!existsSync(paths.profile)) return null;
  const content = readFileSync(paths.profile, 'utf8');
  const { data } = parseFrontmatter(content);
  return ProfileSchema.parse(data);
}

export function writeProfile(dataDir: string, profile: Profile): { file: string; profile: Profile } {
  const paths = dataPaths(dataDir);
  const validated = ProfileSchema.parse(profile);
  const markdown = stringifyFrontmatter(validated, renderProfileMarkdown(validated));
  writeFileAtomic(paths.profile, markdown);
  return { file: paths.profile, profile: validated };
}

export function initDataDir(
  dataDir: string,
  now: Date = new Date(),
): { data_dir: string; created: string[]; existing: string[]; profile: Profile } {
  const paths = dataPaths(dataDir);
  const created: string[] = [];
  const existing: string[] = [];

  if (existsSync(paths.root)) {
    existing.push(paths.root);
  } else {
    mkdirSync(paths.root, { recursive: true });
    created.push(paths.root);
  }

  if (existsSync(paths.workoutsDir)) {
    existing.push(paths.workoutsDir);
  } else {
    mkdirSync(paths.workoutsDir, { recursive: true });
    created.push(paths.workoutsDir);
  }

  const currentProfile = readProfile(paths.root);
  if (currentProfile) {
    existing.push(paths.profile);
    return { data_dir: paths.root, created, existing, profile: currentProfile };
  }

  const fresh = defaultProfile(now);
  writeProfile(paths.root, fresh);
  created.push(paths.profile);
  return { data_dir: paths.root, created, existing, profile: fresh };
}
