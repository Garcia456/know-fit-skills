import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import process from 'node:process';
import {
  ProfilePatchSchema,
  defaultProfile,
  initDataDir,
  readBodyMetrics,
  readProfile,
  resolveDataDir,
  writeFileAtomic,
  writeProfile,
} from '@know-fit/core';
import { z } from 'zod';
import type {
  ProtocolMcpTestResponse,
  ProtocolSettingsSnapshot,
  ProtocolSettingsUpdateRequest,
} from '../shared/protocol.js';

const PersistedPluginSettingsSchema = z.object({
  data_dir: z.string().trim().min(1).optional(),
  mcp_url: z.string().trim().optional(),
  mcp_token: z.string().optional(),
});

export type PersistedPluginSettings = z.infer<typeof PersistedPluginSettingsSchema>;

export interface HostSettingsOptions {
  env?: NodeJS.ProcessEnv;
  settingsFile?: string;
  fetchImpl?: typeof fetch;
  now?: () => Date;
}

export function resolveSettingsFilePath(
  env: NodeJS.ProcessEnv = process.env,
  explicitPath?: string,
): string {
  if (explicitPath?.trim()) {
    return resolve(explicitPath.trim());
  }
  const fromEnv = env.KNOWFIT_DSH_SETTINGS_FILE?.trim();
  if (fromEnv) {
    return resolve(fromEnv);
  }
  const dshHome = env.DSH_HOME?.trim();
  if (dshHome) {
    return join(resolve(dshHome), 'knowfit-dsh-settings.json');
  }
  return join(homedir(), '.know-fit-dsh-settings.json');
}

export function maskSecretToken(token: string | undefined | null): string | null {
  if (!token || !token.trim()) return null;
  const trimmed = token.trim();
  if (trimmed.length <= 6) {
    return `${'*'.repeat(Math.max(4, trimmed.length))}`;
  }
  const head = trimmed.slice(0, 3);
  const tail = trimmed.slice(-4);
  return `${head}••••${tail}`;
}

export function readPersistedSettings(
  env: NodeJS.ProcessEnv = process.env,
  explicitPath?: string,
): PersistedPluginSettings {
  const filePath = resolveSettingsFilePath(env, explicitPath);
  if (!existsSync(filePath)) return {};
  try {
    const raw = readFileSync(filePath, 'utf8');
    if (!raw.trim()) return {};
    return PersistedPluginSettingsSchema.parse(JSON.parse(raw));
  } catch {
    return {};
  }
}

export function writePersistedSettings(
  settings: PersistedPluginSettings,
  env: NodeJS.ProcessEnv = process.env,
  explicitPath?: string,
): string {
  const filePath = resolveSettingsFilePath(env, explicitPath);
  const validated = PersistedPluginSettingsSchema.parse(settings);
  const cleaned: PersistedPluginSettings = {};
  if (validated.data_dir) cleaned.data_dir = validated.data_dir;
  if (validated.mcp_url !== undefined) cleaned.mcp_url = validated.mcp_url;
  if (validated.mcp_token !== undefined) cleaned.mcp_token = validated.mcp_token;
  writeFileAtomic(filePath, `${JSON.stringify(cleaned, null, 2)}\n`);
  return filePath;
}

export function resolveEffectiveDataDir(options: HostSettingsOptions = {}): string {
  const env = options.env ?? process.env;
  const persisted = readPersistedSettings(env, options.settingsFile);
  return resolveDataDir(persisted.data_dir, env);
}

export function resolveEffectiveMcpConfig(options: HostSettingsOptions = {}): {
  mcpUrl: string;
  mcpToken: string;
} {
  const env = options.env ?? process.env;
  const persisted = readPersistedSettings(env, options.settingsFile);
  const mcpUrl =
    persisted.mcp_url !== undefined ? persisted.mcp_url : (env.KNOWFIT_MCP_URL ?? '').trim();
  const mcpToken =
    persisted.mcp_token !== undefined ? persisted.mcp_token : (env.KNOWFIT_MCP_TOKEN ?? '').trim();
  return { mcpUrl, mcpToken };
}

export function getSettingsSnapshot(options: HostSettingsOptions = {}): ProtocolSettingsSnapshot {
  const now = (options.now ?? (() => new Date()))();
  const dataDir = resolveEffectiveDataDir(options);
  const { mcpUrl, mcpToken } = resolveEffectiveMcpConfig(options);
  const profile = readProfile(dataDir) ?? defaultProfile(now);
  const metrics = readBodyMetrics(dataDir);
  const latestWeight = metrics.at(-1) ?? null;

  return {
    data_dir: dataDir,
    mcp_url: mcpUrl,
    has_mcp_token: Boolean(mcpToken.trim()),
    mcp_token_masked: maskSecretToken(mcpToken),
    profile,
    latest_weight: latestWeight,
  };
}

