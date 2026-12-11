import { useMemo, useState } from 'react';
import {
  REGION_IDS,
  REGION_NAMES,
  computeHeatTiers,
  viewPaths,
  type RegionId,
} from './bodyMap.js';

export interface BodyHeatMapProps {
  byMuscleSets: Record<string, number>;
  byMuscleVolume?: Record<string, number>;
}

const VIEWS = [
  { view: 'FRONT' as const, label: '正面', viewBox: '0 0 35 93' },
  { view: 'BACK' as const, label: '背面', viewBox: '37 0 35 93' },
];

function formatNum(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

export function BodyHeatMap({ byMuscleSets, byMuscleVolume }: BodyHeatMapProps) {
  const [selected, setSelected] = useState<RegionId | null>(null);
  const tiers = useMemo(() => computeHeatTiers(byMuscleSets), [byMuscleSets]);

  const frontData = useMemo(() => viewPaths('FRONT'), []);
  const backData = useMemo(() => viewPaths('BACK'), []);

  const topActive = useMemo(() => {
    return REGION_IDS.map((id) => ({
      id,
      name: REGION_NAMES[id],
      sets: byMuscleSets[id] ?? 0,
      volume: byMuscleVolume?.[id] ?? 0,
    }))
      .filter((r) => r.sets > 0)
      .sort((a, b) => b.sets - a.sets);
  }, [byMuscleSets, byMuscleVolume]);

  const activeRegion = selected ?? topActive[0]?.id ?? null;

  return (
    <div className="kf-body-map" data-testid="knowfit-body-heatmap">
      <div className="kf-body-map__views">
        {VIEWS.map(({ view, label, viewBox }) => {
          const { groups, silhouettes } = view === 'FRONT' ? frontData : backData;
          return (
            <div key={view} className="kf-body-map__pane">
              <svg
                viewBox={viewBox}
                className="kf-body-map__svg"
                role="img"
                aria-label={`${label}20区肌肉热力图`}
              >
                {silhouettes.map((d, i) => (
                  <path key={`s-${String(i)}`} d={d} className="kf-body-silhouette" />
                ))}
                {groups.map((group) => {
                  if (group.paths.length === 0) return null;
                  const isSelected = activeRegion === group.region;
                  const setsVal = byMuscleSets[group.region] ?? 0;
                  return (
                    <g
                      key={group.region}
                      data-region={group.region}
                      data-tier={tiers[group.region]}
                      className={`kf-body-region kf-heat-${String(tiers[group.region])}${isSelected ? ' is-selected' : ''}`}
                      onClick={() => {
                        setSelected(group.region);
                      }}
                    >
                      <title>{`${REGION_NAMES[group.region]}: ${formatNum(setsVal)} 加权组`}</title>
                      {group.paths.map((d, i) => (
                        <path key={i} d={d} />
                      ))}
                    </g>
                  );
                })}
              </svg>
              <span className="kf-body-map__caption">{label}</span>
            </div>
          );
        })}
      </div>

      <div className="kf-heat-legend">
        <span>未练</span>
        <span className="kf-heat-dot kf-heat-0" />
        <span className="kf-heat-dot kf-heat-1" />
        <span className="kf-heat-dot kf-heat-2" />
        <span className="kf-heat-dot kf-heat-3" />
        <span className="kf-heat-dot kf-heat-4" />
        <span>高负荷</span>
      </div>

      {activeRegion ? (
        <div className="kf-region-focus" data-testid="knowfit-region-focus">
          <span className="kf-region-focus__name">{REGION_NAMES[activeRegion]}</span>
          <span className="kf-region-focus__val">
            {formatNum(byMuscleSets[activeRegion] ?? 0)} 加权组
            {byMuscleVolume && (byMuscleVolume[activeRegion] ?? 0) > 0
              ? ` · ${Math.round(byMuscleVolume[activeRegion] ?? 0).toLocaleString()} kg`
              : ''}
          </span>
        </div>
      ) : (
        <div className="kf-muted-line">当前区间暂无肌群训练记录</div>
      )}
    </div>
  );
}
