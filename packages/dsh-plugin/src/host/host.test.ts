import { createServer, type Server } from 'node:http';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Context } from '@deepseek-ai/cordis';
import { parseMarketIndex } from '@deepseek-ai/dsh-plugin-market-index';
import type { ToolRunContext } from '@deepseek-ai/dsh-tools';
import { findWorkoutById } from '@know-fit/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  KNOWFIT_PROMPT_SECTION_NAME,
  KNOWFIT_SYSTEM_PROMPT_TEXT,
  apply,
  createKnowfitHttpHandler,
  createKnowfitTools,
  getSettingsSnapshot,
  maskSecretToken,
  registerKnowfitHttpRoutes,
  resolveEffectiveMcpConfig,
  testMcpConnectivity,
  updateSettings,
} from './index.js';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const tempDirs: string[] = [];
const activeServers: Server[] = [];

function createTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

const dummyExec = {
  callId: 'call_test_1',
  signal: new AbortController().signal,
  deferContext: () => undefined,
} as unknown as ToolRunContext;

afterEach(async () => {
  while (activeServers.length > 0) {
    const server = activeServers.pop();
    if (server) {
      await new Promise<void>((resolveClose) => {
        server.close(() => {
          resolveClose();
        });
      });
    }
  }
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe('@know-fit/dsh-plugin Host tools, prompt, settings, and HTTP routes', () => {
  it('executes all 4 native DSH tools with normalization, bodyweight backfill, and error handling', async () => {
    const root = createTempDir('knowfit-dsh-tools-');
    const dataDir = join(root, 'data');
    const settingsFile = join(root, 'settings.json');
    const fixedNow = new Date('2026-12-11T10:00:00.000Z');
    const tools = createKnowfitTools({
      env: { KNOWFIT_DATA_DIR: dataDir },
      settingsFile,
      now: () => fixedNow,
    });

    const byName = new Map(tools.map((t) => [t.name, t]));
    expect([...byName.keys()].sort()).toEqual([
      'knowfit_assess_session',
      'knowfit_get_stats',
      'knowfit_log_workout',
      'knowfit_manage_profile',
    ]);

    const logTool = byName.get('knowfit_log_workout')!;
    const statsTool = byName.get('knowfit_get_stats')!;
    const assessTool = byName.get('knowfit_assess_session')!;
    const profileTool = byName.get('knowfit_manage_profile')!;

    expect(logTool.isConcurrencySafe?.({})).toBe(false);
    expect(statsTool.isConcurrencySafe?.({})).toBe(true);
    expect(assessTool.isConcurrencySafe?.({})).toBe(true);
    expect(profileTool.isConcurrencySafe?.({ action: 'get' })).toBe(true);
    expect(profileTool.isConcurrencySafe?.({ action: 'update_profile' })).toBe(false);

    const updatedProfile = (await profileTool.execute(
      {
        action: 'update_profile',
        height_cm: 178,
        goal: '增肌',
        training_frequency: 4,
        default_rpe: 8,
      },
      dummyExec,
    )) as { profile: { height_cm: number; goal: string; default_rpe: number } };
    expect(updatedProfile.profile.height_cm).toBe(178);
    expect(updatedProfile.profile.goal).toBe('增肌');
    expect(updatedProfile.profile.default_rpe).toBe(8);

    await profileTool.execute(
      { action: 'log_weight', weight: 76.5, date: '2026-12-09' },
      dummyExec,
    );
    await profileTool.execute(
      { action: 'log_weight', weight: 76.1, date: '2026-12-11' },
      dummyExec,
    );

    const logged = (await logTool.execute(
      {
        mode: 'log',
        date: '2026-12-10',
        split_label: '推拉混合',
        exercises: [
          {
            raw_name: '平板卧推',
            sets: [
              { weight_kg: 80, reps: 8, set_type: 'working', rpe: 8 },
              { weight_kg: 80, reps: 8, set_type: 'working', rpe: 8.5 },
            ],
          },
          {
            raw_name: '引体向上',
            sets: [{ weight_kg: 0, reps: 10, set_type: 'working' }],
          },
        ],
      },
      dummyExec,
    )) as {
      workout: {
        id: string;
        status: string;
        exercises: { exercise_id: string | null; sets: { bodyweight_kg: number | null }[] }[];
      };
      metrics: { hard_sets: { total: number }; volume: { total_kg: number } };
    };

    expect(logged.workout.status).toBe('complete');
    expect(logged.workout.exercises[0]?.exercise_id).toBe('bench_press');
    expect(logged.workout.exercises[1]?.exercise_id).toBe('pull_up');
    expect(logged.workout.exercises[1]?.sets[0]?.bodyweight_kg).toBe(76.5);
    expect(logged.metrics.hard_sets.total).toBe(3);

    const rendered = logTool.output.render({}, logged as never);
    expect(rendered[0]?.type).toBe('text');
    expect(logTool.output.presentationMeta?.({}, logged as never)).toEqual(logged);

    const appended = (await logTool.execute(
      {
        mode: 'append',
        session_id: logged.workout.id,
        exercises: [
          {
            raw_name: '哑铃侧平举',
            sets: [{ weight_kg: 10, reps: 15, set_type: 'working' }],
          },
        ],
      },
      dummyExec,
    )) as { workout: { exercises: unknown[] }; metrics: { hard_sets: { total: number } } };
    expect(appended.workout.exercises).toHaveLength(3);
    expect(appended.metrics.hard_sets.total).toBe(4);

    const edited = (await logTool.execute(
      {
        mode: 'edit',
        session_id: logged.workout.id,
        notes: '状态不错',
      },
      dummyExec,
    )) as { workout: { notes: string | null } };
    expect(edited.workout.notes).toBe('状态不错');

    const stats = (await statsTool.execute(
      { from: '2026-12-05', to: '2026-12-11' },
      dummyExec,
    )) as {
      hard_sets: number;
      muscle_groups: unknown[];
      weight_points: unknown[];
      weight_delta_kg: number | null;
    };
    expect(stats.hard_sets).toBe(4);
    expect(stats.muscle_groups).toHaveLength(9);
    expect(stats.weight_points).toHaveLength(2);
    expect(stats.weight_delta_kg).toBe(-0.4);

    const assessment = (await assessTool.execute({}, dummyExec)) as {
      session_id: string;
      verdict: { version: number; signals: unknown[] } | null;
      recommended_queries: string[];
    };
    expect(assessment.session_id).toBe(logged.workout.id);
    expect(assessment.verdict?.version).toBe(2);
    expect(assessment.verdict?.signals.length).toBeGreaterThan(0);
    expect(assessment.recommended_queries.length).toBeGreaterThan(0);

    const restRes = (await profileTool.execute(
      { action: 'mark_rest', date: '2026-12-11', reason: '主动恢复' },
      dummyExec,
    )) as { written: boolean; status: string };
    expect(restRes.written).toBe(true);
    expect(restRes.status).toBe('rest');

    const dayStates = (await profileTool.execute(
      { action: 'day_states', from: '2026-12-10', to: '2026-12-11' },
      dummyExec,
    )) as { summary: { trained_days: number; rest_days: number } };
    expect(dayStates.summary.trained_days).toBe(1);
    expect(dayStates.summary.rest_days).toBe(1);

    await expect(
      logTool.execute({ mode: 'append', exercises: [] }, dummyExec),
    ).rejects.toThrow(/session_id is required/);

    await expect(
      profileTool.execute({ action: 'log_weight', weight: -5 }, dummyExec),
    ).rejects.toThrow(/positive number/);
  });

  it('persists settings, masks secret tokens, and tests remote MCP connectivity', async () => {
    const root = createTempDir('knowfit-dsh-settings-');
    const settingsFile = join(root, 'settings.json');
    const dataDir = join(root, 'data');

    expect(maskSecretToken('')).toBeNull();
    expect(maskSecretToken('abc')).toBe('****');
    expect(maskSecretToken('sk-live-secret-1234')).toBe('sk-••••1234');

    const saved = updateSettings(
      {
        data_dir: dataDir,
        mcp_url: 'https://kb.knowfit.example/mcp',
        mcp_token: 'sk-secret-token-9876',
        profile: { default_rpe: 8.5, height_cm: 175, goal: '增肌', training_frequency: 4 },
      },
      { env: {}, settingsFile },
    );

    expect(saved.data_dir).toBe(dataDir);
    expect(saved.mcp_url).toBe('https://kb.knowfit.example/mcp');
    expect(saved.has_mcp_token).toBe(true);
    expect(saved.mcp_token_masked).toBe('sk-••••9876');
    expect(saved.profile.default_rpe).toBe(8.5);

    const reread = getSettingsSnapshot({ env: {}, settingsFile });
    expect(reread.mcp_token_masked).toBe('sk-••••9876');

    const mockFetch = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const headers = init?.headers as Record<string, string>;
      expect(headers.authorization).toBe('Bearer sk-secret-token-9876');
      return new Response(
        JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          result: {
            protocolVersion: '2025-03-26',
            serverInfo: { name: 'know-fit-kb-mcp', version: '1.0.0' },
          },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    });

    const okRes = await testMcpConnectivity(
      {},
      { env: {}, settingsFile, fetchImpl: mockFetch as typeof fetch },
    );
    expect(okRes.ok).toBe(true);
    expect(okRes.server_name).toBe('know-fit-kb-mcp');
    expect(okRes.protocol_version).toBe('2025-03-26');

    const sseFetch = vi.fn(async () => {
      return new Response(
        'event: message\ndata: {"jsonrpc":"2.0","id":1,"result":{"protocolVersion":"2025-03-26","serverInfo":{"name":"sse-mcp"}}}\n\n',
        { status: 200, headers: { 'content-type': 'text/event-stream' } },
      );
    });
    const sseRes = await testMcpConnectivity(
      { mcp_url: 'https://kb.knowfit.example/mcp' },
      { env: {}, settingsFile, fetchImpl: sseFetch as typeof fetch },
    );
    expect(sseRes.ok).toBe(true);
    expect(sseRes.server_name).toBe('sse-mcp');

    const badUrl = await testMcpConnectivity({ mcp_url: 'not-a-url' }, { env: {}, settingsFile });
    expect(badUrl.ok).toBe(false);

    const errFetch = vi.fn(async () => new Response('unauthorized', { status: 401 }));
    const errRes = await testMcpConnectivity(
      { mcp_url: 'https://kb.knowfit.example/mcp' },
      { env: {}, settingsFile, fetchImpl: errFetch as typeof fetch },
    );
    expect(errRes.ok).toBe(false);
    expect(errRes.status).toBe(401);
  });

  it('persists explicit clear_mcp_token=true so cleared token overrides process.env fallback', () => {
    const root = createTempDir('knowfit-dsh-clear-token-');
    const settingsFile = join(root, 'settings.json');
    const dataDir = join(root, 'data');
    const env = {
      KNOWFIT_DATA_DIR: dataDir,
      KNOWFIT_MCP_URL: 'https://env.knowfit.example/mcp',
      KNOWFIT_MCP_TOKEN: 'env-secret-token-9999',
    };

    const initial = getSettingsSnapshot({ env, settingsFile });
    expect(initial.has_mcp_token).toBe(true);
    expect(initial.mcp_token_masked).toBe('env••••9999');

    const cleared = updateSettings({ clear_mcp_token: true }, { env, settingsFile });
    expect(cleared.has_mcp_token).toBe(false);
    expect(cleared.mcp_token_masked).toBeNull();

    const reread = getSettingsSnapshot({ env, settingsFile });
    expect(reread.has_mcp_token).toBe(false);
    expect(reread.mcp_token_masked).toBeNull();
    expect(resolveEffectiveMcpConfig({ env, settingsFile }).mcpToken).toBe('');
  });

  it('serves all /api/knowfit/* HTTP endpoints end-to-end and edits workouts back to markdown', async () => {
    const root = createTempDir('knowfit-dsh-http-');
    const dataDir = join(root, 'data');
    const settingsFile = join(root, 'settings.json');
    const fixedNow = new Date('2026-12-11T10:00:00.000Z');
    const opts = { env: { KNOWFIT_DATA_DIR: dataDir }, settingsFile, now: () => fixedNow };

    const tools = createKnowfitTools(opts);
    const logTool = tools.find((t) => t.name === 'knowfit_log_workout')!;
    const created = (await logTool.execute(
      {
        date: '2026-12-10',
        split_label: '推日',
        exercises: [
          { raw_name: '平板卧推', sets: [{ weight_kg: 80, reps: 8, set_type: 'working' }] },
        ],
      },
      dummyExec,
    )) as { workout: { id: string } };

    const handler = createKnowfitHttpHandler(opts);
    const server = createServer((req, res) => {
      void handler(req, res);
    });
    activeServers.push(server);
    await new Promise<void>((resolveListen) => {
      server.listen(0, '127.0.0.1', () => {
        resolveListen();
      });
    });
    const addr = server.address() as { port: number };
    const base = `http://127.0.0.1:${String(addr.port)}/api/knowfit`;

    const settingsGet = await fetch(`${base}/settings`);
    expect(settingsGet.status).toBe(200);
    const settingsJson = (await settingsGet.json()) as { data_dir: string };
    expect(settingsJson.data_dir).toBe(dataDir);

    const settingsPut = await fetch(`${base}/settings`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        mcp_url: 'https://mcp.example/v1',
        mcp_token: 'secret-token-4321',
        profile: { default_rpe: 9, goal: '力量' },
      }),
    });
    expect(settingsPut.status).toBe(200);
    const updatedSettings = (await settingsPut.json()) as {
      mcp_token_masked: string;
      profile: { default_rpe: number; goal: string };
    };
    expect(updatedSettings.mcp_token_masked).toBe('sec••••4321');
    expect(updatedSettings.profile.default_rpe).toBe(9);

    const statsRes = await fetch(`${base}/stats?from=2026-12-05&to=2026-12-11`);
    expect(statsRes.status).toBe(200);
    const statsJson = (await statsRes.json()) as { hard_sets: number; total_volume_kg: number };
    expect(statsJson.hard_sets).toBe(1);
    expect(statsJson.total_volume_kg).toBe(640);

    const dayRes = await fetch(`${base}/day-state`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ date: '2026-12-11', status: 'rest', reason: '出差' }),
    });
    expect(dayRes.status).toBe(200);

    const calRes = await fetch(`${base}/calendar?from=2026-12-01&to=2026-12-31`);
    expect(calRes.status).toBe(200);
    const calJson = (await calRes.json()) as {
      summary: { trained_days: number; rest_days: number };
      workouts: { id: string }[];
    };
    expect(calJson.summary.trained_days).toBe(1);
    expect(calJson.summary.rest_days).toBe(1);
    expect(calJson.workouts[0]?.id).toBe(created.workout.id);

    const editRes = await fetch(`${base}/workouts/${encodeURIComponent(created.workout.id)}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        split_label: '推日（胸肩）',
        exercises: [
          {
            raw_name: '平板卧推',
            sets: [
              { weight_kg: 85, reps: 8, set_type: 'working' },
              { weight_kg: 85, reps: 8, set_type: 'working' },
            ],
          },
        ],
      }),
    });
    expect(editRes.status).toBe(200);
    const editedJson = (await editRes.json()) as {
      workout: { split_label: string };
      metrics: { volume: { total_kg: number } };
    };
    expect(editedJson.workout.split_label).toBe('推日（胸肩）');
    expect(editedJson.metrics.volume.total_kg).toBe(1360);

    const onDisk = findWorkoutById(dataDir, created.workout.id);
    expect(onDisk?.workout.split_label).toBe('推日（胸肩）');
    expect(onDisk?.workout.exercises[0]?.sets).toHaveLength(2);

    const missingRes = await fetch(`${base}/workouts/non_existent_id`);
    expect(missingRes.status).toBe(404);
  });

  it('registers host tools, system prompt, and optional webServer auth-guarded routes in apply()', async () => {
    const registeredTools: string[] = [];
    const registeredSections: { name: string; text: string }[] = [];
    const registeredRoutes: { path: string; handler: (req: unknown, res: unknown) => Promise<void> }[] = [];

    const mockCtx = {
      tools: {
        register: (tool: { name: string }) => {
          registeredTools.push(tool.name);
          return () => undefined;
        },
      },
      systemPrompt: {
        section: (sec: { name: string; text: string }) => {
          registeredSections.push(sec);
          return () => undefined;
        },
      },
      webServer: {
        register: (route: { path: string; handler: (req: unknown, res: unknown) => Promise<void> }) => {
          registeredRoutes.push(route);
          return () => undefined;
        },
      },
      get: (serviceName: string) =>
        serviceName === 'connection'
          ? { requestRejection: () => 401 }
          : undefined,
      effect: (cb: () => () => void) => {
        cb();
      },
      inject: (_deps: string[], cb: (scoped: unknown) => void) => {
        cb(mockCtx);
      },
    };

    apply(mockCtx as unknown as Context);

    expect(registeredTools.sort()).toEqual([
      'knowfit_assess_session',
      'knowfit_get_stats',
      'knowfit_log_workout',
      'knowfit_manage_profile',
    ]);
    expect(registeredSections).toHaveLength(1);
    expect(registeredSections[0]?.name).toBe(KNOWFIT_PROMPT_SECTION_NAME);
    expect(registeredSections[0]?.text).toBe(KNOWFIT_SYSTEM_PROMPT_TEXT);
    expect(registeredRoutes).toHaveLength(1);
    expect(registeredRoutes[0]?.path).toBe('/api/knowfit');

    const resStub = { statusCode: 200, end: vi.fn() };
    await registeredRoutes[0]!.handler({}, resStub);
    expect(resStub.statusCode).toBe(401);
    expect(resStub.end).toHaveBeenCalledTimes(1);

    const disposeRoute = registerKnowfitHttpRoutes(mockCtx as unknown as Context);
    expect(typeof disposeRoute).toBe('function');
  });

  it('validates adapters/dsh/plugin-index.json with official @deepseek-ai/dsh-plugin-market-index parser', () => {
    const raw = JSON.parse(
      readFileSync(join(REPO_ROOT, 'adapters', 'dsh', 'plugin-index.json'), 'utf8'),
    );
    const parsed = parseMarketIndex(
      raw,
      'https://raw.githubusercontent.com/Garcia456/know-fit-skills/main/adapters/dsh/plugin-index.json',
    );
    expect(parsed.format).toBe(1);
    expect(parsed.plugins).toHaveLength(1);
    expect(parsed.plugins[0]?.name).toBe('@know-fit/dsh-plugin');
    expect(parsed.plugins[0]?.versions[0]?.engines.dsh).toBe('>=0.2.0 <0.3.0');
  });
});
