import type {
  ProtocolCalendarResponse,
  ProtocolDayStateMutation,
  ProtocolMcpTestResponse,
  ProtocolSettingsSnapshot,
  ProtocolSettingsUpdateRequest,
  ProtocolStatsRange,
  ProtocolWorkoutDetailResponse,
  ProtocolWorkoutEditPayload,
} from '../shared/protocol.js';

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface KnowfitClientApi {
  getSettings(): Promise<ProtocolSettingsSnapshot>;
  updateSettings(patch: ProtocolSettingsUpdateRequest): Promise<ProtocolSettingsSnapshot>;
  testMcp(payload: { mcp_url?: string; mcp_token?: string }): Promise<ProtocolMcpTestResponse>;
  getStats(from: string, to: string): Promise<ProtocolStatsRange>;
  getCalendar(from: string, to: string): Promise<ProtocolCalendarResponse>;
  setDayState(payload: ProtocolDayStateMutation): Promise<{ date: string; status: string }>;
  getWorkout(id: string): Promise<ProtocolWorkoutDetailResponse>;
  updateWorkout(id: string, payload: ProtocolWorkoutEditPayload): Promise<ProtocolWorkoutDetailResponse>;
}

async function requestJson<T>(
  fetcher: FetchLike,
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const response = await fetcher(path, {
    credentials: 'same-origin',
    ...init,
    headers: {
      accept: 'application/json',
      ...(init.body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...(init.headers ?? {}),
    },
  });
  const text = await response.text();
  let parsed: unknown = null;
  if (text.trim()) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
  }
  if (!response.ok) {
    const errMsg =
      parsed && typeof parsed === 'object' && 'error' in parsed && typeof (parsed as { error?: unknown }).error === 'string'
        ? (parsed as { error: string }).error
        : `请求失败 (HTTP ${String(response.status)})`;
    throw new Error(errMsg);
  }
  return parsed as T;
}

export function createKnowfitClientApi(
  fetcher: FetchLike = (input, init) => fetch(input, init),
  basePath = './api/knowfit',
): KnowfitClientApi {
  const base = basePath.replace(/\/+$/, '');
  return {
    getSettings: () => requestJson<ProtocolSettingsSnapshot>(fetcher, `${base}/settings`),
    updateSettings: (patch) =>
      requestJson<ProtocolSettingsSnapshot>(fetcher, `${base}/settings`, {
        method: 'PUT',
        body: JSON.stringify(patch),
      }),
    testMcp: (payload) =>
      requestJson<ProtocolMcpTestResponse>(fetcher, `${base}/settings/test-mcp`, {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    getStats: (from, to) =>
      requestJson<ProtocolStatsRange>(
        fetcher,
        `${base}/stats?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
      ),
    getCalendar: (from, to) =>
      requestJson<ProtocolCalendarResponse>(
        fetcher,
        `${base}/calendar?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
      ),
    setDayState: (payload) =>
      requestJson<{ date: string; status: string }>(fetcher, `${base}/day-state`, {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    getWorkout: (id) =>
      requestJson<ProtocolWorkoutDetailResponse>(
        fetcher,
        `${base}/workouts/${encodeURIComponent(id)}`,
      ),
    updateWorkout: (id, payload) =>
      requestJson<ProtocolWorkoutDetailResponse>(
        fetcher,
        `${base}/workouts/${encodeURIComponent(id)}`,
        {
          method: 'PUT',
          body: JSON.stringify(payload),
        },
      ),
  };
}