export function updateSettings(
  patch: ProtocolSettingsUpdateRequest,
  options: HostSettingsOptions = {},
): ProtocolSettingsSnapshot {
  const env = options.env ?? process.env;
  const now = (options.now ?? (() => new Date()))();
  const existing = readPersistedSettings(env, options.settingsFile);
  const nextPersisted: PersistedPluginSettings = { ...existing };

  if (patch.data_dir !== undefined) {
    const trimmed = patch.data_dir.trim();
    if (trimmed) {
      nextPersisted.data_dir = trimmed;
    } else {
      delete nextPersisted.data_dir;
    }
  }

  if (patch.mcp_url !== undefined) {
    nextPersisted.mcp_url = patch.mcp_url.trim();
  }

  if (patch.clear_mcp_token) {
    nextPersisted.mcp_token = '';
  } else if (typeof patch.mcp_token === 'string' && patch.mcp_token.trim()) {
    nextPersisted.mcp_token = patch.mcp_token.trim();
  }

  writePersistedSettings(nextPersisted, env, options.settingsFile);

  const dataDir = resolveEffectiveDataDir(options);
  initDataDir(dataDir, now);

  if (patch.profile) {
    const validatedProfile = ProfilePatchSchema.parse(patch.profile);
    const current = readProfile(dataDir) ?? defaultProfile(now);
    writeProfile(dataDir, {
      height_cm:
        validatedProfile.height_cm !== undefined ? validatedProfile.height_cm : current.height_cm,
      goal: validatedProfile.goal !== undefined ? validatedProfile.goal : current.goal,
      training_frequency:
        validatedProfile.training_frequency !== undefined
          ? validatedProfile.training_frequency
          : current.training_frequency,
      default_rpe:
        validatedProfile.default_rpe !== undefined
          ? validatedProfile.default_rpe
          : current.default_rpe,
      training_started_on:
        validatedProfile.training_started_on !== undefined
          ? validatedProfile.training_started_on
          : current.training_started_on,
      unit_pref:
        validatedProfile.unit_pref !== undefined ? validatedProfile.unit_pref : current.unit_pref,
      updated_at: now.toISOString(),
    });
  }

  return getSettingsSnapshot(options);
}

export async function testMcpConnectivity(
  override: { mcp_url?: string; mcp_token?: string } = {},
  options: HostSettingsOptions = {},
): Promise<ProtocolMcpTestResponse> {
  const effective = resolveEffectiveMcpConfig(options);
  const targetUrl = (override.mcp_url ?? effective.mcpUrl).trim();
  const token =
    override.mcp_token !== undefined && override.mcp_token.trim()
      ? override.mcp_token.trim()
      : effective.mcpToken.trim();

  if (!targetUrl) {
    return {
      ok: false,
      url: '',
      status: null,
      latency_ms: 0,
      server_name: null,
      protocol_version: null,
      message: '未配置远程知识库 MCP URL',
    };
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(targetUrl);
  } catch {
    return {
      ok: false,
      url: targetUrl,
      status: null,
      latency_ms: 0,
      server_name: null,
      protocol_version: null,
      message: 'MCP URL 格式无效，请使用 http:// 或 https:// 绝对地址',
    };
  }

  if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
    return {
      ok: false,
      url: targetUrl,
      status: null,
      latency_ms: 0,
      server_name: null,
      protocol_version: null,
      message: '仅支持 http:// 或 https:// 协议的 Streamable HTTP MCP 端点',
    };
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  const startedAt = Date.now();
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    accept: 'application/json, text/event-stream',
  };
  if (token) {
    headers.authorization = `Bearer ${token}`;
  }

  try {
    const response = await fetchImpl(parsedUrl.toString(), {
      method: 'POST',
      headers,
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-03-26',
          capabilities: {},
          clientInfo: {
            name: '@know-fit/dsh-plugin',
            version: '0.1.0',
          },
        },
      }),
      signal: AbortSignal.timeout(8000),
    });

    const latencyMs = Math.max(0, Date.now() - startedAt);
    const contentType = response.headers.get('content-type') ?? '';
    const rawText = await response.text();

    if (!response.ok) {
      return {
        ok: false,
        url: targetUrl,
        status: response.status,
        latency_ms: latencyMs,
        server_name: null,
        protocol_version: null,
        message: `远程 MCP 返回 HTTP ${String(response.status)}`,
      };
    }

    let serverName: string | null = null;
    let protocolVersion: string | null = null;
    const jsonPayload = extractJsonRpcPayload(rawText, contentType);
    if (jsonPayload && typeof jsonPayload === 'object') {
      const record = jsonPayload as Record<string, unknown>;
      const result = record.result as Record<string, unknown> | undefined;
      if (result && typeof result === 'object') {
        if (typeof result.protocolVersion === 'string') {
          protocolVersion = result.protocolVersion;
        }
        const serverInfo = result.serverInfo as Record<string, unknown> | undefined;
        if (serverInfo && typeof serverInfo.name === 'string') {
          serverName = serverInfo.name;
        }
      }
      if (record.error && typeof record.error === 'object') {
        const errObj = record.error as Record<string, unknown>;
        return {
          ok: false,
          url: targetUrl,
          status: response.status,
          latency_ms: latencyMs,
          server_name: null,
          protocol_version: null,
          message:
            typeof errObj.message === 'string' ? errObj.message : 'MCP JSON-RPC 初始化返回错误',
        };
      }
    }

    return {
      ok: true,
      url: targetUrl,
      status: response.status,
      latency_ms: latencyMs,
      server_name: serverName,
      protocol_version: protocolVersion,
      message: serverName ? `已连通 ${serverName}` : '远程 MCP Streamable HTTP 连通正常',
    };
  } catch (error) {
    const latencyMs = Math.max(0, Date.now() - startedAt);
    const detail = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      url: targetUrl,
      status: null,
      latency_ms: latencyMs,
      server_name: null,
      protocol_version: null,
      message: `连接失败：${detail}`,
    };
  }
}

function extractJsonRpcPayload(body: string, contentType: string): unknown {
  const trimmed = body.trim();
  if (!trimmed) return null;
  if (contentType.includes('text/event-stream') || trimmed.startsWith('event:') || trimmed.startsWith('data:')) {
    const lines = trimmed.split(/\r?\n/);
    for (const line of lines) {
      if (!line.startsWith('data:')) continue;
      const chunk = line.slice(5).trim();
      if (!chunk) continue;
      try {
        return JSON.parse(chunk);
      } catch {
        continue;
      }
    }
    return null;
  }
  try {
    return JSON.parse(trimmed);
  } catch {
    return null;
  }
}
