import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Context } from '@deepseek-ai/cordis';
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  ProtocolCalendarResponse,
  ProtocolSessionAssessment,
  ProtocolSettingsSnapshot,
  ProtocolStatsRange,
  ProtocolWorkoutDetailResponse,
} from '../shared/protocol.js';
import type { KnowfitClientApi } from './api.js';
import { BundleSettingsCard } from './BundleSettingsCard.js';
import { apply as applyClient } from './index.js';
import { SidebarDashboard } from './SidebarDashboard.js';
import {
  KnowfitAssessSessionCard,
  KnowfitGetStatsCard,
  KnowfitLogWorkoutCard,
} from './ToolCards.js';

const PKG_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

afterEach(() => {
  cleanup();
});

const sampleStats: ProtocolStatsRange = {
  from: '2026-12-07',
  to: '2026-12-11',
  days: [{ date: '2026-12-10', total_volume_kg: 1920, working_sets: 4, hard_sets: 4 }],
  total_volume_kg: 1920,
  working_sets: 4,
  hard_sets: 4,
  by_muscle_sets: { chest: 4, delt_ant: 2, triceps: 2 },
  by_group_sets: {
    chest: 4,
    back: 0,
    shoulders: 2,
    biceps: 0,
    triceps: 2,
    quads: 0,
    glutes_hams: 0,
    calves: 0,
    core: 0,
  },
  muscle_groups: [
    {
      id: 'chest',
      name_zh: '胸',
      weekly_low: 10,
      weekly_high: 20,
      prorated_low: 7.1,
      prorated_high: 14.3,
      hard_sets: 4,
      muscles: [{ id: 'chest', name_zh: '胸大肌', hard_sets: 4, sources: [] }],
    },
    {
      id: 'shoulders',
      name_zh: '肩',
      weekly_low: 8,
      weekly_high: 16,
      prorated_low: 5.7,
      prorated_high: 11.4,
      hard_sets: 2,
      muscles: [{ id: 'delt_ant', name_zh: '三角肌前束', hard_sets: 2, sources: [] }],
    },
  ],
  unclassified: {
    hard_sets: 0,
    by_region: {},
    region_labels: {},
    unrecognized_hard_sets: 0,
    exercises: [],
  },
  previous: {
    from: '2026-12-02',
    to: '2026-12-06',
    hard_sets: 2,
    delta: 2,
    delta_pct: 100,
  },
  inferred_hard_sets: 0,
  warmup_sets: 1,
  training_days: 1,
  by_muscle: { chest: 1400, delt_ant: 260, triceps: 260 },
  weight_points: [
    { date: '2026-12-07', weight_kg: 76.4, body_fat_pct: null },
    { date: '2026-12-11', weight_kg: 76.0, body_fat_pct: null },
  ],
  weight_latest: { date: '2026-12-11', weight_kg: 76.0, body_fat_pct: null },
  weight_delta_kg: -0.4,
};

const sampleCalendar: ProtocolCalendarResponse = {
  from: '2026-12-01',
  to: '2026-12-31',
  days: [
    { date: '2026-12-10', state: 'trained', reason: null, source: null, workout_ids: ['w_20261210_aaaa'] },
    { date: '2026-12-11', state: 'rest', reason: '计划休息', source: 'user', workout_ids: [] },
    { date: '2026-12-12', state: 'unlogged', reason: null, source: 'user', workout_ids: [] },
  ],
  summary: {
    total_days: 31,
    trained_days: 1,
    rest_days: 1,
    unlogged_days: 1,
    unknown_days: 28,
  },
  workouts: [
    {
      id: 'w_20261210_aaaa',
      date: '2026-12-10',
      split_label: '推日',
      status: 'complete',
      missing_fields: [],
      exercise_count: 1,
      working_sets: 2,
      hard_sets: 2,
      total_volume_kg: 1280,
    },
  ],
};

