import type { VolumeHook } from '../contracts/metrics.js';

export function buildVolumeHook(input: {
  current: number;
  baseline: number | null;
  split_label: string | null;
}): VolumeHook {
  const { current, baseline, split_label } = input;
  const delta_pct =
    baseline === null || baseline <= 0 ? null : Math.round(((current - baseline) / baseline) * 100);

  return {
    metric: 'volume',
    scope: { split_label },
    current,
    baseline,
    delta_pct,
    baseline_kind: 'prev_same_split',
  };
}
