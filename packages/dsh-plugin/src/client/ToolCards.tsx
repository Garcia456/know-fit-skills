import type {
  ProtocolAssessmentSignal,
  ProtocolSessionAssessment,
  ProtocolStatsRange,
  ProtocolStoredWorkout,
  ProtocolWorkoutMetrics,
} from '../shared/protocol.js';

export interface ToolViewBlockLike {
  readonly callId: string;
  readonly kind?: string;
  readonly isError?: boolean;
  readonly error?: { readonly name?: string; readonly code?: string; readonly message?: string };
  readonly content?: readonly { readonly type?: string; readonly text?: string }[];
  readonly presentationMeta?: unknown;
  readonly call?: { readonly argsRaw?: string };
  readonly argsRaw?: string;
}

export interface KnowfitToolCardProps {
  readonly phase: 'preparing' | 'start' | 'result';
  readonly toolName?: string;
  readonly block: ToolViewBlockLike;
}

interface LogWorkoutPayload {
  mode?: 'log' | 'append' | 'edit';
  workout: ProtocolStoredWorkout;
  metrics: ProtocolWorkoutMetrics;
}

const MISSING_LABELS: Record<'exercises' | 'reps' | 'weight_kg', string> = {
  exercises: '动作',
  reps: '次数',
  weight_kg: '重量',
};

function parseToolPayload<T>(block: ToolViewBlockLike): T | null {
  if (block.presentationMeta && typeof block.presentationMeta === 'object') {
    return block.presentationMeta as T;
  }
  if (Array.isArray(block.content)) {
    for (const part of block.content) {
      if (part.type === 'text' && typeof part.text === 'string') {
        try {
          return JSON.parse(part.text) as T;
        } catch {
          continue;
        }
      }
    }
  }
  return null;
}

function extractErrorText(block: ToolViewBlockLike): string {
  if (Array.isArray(block.content)) {
    const texts = block.content
      .filter((c) => c.type === 'text' && typeof c.text === 'string')
      .map((c) => c.text!.trim())
      .filter(Boolean);
    if (texts.length > 0) return texts.join('\n');
  }
  if (block.error?.message) return block.error.message;
  if (block.error?.code) return `${block.error.name ?? 'Error'}: ${block.error.code}`;
  return '工具执行失败';
}