const sampleWorkoutDetail: ProtocolWorkoutDetailResponse = {
  workout: {
    id: 'w_20261210_aaaa',
    date: '2026-12-10',
    split_label: '推日',
    status: 'complete',
    missing_fields: [],
    notes: '状态好',
    created_at: '2026-12-10T10:00:00.000Z',
    updated_at: '2026-12-10T10:00:00.000Z',
    exercises: [
      {
        raw_name: '平板卧推',
        exercise_id: 'barbell_bench_press',
        name_zh: '杠铃平板卧推',
        region_fallback: null,
        match_level: 1,
        sets: [
          {
            weight_kg: 80,
            reps: 8,
            set_type: 'working',
            rpe: 8,
            is_inferred: false,
            tags: [],
            drops: null,
            bodyweight_kg: null,
            notes: null,
          },
        ],
      },
    ],
  },
  metrics: {
    volume: { total_kg: 640, working_sets: 1, warmup_sets: 0, skipped_sets: 0, inferred_sets: 0 },
    hard_sets: {
      total: 1,
      by_muscle: { chest: 1 },
      by_group: { chest: 1 },
      inferred_hard_sets: 0,
      warmup_sets: 0,
    },
    by_muscle: { chest: 640 },
    unrecognized_exercises: 0,
    hook: {
      metric: 'volume',
      scope: { split_label: '推日' },
      current: 640,
      baseline: 600,
      delta_pct: 6.7,
      baseline_kind: 'prev_same_split',
    },
  },
};

const sampleSettings: ProtocolSettingsSnapshot = {
  data_dir: 'D:/know-fit-data',
  mcp_url: 'https://kb.knowfit.example/mcp',
  has_mcp_token: true,
  mcp_token_masked: 'sk-••••7890',
  profile: {
    height_cm: 175,
    goal: '增肌',
    training_frequency: 4,
    default_rpe: 8,
    training_started_on: '2026-01-01',
    unit_pref: 'kg',
    updated_at: '2026-12-11T00:00:00.000Z',
  },
  latest_weight: { date: '2026-12-11', weight_kg: 76.0, body_fat_pct: null },
};

function createMockApi(): KnowfitClientApi {
  return {
    getSettings: vi.fn(async () => sampleSettings),
    updateSettings: vi.fn(async (patch) => ({
      ...sampleSettings,
      data_dir: patch.data_dir ?? sampleSettings.data_dir,
      mcp_url: patch.mcp_url ?? sampleSettings.mcp_url,
      profile: {
        ...sampleSettings.profile,
        default_rpe: patch.profile?.default_rpe ?? sampleSettings.profile.default_rpe,
        height_cm: patch.profile?.height_cm ?? sampleSettings.profile.height_cm,
        goal: patch.profile?.goal ?? sampleSettings.profile.goal,
      },
    })),
    testMcp: vi.fn(async () => ({
      ok: true,
      url: 'https://kb.knowfit.example/mcp',
      status: 200,
      latency_ms: 42,
      server_name: 'knowfit-kb',
      protocol_version: '2025-03-26',
      message: '已连通 knowfit-kb',
    })),
    getStats: vi.fn(async () => sampleStats),
    getCalendar: vi.fn(async () => sampleCalendar),
    setDayState: vi.fn(async (p) => ({ date: p.date, status: p.status })),
    getWorkout: vi.fn(async () => sampleWorkoutDetail),
    updateWorkout: vi.fn(async (_id, payload) => ({
      ...sampleWorkoutDetail,
      workout: {
        ...sampleWorkoutDetail.workout,
        split_label: payload.split_label ?? sampleWorkoutDetail.workout.split_label,
      },
    })),
  };
}

