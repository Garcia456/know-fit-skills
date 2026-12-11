import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

export interface DataPaths {
  root: string;
  profile: string;
  workoutsDir: string;
  bodyMetrics: string;
  dayStates: string;
}

export function resolveDataDir(
  explicitDir?: string | null,
  env: NodeJS.ProcessEnv = process.env,
): string {
  const fromArg = explicitDir?.trim();
  if (fromArg) return resolve(fromArg);
  const fromEnv = env.KNOWFIT_DATA_DIR?.trim();
  if (fromEnv) return resolve(fromEnv);
  return resolve(join(homedir(), 'know-fit-data'));
}

export function dataPaths(dataDir: string): DataPaths {
  const root = resolve(dataDir);
  return {
    root,
    profile: join(root, 'profile.md'),
    workoutsDir: join(root, 'workouts'),
    bodyMetrics: join(root, 'body-metrics.jsonl'),
    dayStates: join(root, 'day-states.json'),
  };
}
