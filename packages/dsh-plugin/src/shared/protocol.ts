export interface ProtocolSetDrop {
  weight_kg: number | null;
  reps: number | null;
}

export type ProtocolSetTag =
  | 'failure'
  | 'drop_set'
  | 'rest_pause'
  | 'bodyweight'
  | 'assisted';

export interface ProtocolStoredSet {
  weight_kg: number | null;
  reps: number | null;
  set_type: 'warmup' | 'working';
  rpe: number | null;
  is_inferred: boolean;
  tags: ProtocolSetTag[];
  drops: ProtocolSetDrop[] | null;
  bodyweight_kg: number | null;
  notes: string | null;
}

export interface ProtocolStoredExercise {
  raw_name: string;
  exercise_id: string | null;
  name_zh: string | null;
  region_fallback: string | null;
  match_level: 1 | 2 | 3;
  sets: ProtocolStoredSet[];
}

export interface ProtocolStoredWorkout {
  id: string;
  date: string;
  split_label: string | null;
  status: 'complete' | 'incomplete';
  missing_fields: ('exercises' | 'reps' | 'weight_kg')[];
  notes: string | null;
  created_at: string;
  updated_at: string;
  exercises: ProtocolStoredExercise[];
}

export interface ProtocolVolumeSummary {
  total_kg: number;
  working_sets: number;
  warmup_sets: number;
  skipped_sets: number;
  inferred_sets: number;
}

export interface ProtocolVolumeHook {
  metric: 'volume';
  scope: { split_label: string | null };
  current: number;
  baseline: number | null;
  delta_pct: number | null;
  baseline_kind: 'prev_same_split';
}

export interface ProtocolWorkoutMetrics {
  volume: ProtocolVolumeSummary;
  hard_sets: {
    total: number;
    by_muscle: Record<string, number>;
    by_group: Record<string, number>;
    inferred_hard_sets: number;
    warmup_sets: number;
  };
  by_muscle: Record<string, number>;
  unrecognized_exercises: number;
  hook: ProtocolVolumeHook;
}

export interface ProtocolWorkoutDetailResponse {
  workout: ProtocolStoredWorkout;
  metrics: ProtocolWorkoutMetrics;
  file?: string;
}

export interface ProtocolWorkoutSummary {
  id: string;
  date: string;
  split_label: string | null;
  status: 'complete' | 'incomplete';
  missing_fields: ('exercises' | 'reps' | 'weight_kg')[];
  exercise_count: number;
  working_sets: number;
  hard_sets: number;
  total_volume_kg: number;
}

export interface ProtocolWeightPoint {
  date: string;
  weight_kg: number;
  body_fat_pct?: number | null;
}

export interface ProtocolExerciseHardSet {
  exercise_id: string | null;
  name: string;
  hard_sets: number;
  weighted_sets: number;
}

export interface ProtocolMuscleHardSet {
  id: string;
  name_zh: string;
  hard_sets: number;
  sources: ProtocolExerciseHardSet[];
}

export interface ProtocolMuscleGroupHardSet {
  id: string;
  name_zh: string;
  weekly_low: number;
  weekly_high: number;
  prorated_low: number;
  prorated_high: number;
  hard_sets: number;
  muscles: ProtocolMuscleHardSet[];
}

export interface ProtocolStatsRange {
  from: string;
  to: string;
  days: {
    date: string;
    total_volume_kg: number;
    working_sets: number;
    hard_sets: number;
  }[];
  total_volume_kg: number;
  working_sets: number;
  hard_sets: number;
  by_muscle_sets: Record<string, number>;
  by_group_sets: Record<string, number>;
  muscle_groups: ProtocolMuscleGroupHardSet[];
  unclassified: {
    hard_sets: number;
    by_region: Record<string, number>;
    region_labels: Record<string, string>;
    unrecognized_hard_sets: number;
    exercises: {
      name: string;
      hard_sets: number;
      region_fallback: string | null;
    }[];
  };
  previous: {
    from: string;
    to: string;
    hard_sets: number;
    delta: number;
    delta_pct: number | null;
  };
  inferred_hard_sets: number;
  warmup_sets: number;
  training_days: number;
  by_muscle: Record<string, number>;
  weight_points: ProtocolWeightPoint[];
  weight_latest: ProtocolWeightPoint | null;
  weight_delta_kg: number | null;
}