describe('@know-fit/dsh-plugin 3-piece React UI components', () => {
  it('renders SidebarDashboard overview (range switch, 20-region heatmap, 9 groups, weight chart) and calendar editor', async () => {
    const api = createMockApi();
    const fixedNow = new Date(2026, 11, 11);
    render(<SidebarDashboard api={api} now={fixedNow} />);

    await waitFor(() => {
      expect(screen.getByTestId('knowfit-kpi-hard-sets')).toHaveTextContent('4 组');
    });
    expect(screen.getByTestId('knowfit-body-heatmap')).toBeInTheDocument();
    expect(screen.getByTestId('knowfit-region-focus')).toHaveTextContent('胸大肌');
    expect(screen.getByTestId('knowfit-weight-chart')).toHaveTextContent('76.0 kg');

    fireEvent.click(screen.getByRole('button', { name: '近30天' }));
    await waitFor(() => {
      expect(api.getStats).toHaveBeenCalledWith('2026-11-12', '2026-12-11');
    });

    fireEvent.click(screen.getByRole('tab', { name: '日历与训练明细' }));
    await waitFor(() => {
      expect(screen.getByTestId('knowfit-month-calendar')).toBeInTheDocument();
    });

    const trainedBtn = screen.getByTestId('knowfit-month-calendar').querySelector('[data-date="2026-12-10"]')!;
    fireEvent.click(trainedBtn);

    await waitFor(() => {
      expect(screen.getByText('杠铃平板卧推')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: '快速编辑' }));
    const splitInput = screen.getByLabelText('分化标签');
    fireEvent.change(splitInput, { target: { value: '推日强化' } });
    fireEvent.click(screen.getByRole('button', { name: '保存修改' }));

    await waitFor(() => {
      expect(api.updateWorkout).toHaveBeenCalledWith(
        'w_20261210_aaaa',
        expect.objectContaining({ split_label: '推日强化' }),
      );
    });

    const unloggedBtn = screen.getByTestId('knowfit-month-calendar').querySelector('[data-date="2026-12-12"]')!;
    fireEvent.click(unloggedBtn);
    fireEvent.change(screen.getByLabelText('休息日原因'), { target: { value: '旅途劳累' } });
    fireEvent.click(screen.getByRole('button', { name: '标记为休息日' }));

    await waitFor(() => {
      expect(api.setDayState).toHaveBeenCalledWith({
        date: '2026-12-12',
        status: 'rest',
        reason: '旅途劳累',
      });
    });
  });

  it('renders all 3 conversation rich tool cards across preparing, result, and error phases', () => {
    const { rerender } = render(
      <KnowfitLogWorkoutCard phase="preparing" block={{ callId: 'c1' }} />,
    );
    expect(screen.getByText('准备中…')).toBeInTheDocument();

    rerender(
      <KnowfitLogWorkoutCard
        phase="result"
        block={{
          callId: 'c1',
          presentationMeta: {
            mode: 'log',
            workout: {
              ...sampleWorkoutDetail.workout,
              status: 'incomplete',
              missing_fields: ['reps'],
            },
            metrics: {
              ...sampleWorkoutDetail.metrics,
              volume: { ...sampleWorkoutDetail.metrics.volume, inferred_sets: 1 },
            },
          },
        }}
      />,
    );
    expect(screen.getByTestId('knowfit-card-log-workout')).toHaveTextContent('待补全');
    expect(screen.getByTestId('knowfit-card-log-workout')).toHaveTextContent('杠铃平板卧推');
    expect(screen.getByTestId('knowfit-card-log-workout')).toHaveTextContent('缺少：次数');
    expect(screen.getByTestId('knowfit-card-log-workout')).toHaveTextContent('1 组系统推测重量');

    rerender(
      <KnowfitGetStatsCard
        phase="result"
        block={{
          callId: 'c2',
          content: [{ type: 'text', text: JSON.stringify(sampleStats) }],
        }}
      />,
    );
    expect(screen.getByTestId('knowfit-card-get-stats')).toHaveTextContent('周 10–20 组');
    expect(screen.getByTestId('knowfit-card-get-stats')).toHaveTextContent('环比 +2 组 (+100.0%)');

    const assessmentPayload: ProtocolSessionAssessment = {
      session_id: 'w_20261210_aaaa',
      date: '2026-12-10',
      split_label: '推日',
      status: 'complete',
      verdict: {
        version: 2,
        metric: 'multi',
        headline_signal: 0,
        signals: [
          {
            metric: 'e1rm',
            scope: { kind: 'exercise', id: 'barbell_bench_press', label: '杠铃平板卧推', from: null, to: null },
            current: 101.3,
            baseline: 98.0,
            baseline_kind: 'prev_same_exercise',
            delta: 3.3,
            delta_pct: 3.4,
            reference: null,
            status: 'above',
            confidence: 'high',
          },
        ],
        coverage: {
          working_sets: 4,
          warmup_sets: 1,
          inferred_sets: 0,
          unclassified_sets: 0,
          recognized_ratio: 1,
          missing: [],
        },
        scope: { split_label: '推日' },
        current: 101.3,
        baseline: 98.0,
        delta_pct: 3.4,
        baseline_kind: 'prev_same_exercise',
      },
      volume_hook: sampleWorkoutDetail.metrics.hook,
      body_parts: ['chest'],
      recommended_queries: ['卧推 渐进超负荷 平台期'],
      summary: { total_volume_kg: 1920, working_sets: 4, hard_sets: 4, warmup_sets: 1 },
    };

    rerender(
      <KnowfitAssessSessionCard
        phase="result"
        block={{ callId: 'c3', presentationMeta: assessmentPayload }}
      />,
    );
    expect(screen.getByTestId('knowfit-card-assess-session')).toHaveTextContent('进步');
    expect(screen.getByTestId('knowfit-card-assess-session')).toHaveTextContent('101.3 kg');
    expect(screen.getByTestId('knowfit-card-assess-session')).toHaveTextContent('卧推 渐进超负荷 平台期');

    rerender(
      <KnowfitAssessSessionCard
        phase="result"
        block={{ callId: 'c4', isError: true, content: [{ type: 'text', text: 'session not found' }] }}
      />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('session not found');
  });

  it('renders BundleSettingsCard with masked secret, saves settings, and tests MCP connectivity', async () => {
    const api = createMockApi();
    render(<BundleSettingsCard api={api} view="page" />);

    await waitFor(() => {
      expect(screen.getByTestId('knowfit-token-mask')).toHaveTextContent('sk-••••7890');
    });

    fireEvent.change(screen.getByLabelText('默认 RPE'), { target: { value: '9' } });
    fireEvent.change(screen.getByLabelText('训练目标'), { target: { value: '力量提升' } });
    fireEvent.click(screen.getByRole('button', { name: '保存设置' }));

    await waitFor(() => {
      expect(api.updateSettings).toHaveBeenCalledWith(
        expect.objectContaining({
          profile: expect.objectContaining({ default_rpe: 9, goal: '力量提升' }),
        }),
      );
    });

    fireEvent.click(screen.getByRole('button', { name: '测试连通性' }));
    await waitFor(() => {
      expect(screen.getByTestId('knowfit-mcp-test-result')).toHaveTextContent('已连通 knowfit-kb (42 ms)');
    });
  });

  it('registers all 3 UI slot surfaces via client apply() and emits loadable __ModuleLoader__ client bundle', () => {
    const registeredSlots: { name: string; key?: string }[] = [];
    const registeredTabs: { id: string; kind: string }[] = [];

    const mockClientCtx = {
      slots: {
        inject: (_name: string, cb: () => (() => void) | Generator<() => void, void, void>) => {
          const out = cb();
          if (out && typeof out === 'object' && Symbol.iterator in out) {
            for (const dispose of out) {
              expect(typeof dispose).toBe('function');
            }
          }
          return () => undefined;
        },
        register: (opts: { name: string; key?: string }) => {
          registeredSlots.push(opts);
          return () => undefined;
        },
      },
      sidebarRightTabs: {
        register: (def: { id: string; kind: string }) => {
          registeredTabs.push(def);
          return () => undefined;
        },
      },
      effect: (cb: () => () => void) => {
        cb();
      },
      inject: (_deps: string[], cb: (scoped: unknown) => void) => {
        cb(mockClientCtx);
      },
    };

    applyClient(mockClientCtx as unknown as Context);

    expect(registeredTabs).toEqual([
      expect.objectContaining({ id: '@know-fit/dsh-plugin', kind: 'knowfit', priority: 'extension' }),
    ]);
    expect(registeredSlots).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'sidebar.right.pane.tab', key: '@know-fit/dsh-plugin' }),
        expect.objectContaining({ name: 'sidebar.right.pane.tab.title', key: '@know-fit/dsh-plugin' }),
        expect.objectContaining({ name: 'tool.call.toolview', key: 'knowfit_log_workout' }),
        expect.objectContaining({ name: 'tool.call.toolview', key: 'knowfit_get_stats' }),
        expect.objectContaining({ name: 'tool.call.toolview', key: 'knowfit_assess_session' }),
        expect.objectContaining({ name: 'plugins.bundle.config', key: '@know-fit/dsh-plugin' }),
      ]),
    );

    const bundleSource = readFileSync(join(PKG_ROOT, 'dist', 'client.js'), 'utf8');
    let loadedEntry: { id: string; factory: (req: (id: string) => unknown) => Record<string, unknown>; meta?: () => { stylesheets?: Record<string, { text: () => string }> } } | null = null;
    const fakeWindow = {
      __ModuleLoader__: {
        load: (entry: typeof loadedEntry) => {
          loadedEntry = entry;
        },
      },
    };
    const runner = new Function('window', bundleSource) as (win: typeof fakeWindow) => void;
    runner(fakeWindow);

    expect(loadedEntry).not.toBeNull();
    expect(loadedEntry!.id).toBe('@know-fit/dsh-plugin');
    const cssText = loadedEntry!.meta?.().stylesheets?.['client/styles.css']?.text();
    expect(cssText).toContain('.kf-root');
  });
});
