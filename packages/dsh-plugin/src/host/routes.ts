import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Context } from '@deepseek-ai/cordis';
import type {} from '@deepseek-ai/dsh-host-webserver';
import {
  WorkoutEditInputSchema,
  clearDayState,
  computeStatsRange,
  computeVolume,
  computeWorkoutMetrics,
  countWorkingSets,
  editWorkout,
  findWorkoutById,
  getDayStatesInRange,
  initDataDir,
  isValidDateKey,
  listWorkouts,
  markRestDay,
  setDayState,
  shiftDateKey,
  toLocalDate,
} from '@know-fit/core';
import { z, ZodError } from 'zod';
import {
  KNOWFIT_API_PREFIX,
  type ProtocolCalendarResponse,
  type ProtocolSettingsUpdateRequest,
} from '../shared/protocol.js';
import {
  getSettingsSnapshot,
  resolveEffectiveDataDir,
  testMcpConnectivity,
  updateSettings,
  type HostSettingsOptions,
} from './settings.js';

const MAX_BODY_BYTES = 256 * 1024;

const SettingsUpdateSchema = z.object({
  data_dir: z.string().optional(),
  mcp_url: z.string().optional(),
  mcp_token: z.string().nullable().optional(),
  clear_mcp_token: z.boolean().optional(),
  profile: z
    .object({
      height_cm: z.number().positive().nullable().optional(),
      goal: z.string().nullable().optional(),
      training_frequency: z.number().int().min(1).max(14).nullable().optional(),
      default_rpe: z.number().min(7).max(10).nullable().optional(),
      training_started_on: z
        .string()
        .refine((v) => isValidDateKey(v), 'training_started_on must be YYYY-MM-DD')
        .nullable()
        .optional(),
      unit_pref: z.enum(['kg', 'lb']).optional(),
    })
    .optional(),
});

const TestMcpSchema = z.object({
  mcp_url: z.string().optional(),
  mcp_token: z.string().optional(),
});

const DayStateMutationSchema = z.object({
  date: z.string().refine((v) => isValidDateKey(v), 'date must be YYYY-MM-DD'),
  status: z.enum(['rest', 'unlogged', 'clear']),
  reason: z.string().nullable().optional(),
});

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  });
  res.end(body);
}

async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let totalBytes = 0;
  for await (const chunk of req) {
    const buf = typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : (chunk as Buffer);
    totalBytes += buf.length;
    if (totalBytes > MAX_BODY_BYTES) {
      throw new HttpRouteError(413, 'Request body exceeds 256 KiB limit');
    }
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    throw new HttpRouteError(400, 'Invalid JSON request body');
  }
}

