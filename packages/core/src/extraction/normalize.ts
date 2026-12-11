import { loadSeed, type Seed } from '../seed/load.js';

const GUARD_BLOCKERS: Record<string, string[]> = {
  深蹲: ['前', '哈克', '保加利亚'],
  硬拉: ['罗马尼亚', '直腿', '相扑', '六角杠'],
  弯举: ['锤式', '牧师'],
};

export type MatchLevel = 1 | 2 | 3;

export interface NormalizationResult {
  exercise_id: string | null;
  name_zh: string | null;
  region_fallback: string | null;
  level: MatchLevel;
}

type Tier = 1 | 2;

type Indexed = { text: string; tier: Tier } & (
  | { kind: 'name'; exerciseId: string; nameZh: string }
  | { kind: 'resolvable'; exerciseId: string; nameZh: string; blockedOn: string[] }
  | { kind: 'alias'; exerciseId: string; nameZh: string; blockedOn: string[] }
  | { kind: 'ambiguous'; fallback: string | null }
);

export interface ExerciseIndex {
  exact: Map<string, Indexed>;
  byLength: Indexed[];
}

export function normalizeKey(s: string): string {
  return s
    .replace(/\s/g, '')
    .replace(/[（）()【】「」『』，,。.、·:：;；!！?？'"“”‘’\-—_/\\|+*×°%[\]]/g, '')
    .toLowerCase();
}

export function buildIndex(seed: Seed = loadSeed()): ExerciseIndex {
  const nameZhById = new Map(seed.exercises.map((e) => [e.id, e.name_zh]));
  const exact = new Map<string, Indexed>();

  const put = (entry: Indexed): void => {
    const prev = exact.get(entry.text);
    if (!prev) {
      exact.set(entry.text, entry);
      return;
    }

    if (prev.tier < entry.tier) return;
    if (entry.tier < prev.tier) {
      exact.set(entry.text, entry);
      return;
    }

    if (prev.kind === 'ambiguous' || entry.kind === 'ambiguous') {
      throw new Error(
        `alias key conflict: "${entry.text}" mixes ambiguous and resolved entries`,
      );
    }
    if (prev.exerciseId !== entry.exerciseId) {
      throw new Error(
        `alias key "${entry.text}" maps to two different ids: ${prev.exerciseId} / ${entry.exerciseId}`,
      );
    }
    const blockedOn = [
      ...(prev.kind === 'resolvable' || prev.kind === 'alias' ? prev.blockedOn : []),
      ...(entry.kind === 'resolvable' || entry.kind === 'alias' ? entry.blockedOn : []),
    ];
    exact.set(entry.text, {
      text: entry.text,
      tier: entry.tier,
      kind: 'resolvable',
      exerciseId: entry.exerciseId,
      nameZh: entry.nameZh,
      blockedOn,
    });
  };

  for (const ex of seed.exercises) {
    put({
      text: normalizeKey(ex.name_zh),
      tier: 1,
      kind: 'name',
      exerciseId: ex.id,
      nameZh: ex.name_zh,
    });
  }

  const rules = seed.alias_rules as
    | {
        resolvable?: { alias: string; resolves_to: string; $guard?: string }[];
        ambiguous?: { alias: string; fallback?: string | null }[];
      }
    | undefined;

  for (const r of rules?.resolvable ?? []) {
    put({
      text: normalizeKey(r.alias),
      tier: 1,
      kind: 'resolvable',
      exerciseId: r.resolves_to,
      nameZh: nameZhById.get(r.resolves_to) ?? r.resolves_to,
      blockedOn: GUARD_BLOCKERS[r.alias] ?? [],
    });
  }
  for (const r of rules?.ambiguous ?? []) {
    put({ text: normalizeKey(r.alias), tier: 1, kind: 'ambiguous', fallback: r.fallback ?? null });
  }

  for (const ex of seed.exercises) {
    for (const alias of ex.aliases) {
      put({
        text: normalizeKey(alias),
        tier: 2,
        kind: 'alias',
        exerciseId: ex.id,
        nameZh: ex.name_zh,
        blockedOn: GUARD_BLOCKERS[alias] ?? [],
      });
    }
  }

  const byLength = [...exact.values()].sort((a, b) => b.text.length - a.text.length);
  return { exact, byLength };
}

let cached: ExerciseIndex | null = null;
function index(): ExerciseIndex {
  cached ??= buildIndex();
  return cached;
}

function blocked(entry: Indexed, rawKey: string): boolean {
  return (
    (entry.kind === 'resolvable' || entry.kind === 'alias') &&
    entry.blockedOn.some((b) => rawKey.includes(b))
  );
}

function toResult(entry: Indexed, level: MatchLevel, rawKey: string): NormalizationResult {
  if (entry.kind === 'ambiguous') {
    return { exercise_id: null, name_zh: null, region_fallback: entry.fallback, level: 2 };
  }
  if (blocked(entry, rawKey)) {
    return { exercise_id: null, name_zh: null, region_fallback: null, level: 3 };
  }
  return {
    exercise_id: entry.exerciseId,
    name_zh: entry.nameZh,
    region_fallback: null,
    level,
  };
}

export function normalizeExerciseName(rawName: string): NormalizationResult {
  const key = normalizeKey(rawName);
  const idx = index();
  if (!key) return { exercise_id: null, name_zh: null, region_fallback: null, level: 3 };

  const hit = idx.exact.get(key);
  if (hit && !blocked(hit, key)) return toResult(hit, 1, key);

  if (hit && hit.kind === 'ambiguous') return toResult(hit, 2, key);

  for (const entry of idx.byLength) {
    if (!key.includes(entry.text)) continue;
    if (blocked(entry, key)) continue;
    if (entry.kind === 'ambiguous') return toResult(entry, 2, key);
    return toResult(entry, 1, key);
  }

  return { exercise_id: null, name_zh: null, region_fallback: null, level: 3 };
}
