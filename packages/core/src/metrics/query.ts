import {
  isAssessmentVerdict,
  type AssessmentSignal,
  type AssessmentVerdict,
  type Verdict,
} from '../contracts/metrics.js';

export const FALLBACK_QUERY = '训练 容量 调整';

function scopeWords(verdict: Verdict, bodyParts: readonly string[]): string {
  const split = verdict.scope.split_label;
  return [split, ...bodyParts].filter((part): part is string => Boolean(part?.trim())).join(' ');
}

function queryForSignal(
  signal: AssessmentSignal,
  prefix: string,
  scope: string,
): string {
  const suffix = scope ? ` ${scope}` : '';
  const target = signal.scope.label?.trim() ? ` ${signal.scope.label.trim()}` : suffix;

  switch (signal.metric) {
    case 'e1rm':
      if (signal.status === 'below') return `${prefix}${target} 力量下降 怎么调整`;
      if (signal.status === 'above') return `${prefix}${target} 力量上涨 要不要加量`;
      return `${prefix}${target} 力量停滞 怎么突破`;
    case 'weekly_sets':
      if (signal.status === 'below') return `${prefix}${target} 训练量比过去四周少 怎么调整`;
      if (signal.status === 'above') return `${prefix}${target} 训练量比过去四周多 要不要调整`;
      return `${prefix}${target} 训练量稳定 怎么安排`;
    case 'hard_sets':
      if (signal.status === 'below') return `${prefix}${suffix} 训练组数下降 怎么调整`;
      if (signal.status === 'above') return `${prefix}${suffix} 训练组数偏多 恢复`;
      return `${prefix}${suffix} 训练组数 怎么安排`;
    case 'bodyweight':
      return signal.status === 'above'
        ? `${prefix} 体重上涨 增肌 怎么调整`
        : `${prefix} 体重下降 减脂 怎么调整`;
    case 'relative_strength':
      return `${prefix}${target} 相对力量 怎么提升`;
    case 'pr':
      return `${prefix}${target} 个人纪录 之后怎么练`;
    default:
      return `${prefix}${suffix} 训练 怎么调整`;
  }
}

export function templateQuery(
  verdict: Verdict,
  goal: string | null,
  bodyParts: readonly string[] = [],
): string | null {
  if (isAssessmentVerdict(verdict)) {
    const signal = verdict.signals[verdict.headline_signal];
    if (!signal) return null;
    const prefix = goal?.trim() ? goal.trim() : '训练';
    const scope = scopeWords(verdict, bodyParts);
    return queryForSignal(signal, prefix, scope);
  }

  const split = verdict.scope.split_label;
  const delta = verdict.delta_pct;
  if (!split || delta === null) return null;

  const prefix = goal?.trim() ? goal.trim() : '训练';
  const parts = bodyParts.length > 0 ? ` ${bodyParts.join(' ')}` : '';
  if (delta <= -10) return `${prefix} ${split}${parts} 训练容量下降 怎么调整`;
  if (delta >= 10) return `${prefix} ${split}${parts} 训练容量上涨 要不要加量`;
  return `${prefix} ${split}${parts} 训练容量停滞 怎么突破`;
}

export function buildKnowledgeQueries(
  verdict: AssessmentVerdict | null,
  goal: string | null,
  bodyParts: readonly string[] = [],
): string[] {
  if (!verdict) {
    const prefix = goal?.trim() ? goal.trim() : '训练';
    const parts = bodyParts.length > 0 ? ` ${bodyParts.join(' ')}` : '';
    return [`${prefix}${parts} 训练安排 怎么调整`.trim()];
  }

  const prefix = goal?.trim() ? goal.trim() : '训练';
  const scope = scopeWords(verdict, bodyParts);
  const queries: string[] = [];
  const seen = new Set<string>();

  const pushUnique = (q: string | null): void => {
    if (!q) return;
    const normalized = q.replace(/\s+/g, ' ').trim();
    if (!normalized || /\d/.test(normalized) || seen.has(normalized)) return;
    seen.add(normalized);
    queries.push(normalized);
  };

  const headline = verdict.signals[verdict.headline_signal];
  if (headline) {
    pushUnique(queryForSignal(headline, prefix, scope));
  }

  for (let i = 0; i < verdict.signals.length; i++) {
    if (i === verdict.headline_signal) continue;
    const signal = verdict.signals[i]!;
    if (signal.metric === 'tonnage') continue;
    if (signal.status === 'above' || signal.status === 'below') {
      pushUnique(queryForSignal(signal, prefix, scope));
    }
    if (queries.length >= 3) break;
  }

  if (queries.length === 0) {
    pushUnique(FALLBACK_QUERY);
  }
  return queries;
}