function formatOneDecimal(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

function signalStatusLabel(signal: ProtocolAssessmentSignal): string {
  if (signal.status === 'insufficient') return '基线不足';
  if (signal.metric === 'e1rm' || signal.metric === 'relative_strength') {
    return signal.status === 'above' ? '进步' : signal.status === 'below' ? '下滑' : '持平';
  }
  if (signal.metric === 'weekly_sets') {
    return signal.status === 'above'
      ? '高于均值'
      : signal.status === 'below'
        ? '低于均值'
        : '接近均值';
  }
  return signal.status === 'above' ? '偏高' : signal.status === 'below' ? '偏低' : '稳定';
}

function signalValueLabel(signal: ProtocolAssessmentSignal): string {
  const val = signal.current ?? 0;
  if (
    signal.metric === 'e1rm' ||
    signal.metric === 'tonnage' ||
    signal.metric === 'bodyweight' ||
    signal.metric === 'pr'
  ) {
    return `${formatOneDecimal(val)} kg`;
  }
  if (signal.metric === 'relative_strength') {
    return `${val.toFixed(2)}×`;
  }
  if (signal.metric === 'weekly_sets') {
    return `${formatOneDecimal(val)} 加权组`;
  }
  return `${formatOneDecimal(val)} 组`;
}

function PendingCard({ title, phase }: { title: string; phase: 'preparing' | 'start' }) {
  return (
    <article className="kf-root kf-tool-card is-pending" data-phase={phase}>
      <div className="kf-card-head">
        <h4>{title}</h4>
        <span className="kf-badge">{phase === 'preparing' ? '准备中…' : '计算中…'}</span>
      </div>
    </article>
  );
}

function ErrorCard({ title, message }: { title: string; message: string }) {
  return (
    <article className="kf-root kf-tool-card is-error" role="alert">
      <div className="kf-card-head">
        <h4>{title}</h4>
        <span className="kf-badge is-error">失败</span>
      </div>
      <p className="kf-error-text">{message}</p>
    </article>
  );
}

export function KnowfitLogWorkoutCard(props: KnowfitToolCardProps) {
  if (props.phase === 'preparing' || props.phase === 'start') {
    return <PendingCard title="记录训练" phase={props.phase} />;
  }
  if (props.block.isError) {
    return <ErrorCard title="记录训练" message={extractErrorText(props.block)} />;
  }
  const data = parseToolPayload<LogWorkoutPayload>(props.block);
  if (!data?.workout || !data.metrics) {
    return <ErrorCard title="记录训练" message="返回数据格式无法解析" />;
  }

  const { workout, metrics } = data;
  const incomplete = workout.status === 'incomplete';
  const inferredCount = metrics.volume.inferred_sets;
  const modeLabel =
    data.mode === 'append' ? '已追加训练' : data.mode === 'edit' ? '已更新训练' : '训练已记录';

  return (
    <article className="kf-root kf-tool-card" data-testid="knowfit-card-log-workout">
      <div className="kf-card-head">
        <h4>{modeLabel}</h4>
        <span className={`kf-badge${incomplete ? ' is-warn' : ' is-ok'}`}>
          {incomplete ? '待补全' : '已记完'}
        </span>
      </div>

      <p className="kf-meta-line">
        {workout.date} · {workout.split_label ?? '未标分化'} · {workout.exercises.length} 个动作
      </p>

      <div className="kf-ex-list">
        {workout.exercises.map((ex, idx) => (
          <div key={`${ex.raw_name}-${String(idx)}`} className="kf-ex-row">
            <div className="kf-ex-row__head">
              <strong>{ex.name_zh ?? ex.raw_name}</strong>
              {ex.match_level === 3 ? <span className="kf-badge is-warn">待归类</span> : null}
            </div>
            <div className="kf-set-pills">
              {ex.sets.map((s, si) => (
                <span key={si} className={`kf-set-pill${s.set_type === 'warmup' ? ' is-warmup' : ''}`}>
                  {s.set_type === 'warmup' ? '热身 ' : ''}
                  {s.weight_kg !== null ? `${String(s.weight_kg)}kg` : s.bodyweight_kg !== null ? `自重${String(s.bodyweight_kg)}kg` : '?kg'}
                  {' × '}
                  {s.reps !== null ? String(s.reps) : '?'}
                  {s.is_inferred ? ' (推测)' : ''}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>

      <div className="kf-summary-strip">
        <span>合计（有效组）</span>
        <strong>
          {metrics.hard_sets.total} 组 · {Math.round(metrics.volume.total_kg).toLocaleString()} kg
        </strong>
      </div>

      {metrics.hook.baseline !== null && metrics.hook.delta_pct !== null ? (
        <div className="kf-hook-line">
          较上次{metrics.hook.scope.split_label ?? '同分化'}容量{' '}
          <strong>
            {metrics.hook.delta_pct > 0 ? `+${metrics.hook.delta_pct.toFixed(1)}%` : `${metrics.hook.delta_pct.toFixed(1)}%`}
          </strong>
        </div>
      ) : null}

      {incomplete && workout.missing_fields.length > 0 ? (
        <div className="kf-alert is-warn">
          缺少：{workout.missing_fields.map((f) => MISSING_LABELS[f]).join(' / ')}，补齐后容量更准确
        </div>
      ) : null}

      {inferredCount > 0 ? (
        <div className="kf-alert is-info">
          包含 {inferredCount} 组系统推测重量，可在右侧面板核对修改
        </div>
      ) : null}
    </article>
  );
}

export function KnowfitGetStatsCard(props: KnowfitToolCardProps) {
  if (props.phase === 'preparing' || props.phase === 'start') {
    return <PendingCard title="训练区间统计" phase={props.phase} />;
  }
  if (props.block.isError) {
    return <ErrorCard title="训练区间统计" message={extractErrorText(props.block)} />;
  }
  const stats = parseToolPayload<ProtocolStatsRange>(props.block);
  if (!stats?.muscle_groups) {
    return <ErrorCard title="训练区间统计" message="统计结果格式无法解析" />;
  }

  const deltaSign = stats.previous.delta > 0 ? '+' : '';
  const pctText =
    stats.previous.delta_pct === null
      ? ''
      : ` (${stats.previous.delta_pct > 0 ? '+' : ''}${stats.previous.delta_pct.toFixed(1)}%)`;

  return (
    <article className="kf-root kf-tool-card" data-testid="knowfit-card-get-stats">
      <div className="kf-card-head">
        <h4>训练区间统计</h4>
        <span className="kf-badge">
          {stats.from} ~ {stats.to}
        </span>
      </div>

      <div className="kf-kpi-grid">
        <div className="kf-kpi-card">
          <span className="kf-kpi-label">总有效组</span>
          <strong className="kf-kpi-value">{stats.hard_sets} 组</strong>
          <span
            className={`kf-kpi-delta${
              stats.previous.delta > 0 ? ' is-up' : stats.previous.delta < 0 ? ' is-down' : ''
            }`}
          >
            环比 {deltaSign}
            {stats.previous.delta} 组{pctText}
          </span>
        </div>
        <div className="kf-kpi-card">
          <span className="kf-kpi-label">总容量</span>
          <strong className="kf-kpi-value">
            {Math.round(stats.total_volume_kg).toLocaleString()} kg
          </strong>
          <span className="kf-kpi-delta">训练 {stats.training_days} 天</span>
        </div>
      </div>

      <div className="kf-group-list">
        {stats.muscle_groups.map((group) => {
          const maxRef = Math.max(group.prorated_high, 1);
          const pct = Math.min(100, Math.round((group.hard_sets / maxRef) * 100));
          const band =
            group.hard_sets < group.prorated_low
              ? 'low'
              : group.hard_sets > group.prorated_high
                ? 'high'
                : 'within';
          return (
            <div key={group.id} className="kf-group-row" data-group={group.id}>
              <div className="kf-group-row__top">
                <span className="kf-group-row__name">{group.name_zh}</span>
                <span className="kf-group-row__nums">
                  <strong>{formatOneDecimal(group.hard_sets)}</strong>
                  <span>
                    {' '}
                    / 周 {group.weekly_low}–{group.weekly_high} 组
                  </span>
                </span>
              </div>
              <div className="kf-progress-track">
                <div className={`kf-progress-fill is-${band}`} style={{ width: `${String(pct)}%` }} />
              </div>
            </div>
          );
        })}
      </div>
    </article>
  );
}

export function KnowfitAssessSessionCard(props: KnowfitToolCardProps) {
  if (props.phase === 'preparing' || props.phase === 'start') {
    return <PendingCard title="单次训练评估" phase={props.phase} />;
  }
  if (props.block.isError) {
    return <ErrorCard title="单次训练评估" message={extractErrorText(props.block)} />;
  }
  const assessment = parseToolPayload<ProtocolSessionAssessment>(props.block);
  if (!assessment?.session_id) {
    return <ErrorCard title="单次训练评估" message="评估结果格式无法解析" />;
  }

  const verdict = assessment.verdict;
  const headline = verdict ? verdict.signals[verdict.headline_signal] : null;

  return (
    <article className="kf-root kf-tool-card" data-testid="knowfit-card-assess-session">
      <div className="kf-card-head">
        <h4>单次训练评估</h4>
        <span className={`kf-badge is-${headline?.status ?? 'insufficient'}`}>
          {headline ? signalStatusLabel(headline) : '数据不足'}
        </span>
      </div>

      <p className="kf-meta-line">
        {assessment.date} · {assessment.split_label ?? '未标分化'} · {assessment.summary.hard_sets}{' '}
        有效组 · {Math.round(assessment.summary.total_volume_kg).toLocaleString()} kg
      </p>

      {verdict ? (
        <>
          <ul className="kf-signal-list" aria-label="多信号评估明细">
            {verdict.signals.map((signal, idx) => (
              <li
                key={`${signal.metric}-${signal.scope.id ?? String(idx)}`}
                className={`kf-signal-row${idx === verdict.headline_signal ? ' is-headline' : ''}`}
              >
                <span className="kf-signal-label">{signal.scope.label ?? signal.metric}</span>
                <span className="kf-signal-val">{signalValueLabel(signal)}</span>
                <span className={`kf-badge is-${signal.status}`}>
                  {signalStatusLabel(signal)}
                </span>
              </li>
            ))}
          </ul>

          <p className="kf-muted-line">
            覆盖：{verdict.coverage.working_sets} 正式组
            {verdict.coverage.inferred_sets > 0
              ? ` · ${String(verdict.coverage.inferred_sets)} 组推测`
              : ''}
            {verdict.coverage.unclassified_sets > 0
              ? ` · ${String(verdict.coverage.unclassified_sets)} 组未归类`
              : ''}
          </p>
        </>
      ) : (
        <p className="kf-muted-line">当前训练尚无有效正式组，暂无法生成多信号 verdict。</p>
      )}

      {assessment.recommended_queries.length > 0 ? (
        <div className="kf-query-box">
          <span className="kf-query-box__title">推荐知识库检索主题</span>
          <div className="kf-query-chips">
            {assessment.recommended_queries.map((query, idx) => (
              <span key={`${query}-${String(idx)}`} className="kf-chip">
                {query}
              </span>
            ))}
          </div>
        </div>
      ) : null}
    </article>
  );
}