class HttpRouteError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export function createKnowfitHttpHandler(
  options: HostSettingsOptions = {},
): (req: IncomingMessage, res: ServerResponse) => Promise<void> {
  const getNow = options.now ?? (() => new Date());

  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    try {
      const method = (req.method ?? 'GET').toUpperCase();
      const url = new URL(req.url ?? KNOWFIT_API_PREFIX, 'http://localhost');
      const rawPath = url.pathname;
      const subpath = rawPath.startsWith(KNOWFIT_API_PREFIX)
        ? rawPath.slice(KNOWFIT_API_PREFIX.length) || '/'
        : rawPath;

      if (subpath === '/settings') {
        if (method === 'GET') {
          sendJson(res, 200, getSettingsSnapshot(options));
          return;
        }
        if (method === 'PUT' || method === 'POST') {
          const body = SettingsUpdateSchema.parse(await readJsonBody(req));
          const updated = updateSettings(body as ProtocolSettingsUpdateRequest, options);
          sendJson(res, 200, updated);
          return;
        }
        sendJson(res, 405, { error: 'Method not allowed' });
        return;
      }

      if (subpath === '/settings/test-mcp') {
        if (method !== 'POST') {
          sendJson(res, 405, { error: 'Method not allowed' });
          return;
        }
        const body = TestMcpSchema.parse(await readJsonBody(req));
        const result = await testMcpConnectivity(body, options);
        sendJson(res, 200, result);
        return;
      }

      const dataDir = resolveEffectiveDataDir(options);
      const now = getNow();
      initDataDir(dataDir, now);
      const today = toLocalDate(now);

      if (subpath === '/stats') {
        if (method !== 'GET') {
          sendJson(res, 405, { error: 'Method not allowed' });
          return;
        }
        const to = url.searchParams.get('to')?.trim() || today;
        const from = url.searchParams.get('from')?.trim() || shiftDateKey(to, -6);
        const stats = computeStatsRange(dataDir, { from, to });
        sendJson(res, 200, stats);
        return;
      }

      if (subpath === '/calendar') {
        if (method !== 'GET') {
          sendJson(res, 405, { error: 'Method not allowed' });
          return;
        }
        const to = url.searchParams.get('to')?.trim() || today;
        const from = url.searchParams.get('from')?.trim() || shiftDateKey(to, -29);
        const dayStates = getDayStatesInRange(dataDir, from, to);
        const records = listWorkouts(dataDir, { from, to });
        const payload: ProtocolCalendarResponse = {
          ...dayStates,
          workouts: records.map(({ workout }) => {
            const allSets = workout.exercises.flatMap((e) => e.sets);
            const volume = computeVolume(allSets);
            return {
              id: workout.id,
              date: workout.date,
              split_label: workout.split_label,
              status: workout.status,
              missing_fields: workout.missing_fields,
              exercise_count: workout.exercises.length,
              working_sets: volume.working_sets,
              hard_sets: countWorkingSets(allSets),
              total_volume_kg: volume.total_kg,
            };
          }),
        };
        sendJson(res, 200, payload);
        return;
      }

      if (subpath === '/day-state') {
        if (method !== 'POST' && method !== 'PUT') {
          sendJson(res, 405, { error: 'Method not allowed' });
          return;
        }
        const body = DayStateMutationSchema.parse(await readJsonBody(req));
        if (body.status === 'clear') {
          const cleared = clearDayState(dataDir, body.date);
          sendJson(res, 200, { date: body.date, status: 'cleared', cleared });
          return;
        }
        if (body.status === 'rest') {
          const result = markRestDay(dataDir, {
            date: body.date,
            reason: body.reason ?? null,
            source: 'user',
          });
          sendJson(res, 200, result);
          return;
        }
        const existingWorkouts = listWorkouts(dataDir, { from: body.date, to: body.date });
        if (existingWorkouts.length > 0) {
          sendJson(res, 200, {
            date: body.date,
            status: 'unlogged',
            written: false,
            conflict: 'trained',
          });
          return;
        }
        setDayState(dataDir, body.date, { status: 'unlogged', source: 'user' });
        sendJson(res, 200, {
          date: body.date,
          status: 'unlogged',
          written: true,
          conflict: null,
        });
        return;
      }

      if (subpath === '/workouts' && method === 'GET') {
        const from = url.searchParams.get('from')?.trim() || undefined;
        const to = url.searchParams.get('to')?.trim() || undefined;
        const records = listWorkouts(dataDir, { from, to });
        sendJson(res, 200, {
          workouts: records.map(({ workout }) => {
            const allSets = workout.exercises.flatMap((e) => e.sets);
            const volume = computeVolume(allSets);
            return {
              id: workout.id,
              date: workout.date,
              split_label: workout.split_label,
              status: workout.status,
              missing_fields: workout.missing_fields,
              exercise_count: workout.exercises.length,
              working_sets: volume.working_sets,
              hard_sets: countWorkingSets(allSets),
              total_volume_kg: volume.total_kg,
            };
          }),
        });
        return;
      }

      const workoutMatch = /^\/workouts\/([^/]+)$/.exec(subpath);
      if (workoutMatch) {
        const workoutId = decodeURIComponent(workoutMatch[1]!);
        if (method === 'GET') {
          const found = findWorkoutById(dataDir, workoutId);
          if (!found) {
            sendJson(res, 404, { error: `Workout not found: ${workoutId}` });
            return;
          }
          const metrics = computeWorkoutMetrics(dataDir, found.workout);
          sendJson(res, 200, {
            file: found.file,
            workout: found.workout,
            metrics,
          });
          return;
        }
        if (method === 'PUT' || method === 'PATCH') {
          const raw = await readJsonBody(req);
          const input = WorkoutEditInputSchema.parse(raw);
          const updated = editWorkout(dataDir, workoutId, input, now);
          const metrics = computeWorkoutMetrics(dataDir, updated.workout);
          sendJson(res, 200, {
            file: updated.file,
            workout: updated.workout,
            metrics,
          });
          return;
        }
        sendJson(res, 405, { error: 'Method not allowed' });
        return;
      }

      sendJson(res, 404, { error: `Unknown Know-Fit route: ${subpath}` });
    } catch (error) {
      if (error instanceof HttpRouteError) {
        sendJson(res, error.status, { error: error.message });
        return;
      }
      if (error instanceof ZodError) {
        const first = error.issues[0];
        sendJson(res, 400, {
          error: `${first?.path.join('.') || 'body'}: ${first?.message ?? error.message}`,
        });
        return;
      }
      const message = error instanceof Error ? error.message : String(error);
      const status = message.includes('not found')
        ? 404
        : message.includes('Invalid') || message.includes('must be') || message.includes('exceeds')
          ? 400
          : 500;
      sendJson(res, status, { error: message });
    }
  };
}

interface ConnectionGuardLike {
  requestRejection?(req: IncomingMessage): number | undefined;
}

export function registerKnowfitHttpRoutes(
  ctx: Context,
  options: HostSettingsOptions = {},
): () => void {
  const handler = createKnowfitHttpHandler(options);
  return ctx.webServer.register({
    kind: 'prefix',
    path: KNOWFIT_API_PREFIX,
    handler: async (req, res) => {
      const connection = ctx.get('connection' as never) as ConnectionGuardLike | undefined;
      const rejection = connection?.requestRejection?.(req);
      if (rejection !== undefined) {
        res.statusCode = rejection;
        res.end();
        return;
      }
      await handler(req, res);
    },
  });
}