export interface ProtocolAssessmentSignal {
  metric:
    | 'hard_sets'
    | 'weekly_sets'
    | 'tonnage'
    | 'e1rm'
    | 'relative_strength'
    | 'bodyweight'
    | 'adherence'
    | 'pr';
  scope: {
    kind: 'session' | 'exercise' | 'muscle' | 'group' | 'week' | 'body';
    id: string | null;
    label: string | null;
    from: string | null;
    to: string | null;
  };
  current: number | null;
  baseline: number | null;
  baseline_kind:
    | 'prev_same_exercise'
    | 'prev_same_split'
    | 'prev_week'
    | 'rolling_4w'
    | 'reference_band'
    | 'none';
  delta: number | null;
  delta_pct: number | null;
  reference: { low: number; high: number } | null;
  status: 'above' | 'within' | 'below' | 'insufficient';
  confidence: 'high' | 'medium' | 'low';
  assumed_rir?: number | null;
}

export interface ProtocolAssessmentVerdict {
  version: 2;
  metric: 'multi';
  headline_signal: number;
  signals: ProtocolAssessmentSignal[];
  coverage: {
    working_sets: number;
    warmup_sets: number;
    inferred_sets: number;
    unclassified_sets: number;
    recognized_ratio: number | null;
    missing: string[];
  };
  scope: { split_label: string | null };
  current: number;
  baseline: number | null;
  delta_pct: number | null;
  baseline_kind: ProtocolAssessmentSignal['baseline_kind'];
}

export interface ProtocolSessionAssessment {
  session_id: string;
  date: string;
  split_label: string | null;
  status: 'complete' | 'incomplete';
  verdict: ProtocolAssessmentVerdict | null;
  volume_hook: ProtocolVolumeHook;
  body_parts: string[];
  recommended_queries: string[];
  summary: {
    total_volume_kg: number;
    working_sets: number;
    hard_sets: number;
    warmup_sets: number;
  };
}

export interface ProtocolDayStateEntry {
  date: string;
  state: 'trained' | 'rest' | 'unlogged' | 'unknown';
  reason: string | null;
  source: 'user' | 'plan' | 'import' | null;
  workout_ids: string[];
}

export interface ProtocolCalendarResponse {
  from: string;
  to: string;
  days: ProtocolDayStateEntry[];
  summary: {
    total_days: number;
    trained_days: number;
    rest_days: number;
    unlogged_days: number;
    unknown_days: number;
  };
  workouts: ProtocolWorkoutSummary[];
}

export interface ProtocolProfile {
  height_cm: number | null;
  goal: string | null;
  training_frequency: number | null;
  default_rpe: number | null;
  training_started_on: string | null;
  unit_pref: 'kg' | 'lb';
  updated_at: string;
}

export interface ProtocolSettingsSnapshot {
  data_dir: string;
  mcp_url: string;
  has_mcp_token: boolean;
  mcp_token_masked: string | null;
  profile: ProtocolProfile;
  latest_weight: ProtocolWeightPoint | null;
}

export interface ProtocolSettingsUpdateRequest {
  data_dir?: string;
  mcp_url?: string;
  mcp_token?: string | null;
  clear_mcp_token?: boolean;
  profile?: {
    height_cm?: number | null;
    goal?: string | null;
    training_frequency?: number | null;
    default_rpe?: number | null;
    training_started_on?: string | null;
    unit_pref?: 'kg' | 'lb';
  };
}

export interface ProtocolMcpTestResponse {
  ok: boolean;
  url: string;
  status: number | null;
  latency_ms: number;
  server_name: string | null;
  protocol_version: string | null;
  message: string;
}

export interface ProtocolWorkoutEditPayload {
  date?: string | null;
  split_label?: string | null;
  notes?: string | null;
  exercises?: {
    raw_name: string;
    sets: {
      weight_kg?: number | null;
      reps?: number | null;
      set_type?: 'warmup' | 'working';
      rpe?: number | null;
      notes?: string | null;
    }[];
  }[];
}

export interface ProtocolDayStateMutation {
  date: string;
  status: 'rest' | 'unlogged' | 'clear';
  reason?: string | null;
}

export const KNOWFIT_API_PREFIX = '/api/knowfit';
export const KNOWFIT_PLUGIN_ID = '@know-fit/dsh-plugin';
export const KNOWFIT_SIDEBAR_KIND = 'knowfit';
