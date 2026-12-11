import type { ProtocolWeightPoint } from '../shared/protocol.js';

export interface WeightChartProps {
  points: ProtocolWeightPoint[];
  latest: ProtocolWeightPoint | null;
  deltaKg: number | null;
}

function formatMd(dateKey: string): string {
  const parts = dateKey.split('-');
  if (parts.length !== 3) return dateKey;
  return `${Number(parts[1])}/${Number(parts[2])}`;
}

export function WeightChart({ points, latest, deltaKg }: WeightChartProps) {
  if (points.length === 0) {
    return (
      <div className="kf-card kf-weight-card" data-testid="knowfit-weight-empty">
        <div className="kf-card-head">
          <h4>体重曲线</h4>
          <span className="kf-badge">暂无记录</span>
        </div>
        <p className="kf-muted-line">在对话中记录体重后，此处自动绘制变化趋势。</p>
      </div>
    );
  }

  const width = 320;
  const height = 84;
  const values = points.map((p) => p.weight_kg);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const coords = points.map((p, idx) => {
    const x = points.length === 1 ? width / 2 : 10 + (idx * (width - 20)) / (points.length - 1);
    const y = 14 + (1 - (p.weight_kg - min) / span) * 56;
    return { x, y };
  });
  const lastCoord = coords.at(-1)!;
  const firstDate = points[0]!.date;
  const lastDate = points.at(-1)!.date;
  const midDate = points.length >= 3 ? points[Math.floor(points.length / 2)]!.date : null;
  const axisDates = midDate ? [firstDate, midDate, lastDate] : points.length >= 2 ? [firstDate, lastDate] : [firstDate];

  return (
    <div className="kf-card kf-weight-card" data-testid="knowfit-weight-chart">
      <div className="kf-card-head">
        <h4>体重曲线</h4>
        <div className="kf-weight-meta">
          {latest ? <strong>{latest.weight_kg.toFixed(1)} kg</strong> : null}
          {deltaKg !== null ? (
            <span className={`kf-badge${deltaKg > 0 ? ' is-up' : deltaKg < 0 ? ' is-down' : ''}`}>
              {deltaKg > 0 ? `+${deltaKg.toFixed(1)}` : deltaKg.toFixed(1)} kg
            </span>
          ) : null}
        </div>
      </div>

      <svg
        width="100%"
        height={height}
        viewBox={`0 0 ${String(width)} ${String(height)}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={`体重折线：${points.map((p) => `${formatMd(p.date)} ${p.weight_kg}kg`).join('，')}`}
      >
        <line x1="0" y1="18" x2={width} y2="18" className="kf-chart-grid" />
        <line x1="0" y1="44" x2={width} y2="44" className="kf-chart-grid" />
        <line x1="0" y1="70" x2={width} y2="70" className="kf-chart-grid" />
        {coords.length >= 2 ? (
          <polyline
            points={coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ')}
            fill="none"
            className="kf-chart-line"
            strokeWidth="2"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        ) : null}
        {coords.map((c, idx) => (
          <circle
            key={points[idx]!.date}
            cx={c.x}
            cy={c.y}
            r={idx === coords.length - 1 ? 4.5 : 2.5}
            className={idx === coords.length - 1 ? 'kf-chart-dot-latest' : 'kf-chart-dot'}
          />
        ))}
        <title>{`${lastDate}: ${lastCoord ? String(latest?.weight_kg ?? '') : ''} kg`}</title>
      </svg>

      <div className="kf-chart-axis">
        {axisDates.map((d, idx) => (
          <span key={`${d}-${String(idx)}`}>{formatMd(d)}</span>
        ))}
      </div>
    </div>
  );
}
