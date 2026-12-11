import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  ProtocolCalendarResponse,
  ProtocolDayStateEntry,
  ProtocolStatsRange,
  ProtocolStoredWorkout,
  ProtocolWorkoutDetailResponse,
  ProtocolWorkoutEditPayload,
} from '../shared/protocol.js';
import type { KnowfitClientApi } from './api.js';
import { BodyHeatMap } from './BodyHeatMap.js';
import { WeightChart } from './WeightChart.js';

export type RangePreset = 'week' | 'month' | '30d';
export type DashboardTab = 'overview' | 'calendar';

export interface SidebarDashboardProps {
  api: KnowfitClientApi;
  now?: Date;
  initialTab?: DashboardTab;
}

function formatDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${String(y)}-${m}-${d}`;
}

function addDays(date: Date, delta: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + delta);
}

function computePresetRange(preset: RangePreset, now: Date): { from: string; to: string } {
  const to = formatDateKey(now);
  if (preset === 'week') {
    const day = now.getDay();
    const offset = day === 0 ? -6 : 1 - day;
    return { from: formatDateKey(addDays(now, offset)), to };
  }
  if (preset === 'month') {
    const first = new Date(now.getFullYear(), now.getMonth(), 1);
    return { from: formatDateKey(first), to };
  }
  return { from: formatDateKey(addDays(now, -29)), to };
}

function monthRange(year: number, monthIndex: number): { from: string; to: string; daysInMonth: number; firstWeekday: number } {
  const first = new Date(year, monthIndex, 1);
  const last = new Date(year, monthIndex + 1, 0);
  const jsDay = first.getDay();
  const mondayFirst = jsDay === 0 ? 6 : jsDay - 1;
  return {
    from: formatDateKey(first),
    to: formatDateKey(last),
    daysInMonth: last.getDate(),
    firstWeekday: mondayFirst,
  };
}

function formatDeltaPct(delta: number, pct: number | null): string {
  const sign = delta > 0 ? '+' : '';
  if (pct === null) return `${sign}${String(delta)} 组`;
  const pctSign = pct > 0 ? '+' : '';
  return `${sign}${String(delta)} 组 (${pctSign}${pct.toFixed(1)}%)`;
}

function formatOneDecimal(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

interface EditableSet {
  weight_kg: string;
  reps: string;
  set_type: 'warmup' | 'working';
  rpe: string;
  notes: string;
}

interface EditableExercise {
  raw_name: string;
  sets: EditableSet[];
}

interface WorkoutEditorDraft {
  split_label: string;
  notes: string;
  exercises: EditableExercise[];
}

function workoutToDraft(workout: ProtocolStoredWorkout): WorkoutEditorDraft {
  return {
    split_label: workout.split_label ?? '',
    notes: workout.notes ?? '',
    exercises: workout.exercises.map((ex) => ({
      raw_name: ex.raw_name,
      sets: ex.sets.map((s) => ({
        weight_kg: s.weight_kg === null ? '' : String(s.weight_kg),
        reps: s.reps === null ? '' : String(s.reps),
        set_type: s.set_type,
        rpe: s.rpe === null ? '' : String(s.rpe),
        notes: s.notes ?? '',
      })),
    })),
  };
}

function draftToPayload(draft: WorkoutEditorDraft): ProtocolWorkoutEditPayload {
  return {
    split_label: draft.split_label.trim() || null,
    notes: draft.notes.trim() || null,
    exercises: draft.exercises
      .filter((ex) => ex.raw_name.trim().length > 0)
      .map((ex) => ({
        raw_name: ex.raw_name.trim(),
        sets: ex.sets.map((s) => ({
          weight_kg: s.weight_kg.trim() === '' ? null : Number(s.weight_kg),
          reps: s.reps.trim() === '' ? null : Math.max(0, Math.round(Number(s.reps))),
          set_type: s.set_type,
          rpe: s.rpe.trim() === '' ? null : Number(s.rpe),
          notes: s.notes.trim() || null,
        })),
      })),
  };
}

const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日'];

export function SidebarDashboard({
  api,
  now: nowProp,
  initialTab = 'overview',
}: SidebarDashboardProps) {
  const anchor = useMemo(() => nowProp ?? new Date(), [nowProp]);
  const [activeTab, setActiveTab] = useState<DashboardTab>(initialTab);
  const [rangePreset, setRangePreset] = useState<RangePreset>('week');
  const [stats, setStats] = useState<ProtocolStatsRange | null>(null);
  const [statsLoading, setStatsLoading] = useState(false);
  const [statsError, setStatsError] = useState<string | null>(null);

  const [calYear, setCalYear] = useState(() => anchor.getFullYear());
  const [calMonth, setCalMonth] = useState(() => anchor.getMonth());
  const [calendar, setCalendar] = useState<ProtocolCalendarResponse | null>(null);
  const [calendarLoading, setCalendarLoading] = useState(false);
  const [calendarError, setCalendarError] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState(() => formatDateKey(anchor));

  const [selectedWorkoutId, setSelectedWorkoutId] = useState<string | null>(null);
  const [workoutDetail, setWorkoutDetail] = useState<ProtocolWorkoutDetailResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<WorkoutEditorDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [restReason, setRestReason] = useState('');

  const activeRange = useMemo(() => computePresetRange(rangePreset, anchor), [rangePreset, anchor]);
  const activeMonth = useMemo(() => monthRange(calYear, calMonth), [calYear, calMonth]);

  const loadStats = useCallback(async () => {
    setStatsLoading(true);
    setStatsError(null);
    try {
      const data = await api.getStats(activeRange.from, activeRange.to);
      setStats(data);
    } catch (error) {
      setStatsError(error instanceof Error ? error.message : String(error));
    } finally {
      setStatsLoading(false);
    }
  }, [api, activeRange.from, activeRange.to]);

  const loadCalendar = useCallback(async () => {
    setCalendarLoading(true);
    setCalendarError(null);
    try {
      const data = await api.getCalendar(activeMonth.from, activeMonth.to);
      setCalendar(data);
    } catch (error) {
      setCalendarError(error instanceof Error ? error.message : String(error));
    } finally {
      setCalendarLoading(false);
    }
  }, [api, activeMonth.from, activeMonth.to]);

  useEffect(() => {
    if (activeTab === 'overview') {
      void loadStats();
    }
  }, [activeTab, loadStats]);

  useEffect(() => {
    if (activeTab === 'calendar') {
      void loadCalendar();
    }
  }, [activeTab, loadCalendar]);

  const dayMap = useMemo(() => {
    const map = new Map<string, ProtocolDayStateEntry>();
    for (const entry of calendar?.days ?? []) {
      map.set(entry.date, entry);
    }
    return map;
  }, [calendar]);

  const selectedDayEntry = dayMap.get(selectedDate) ?? null;
  const selectedDayWorkouts = useMemo(
    () => (calendar?.workouts ?? []).filter((w) => w.date === selectedDate),
    [calendar, selectedDate],
  );

  useEffect(() => {
    const firstId = selectedDayWorkouts[0]?.id ?? null;
    setSelectedWorkoutId(firstId);
    setEditing(false);
    setDraft(null);
    setStatusMessage(null);
  }, [selectedDate, selectedDayWorkouts]);

  useEffect(() => {
    if (!selectedWorkoutId) {
      setWorkoutDetail(null);
      return;
    }
    let cancelled = false;
    setDetailLoading(true);
    api
      .getWorkout(selectedWorkoutId)
      .then((detail) => {
        if (!cancelled) {
          setWorkoutDetail(detail);
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setStatusMessage(error instanceof Error ? error.message : String(error));
        }
      })
      .finally(() => {
        if (!cancelled) {
          setDetailLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [api, selectedWorkoutId]);

  const handleStartEdit = () => {
    if (!workoutDetail) return;
    setDraft(workoutToDraft(workoutDetail.workout));
    setEditing(true);
    setStatusMessage(null);
  };

  const handleSaveEdit = async () => {
    if (!workoutDetail || !draft) return;
    setSaving(true);
    setStatusMessage(null);
    try {
      const updated = await api.updateWorkout(workoutDetail.workout.id, draftToPayload(draft));
      setWorkoutDetail(updated);
      setEditing(false);
      setDraft(null);
      setStatusMessage('已保存到本地 workouts/*.md');
      void loadCalendar();
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setSaving(false);
    }
  };

  const handleMarkDay = async (status: 'rest' | 'unlogged' | 'clear') => {
    setSaving(true);
    setStatusMessage(null);
    try {
      await api.setDayState({
        date: selectedDate,
        status,
        reason: status === 'rest' ? restReason.trim() || null : null,
      });
      setRestReason('');
      setStatusMessage(
        status === 'rest'
          ? `已将 ${selectedDate} 标记为休息日`
          : status === 'unlogged'
            ? `已将 ${selectedDate} 标记为未记录`
            : `已清除 ${selectedDate} 的日期标记`,
      );
      await loadCalendar();
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setSaving(false);
    }
  };

  const shiftMonth = (delta: number) => {
    const next = new Date(calYear, calMonth + delta, 1);
    setCalYear(next.getFullYear());
    setCalMonth(next.getMonth());
  };

  const updateSetField = (
    exIdx: number,
    setIdx: number,
    field: keyof EditableSet,
    value: string,
  ) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const nextExercises = prev.exercises.map((ex, ei) => {
        if (ei !== exIdx) return ex;
        return {
          ...ex,
          sets: ex.sets.map((s, si) =>
            si === setIdx ? { ...s, [field]: value } : s,
          ),
        };
      });
      return { ...prev, exercises: nextExercises };
    });
  };

  const addSetRow = (exIdx: number) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const nextExercises = prev.exercises.map((ex, ei) => {
        if (ei !== exIdx) return ex;
        const last = ex.sets.at(-1);
        return {
          ...ex,
          sets: [
            ...ex.sets,
            {
              weight_kg: last?.weight_kg ?? '',
              reps: last?.reps ?? '',
              set_type: 'working' as const,
              rpe: last?.rpe ?? '',
              notes: '',
            },
          ],
        };
      });
      return { ...prev, exercises: nextExercises };
    });
  };

  const removeSetRow = (exIdx: number, setIdx: number) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const nextExercises = prev.exercises.map((ex, ei) => {
        if (ei !== exIdx) return ex;
        return { ...ex, sets: ex.sets.filter((_, si) => si !== setIdx) };
      });
      return { ...prev, exercises: nextExercises };
    });
  };

  return (
    <div className="kf-root kf-sidebar" data-testid="knowfit-sidebar-dashboard">
      <header className="kf-sidebar-head">
        <div className="kf-sidebar-title">
          <h3>Know-Fit 训练面板</h3>
          <span className="kf-badge">本地数据</span>
        </div>
        <div className="kf-tabs" role="tablist" aria-label="Know-Fit 视图切换">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'overview'}
            className={`kf-tab${activeTab === 'overview' ? ' is-active' : ''}`}
            onClick={() => {
              setActiveTab('overview');
            }}
          >
            概览与热力图
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'calendar'}
            className={`kf-tab${activeTab === 'calendar' ? ' is-active' : ''}`}
            onClick={() => {
              setActiveTab('calendar');
            }}
          >
            日历与训练明细
          </button>
        </div>
      </header>

      {activeTab === 'overview' ? (
        <section className="kf-panel" aria-label="概览与热力图">
          <div className="kf-range-bar">
            <div className="kf-segmented" role="group" aria-label="统计区间">
              {(
                [
                  ['week', '本周'],
                  ['month', '本月'],
                  ['30d', '近30天'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={`kf-seg-btn${rangePreset === key ? ' is-active' : ''}`}
                  aria-pressed={rangePreset === key}
                  onClick={() => {
                    setRangePreset(key);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
            <span className="kf-range-caption">
              {activeRange.from} ~ {activeRange.to}
            </span>
          </div>

          {statsError ? (
            <div className="kf-alert is-error" role="alert">
              {statsError}
            </div>
          ) : null}

          {statsLoading && !stats ? (
            <div className="kf-loading">正在计算统计指标…</div>
          ) : stats ? (
            <>
              <div className="kf-kpi-grid">
                <div className="kf-kpi-card" data-testid="knowfit-kpi-hard-sets">
                  <span className="kf-kpi-label">总有效组</span>
                  <strong className="kf-kpi-value">{stats.hard_sets} 组</strong>
                  <span
                    className={`kf-kpi-delta${
                      stats.previous.delta > 0
                        ? ' is-up'
                        : stats.previous.delta < 0
                          ? ' is-down'
                          : ''
                    }`}
                  >
                    较上周期 {formatDeltaPct(stats.previous.delta, stats.previous.delta_pct)}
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

              <div className="kf-card">
                <div className="kf-card-head">
                  <h4>20 区肌肉热力图</h4>
                  <span className="kf-badge">加权有效组</span>
                </div>
                <BodyHeatMap
                  byMuscleSets={stats.by_muscle_sets}
                  byMuscleVolume={stats.by_muscle}
                />
              </div>

              <div className="kf-card" data-testid="knowfit-muscle-groups">
                <div className="kf-card-head">
                  <h4>9 展示组进度</h4>
                  <span className="kf-badge">周参考区间</span>
                </div>
                <div className="kf-group-list">
                  {stats.muscle_groups.map((group) => {
                    const targetHigh = Math.max(group.prorated_high, 1);
                    const pct = Math.min(100, Math.round((group.hard_sets / targetHigh) * 100));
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
                              / {formatOneDecimal(group.prorated_low)}–{formatOneDecimal(group.prorated_high)} 组
                            </span>
                          </span>
                        </div>
                        <div className="kf-progress-track">
                          <div
                            className={`kf-progress-fill is-${band}`}
                            style={{ width: `${String(pct)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <WeightChart
                points={stats.weight_points}
                latest={stats.weight_latest}
                deltaKg={stats.weight_delta_kg}
              />
            </>
          ) : null}
        </section>
      ) : (
        <section className="kf-panel" aria-label="日历与训练明细">
          <div className="kf-cal-header">
            <button
              type="button"
              className="kf-btn-ghost"
              aria-label="上个月"
              onClick={() => {
                shiftMonth(-1);
              }}
            >
              ‹
            </button>
            <strong>
              {calYear} 年 {calMonth + 1} 月
            </strong>
            <button
              type="button"
              className="kf-btn-ghost"
              aria-label="下个月"
              onClick={() => {
                shiftMonth(1);
              }}
            >
              ›
            </button>
          </div>

          <div className="kf-cal-legend">
            <span>
              <i className="kf-dot is-trained" />
              已训练 ({calendar?.summary.trained_days ?? 0})
            </span>
            <span>
              <i className="kf-dot is-rest" />
              休息 ({calendar?.summary.rest_days ?? 0})
            </span>
            <span>
              <i className="kf-dot is-unlogged" />
              未记录 ({calendar?.summary.unlogged_days ?? 0})
            </span>
          </div>

          {calendarError ? (
            <div className="kf-alert is-error" role="alert">
              {calendarError}
            </div>
          ) : null}

          <div className="kf-cal-grid" data-testid="knowfit-month-calendar">
            {WEEKDAYS.map((w) => (
              <div key={w} className="kf-cal-weekday">
                {w}
              </div>
            ))}
            {Array.from({ length: activeMonth.firstWeekday }).map((_, i) => (
              <div key={`pad-${String(i)}`} className="kf-cal-pad" />
            ))}
            {Array.from({ length: activeMonth.daysInMonth }).map((_, idx) => {
              const dayNum = idx + 1;
              const dateKey = `${String(calYear)}-${String(calMonth + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
              const entry = dayMap.get(dateKey);
              const state = entry?.state ?? 'unknown';
              const isSelected = selectedDate === dateKey;
              return (
                <button
                  key={dateKey}
                  type="button"
                  data-date={dateKey}
                  data-state={state}
                  className={`kf-cal-day is-${state}${isSelected ? ' is-selected' : ''}`}
                  onClick={() => {
                    setSelectedDate(dateKey);
                  }}
                >
                  <span>{dayNum}</span>
                  {state !== 'unknown' ? <i className={`kf-dot is-${state}`} /> : null}
                </button>
              );
            })}
          </div>

          {calendarLoading ? <div className="kf-loading">正在加载日历…</div> : null}

          <div className="kf-card kf-day-detail" data-testid="knowfit-day-detail">
            <div className="kf-card-head">
              <h4>{selectedDate}</h4>
              <span className="kf-badge">
                {selectedDayEntry?.state === 'trained'
                  ? '已训练'
                  : selectedDayEntry?.state === 'rest'
                    ? '休息日'
                    : selectedDayEntry?.state === 'unlogged'
                      ? '未记录'
                      : '无标记'}
              </span>
            </div>

            {statusMessage ? (
              <div className="kf-alert is-info" role="status">
                {statusMessage}
              </div>
            ) : null}

            {selectedDayWorkouts.length > 0 ? (
              <>
                {selectedDayWorkouts.length > 1 ? (
                  <div className="kf-session-tabs">
                    {selectedDayWorkouts.map((w) => (
                      <button
                        key={w.id}
                        type="button"
                        className={`kf-seg-btn${selectedWorkoutId === w.id ? ' is-active' : ''}`}
                        onClick={() => {
                          setSelectedWorkoutId(w.id);
                          setEditing(false);
                        }}
                      >
                        {w.split_label ?? '训练'} ({w.working_sets}组)
                      </button>
                    ))}
                  </div>
                ) : null}

                {detailLoading ? (
                  <div className="kf-loading">正在加载训练明细…</div>
                ) : workoutDetail ? (
                  editing && draft ? (
                    <div className="kf-editor" data-testid="knowfit-workout-editor">
                      <div className="kf-field-row">
                        <label>
                          分化标签
                          <input
                            type="text"
                            aria-label="分化标签"
                            value={draft.split_label}
                            onChange={(e) => {
                              setDraft({ ...draft, split_label: e.target.value });
                            }}
                          />
                        </label>
                        <label>
                          训练备注
                          <input
                            type="text"
                            aria-label="训练备注"
                            value={draft.notes}
                            onChange={(e) => {
                              setDraft({ ...draft, notes: e.target.value });
                            }}
                          />
                        </label>
                      </div>

                      {draft.exercises.map((ex, exIdx) => (
                        <div key={`${ex.raw_name}-${String(exIdx)}`} className="kf-editor-ex">
                          <div className="kf-editor-ex__head">
                            <strong>{ex.raw_name}</strong>
                            <button
                              type="button"
                              className="kf-btn-ghost"
                              onClick={() => {
                                addSetRow(exIdx);
                              }}
                            >
                              + 加一组
                            </button>
                          </div>
                          {ex.sets.map((s, setIdx) => (
                            <div key={setIdx} className="kf-editor-set">
                              <input
                                type="number"
                                step="0.5"
                                aria-label={`${ex.raw_name} 第${String(setIdx + 1)}组重量`}
                                placeholder="kg"
                                value={s.weight_kg}
                                onChange={(e) => {
                                  updateSetField(exIdx, setIdx, 'weight_kg', e.target.value);
                                }}
                              />
                              <input
                                type="number"
                                aria-label={`${ex.raw_name} 第${String(setIdx + 1)}组次数`}
                                placeholder="次"
                                value={s.reps}
                                onChange={(e) => {
                                  updateSetField(exIdx, setIdx, 'reps', e.target.value);
                                }}
                              />
                              <select
                                aria-label={`${ex.raw_name} 第${String(setIdx + 1)}组类型`}
                                value={s.set_type}
                                onChange={(e) => {
                                  updateSetField(
                                    exIdx,
                                    setIdx,
                                    'set_type',
                                    e.target.value as 'warmup' | 'working',
                                  );
                                }}
                              >
                                <option value="working">正式</option>
                                <option value="warmup">热身</option>
                              </select>
                              <input
                                type="number"
                                min="1"
                                max="10"
                                step="0.5"
                                aria-label={`${ex.raw_name} 第${String(setIdx + 1)}组RPE`}
                                placeholder="RPE"
                                value={s.rpe}
                                onChange={(e) => {
                                  updateSetField(exIdx, setIdx, 'rpe', e.target.value);
                                }}
                              />
                              <button
                                type="button"
                                className="kf-btn-ghost"
                                aria-label="删除此组"
                                onClick={() => {
                                  removeSetRow(exIdx, setIdx);
                                }}
                              >
                                ×
                              </button>
                            </div>
                          ))}
                        </div>
                      ))}

                      <div className="kf-actions">
                        <button
                          type="button"
                          className="kf-btn-primary"
                          disabled={saving}
                          onClick={() => {
                            void handleSaveEdit();
                          }}
                        >
                          {saving ? '保存中…' : '保存修改'}
                        </button>
                        <button
                          type="button"
                          className="kf-btn-secondary"
                          disabled={saving}
                          onClick={() => {
                            setEditing(false);
                            setDraft(null);
                          }}
                        >
                          取消
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="kf-workout-view">
                      <div className="kf-workout-summary">
                        <span>{workoutDetail.workout.split_label ?? '未标分化'}</span>
                        <span>
                          {workoutDetail.metrics.volume.working_sets} 正式组 ·{' '}
                          {Math.round(workoutDetail.metrics.volume.total_kg).toLocaleString()} kg
                        </span>
                      </div>

                      {workoutDetail.workout.exercises.map((ex, idx) => (
                        <div key={`${ex.raw_name}-${String(idx)}`} className="kf-ex-block">
                          <div className="kf-ex-block__title">
                            <strong>{ex.name_zh ?? ex.raw_name}</strong>
                            {ex.name_zh && ex.name_zh !== ex.raw_name ? (
                              <span className="kf-muted-inline">{ex.raw_name}</span>
                            ) : null}
                          </div>
                          <table className="kf-set-table">
                            <thead>
                              <tr>
                                <th>#</th>
                                <th>类型</th>
                                <th>重量</th>
                                <th>次数</th>
                                <th>RPE</th>
                              </tr>
                            </thead>
                            <tbody>
                              {ex.sets.map((s, si) => (
                                <tr key={si}>
                                  <td>{si + 1}</td>
                                  <td>{s.set_type === 'warmup' ? '热身' : '正式'}</td>
                                  <td>{s.weight_kg === null ? '-' : `${String(s.weight_kg)} kg`}</td>
                                  <td>{s.reps === null ? '-' : `${String(s.reps)} 次`}</td>
                                  <td>{s.rpe === null ? '-' : String(s.rpe)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ))}

                      {workoutDetail.workout.notes ? (
                        <p className="kf-muted-line">备注：{workoutDetail.workout.notes}</p>
                      ) : null}

                      <div className="kf-actions">
                        <button
                          type="button"
                          className="kf-btn-primary"
                          onClick={handleStartEdit}
                        >
                          快速编辑
                        </button>
                      </div>
                    </div>
                  )
                ) : null}
              </>
            ) : (
              <div className="kf-rest-actions">
                {selectedDayEntry?.reason ? (
                  <p className="kf-muted-line">原因：{selectedDayEntry.reason}</p>
                ) : null}
                <input
                  type="text"
                  aria-label="休息日原因"
                  placeholder="休息原因（可选，如计划休息/出差）"
                  value={restReason}
                  onChange={(e) => {
                    setRestReason(e.target.value);
                  }}
                />
                <div className="kf-actions">
                  <button
                    type="button"
                    className="kf-btn-primary"
                    disabled={saving}
                    onClick={() => {
                      void handleMarkDay('rest');
                    }}
                  >
                    标记为休息日
                  </button>
                  <button
                    type="button"
                    className="kf-btn-secondary"
                    disabled={saving}
                    onClick={() => {
                      void handleMarkDay('unlogged');
                    }}
                  >
                    标记未记录
                  </button>
                  {selectedDayEntry && selectedDayEntry.state !== 'unknown' ? (
                    <button
                      type="button"
                      className="kf-btn-ghost"
                      disabled={saving}
                      onClick={() => {
                        void handleMarkDay('clear');
                      }}
                    >
                      清除标记
                    </button>
                  ) : null}
                </div>
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
