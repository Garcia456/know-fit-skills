import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { installSkills, parseInstallArgs } from '../adapters/install.mjs';

type InstalledEntry = {
  skill: string;
  source: string;
  destination: string;
  mode: string;
  dryRun: boolean;
};

type InstalledMap = Record<string, InstalledEntry[]>;

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const INSTALL_SCRIPT = resolve(REPO_ROOT, 'adapters', 'install.mjs');
const tempDirs: string[] = [];

function createTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function runJson(scriptPath: string, args: string[], cwd: string): Record<string, unknown> {
  const stdout = execFileSync(process.execPath, [scriptPath, ...args], {
    cwd,
    encoding: 'utf8',
    env: { ...process.env },
  });
  return JSON.parse(stdout) as Record<string, unknown>;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe('adapters/install.mjs cross-platform installer', () => {
  it('parses defaults and validates CLI flags', () => {
    const defaults = parseInstallArgs([]);
    expect(defaults.target).toBe('all');
    expect(defaults.scope).toBe('project');
    expect(defaults.targets).toEqual(['claude', 'codex', 'workbuddy', 'dsh']);
    expect(defaults.copy).toBe(false);
    expect(defaults.dryRun).toBe(false);

    const custom = parseInstallArgs([
      '--target',
      'workbuddy',
      '--scope',
      'user',
      '--home-dir',
      '/tmp/home',
      '--copy',
      '--dry-run',
      '--json',
    ]);
    expect(custom.targets).toEqual(['workbuddy']);
    expect(custom.scope).toBe('user');
    expect(custom.homeDir).toBe('/tmp/home');
    expect(custom.copy).toBe(true);
    expect(custom.dryRun).toBe(true);
    expect(custom.json).toBe(true);

    expect(() => parseInstallArgs(['--target', 'unknown'])).toThrow(/Invalid --target/);
    expect(() => parseInstallArgs(['--scope', 'global'])).toThrow(/Invalid --scope/);
  });

  it('installs project-scope skills for all targets and mirrors claude and .codebuddy paths', () => {
    const projectDir = createTempDir('knowfit-install-proj-');
    const result = installSkills({
      repoRoot: REPO_ROOT,
      scope: 'project',
      projectDir,
      target: 'all',
    });

    expect(result.ok).toBe(true);
    expect(result.skills).toEqual(['know-fit']);

    expect(existsSync(join(projectDir, '.agents', 'skills', 'know-fit', 'SKILL.md'))).toBe(true);
    expect(existsSync(join(projectDir, '.agents', 'skills', 'know-fit', 'scripts', 'knowfit.mjs'))).toBe(true);
    expect(existsSync(join(projectDir, '.agents', 'skills', 'know-fit', 'references', 'review-template.md'))).toBe(true);
    expect(existsSync(join(projectDir, '.agents', 'skills', 'know-fit', 'references', 'muscle-weekly-targets.md'))).toBe(true);
    expect(existsSync(join(projectDir, '.claude', 'skills', 'know-fit', 'SKILL.md'))).toBe(true);
    expect(existsSync(join(projectDir, '.codebuddy', 'skills', 'know-fit', 'SKILL.md'))).toBe(true);
    expect(existsSync(join(projectDir, '.agents', 'skills', 'know-fit-review'))).toBe(false);
    expect(existsSync(join(projectDir, '.claude', 'skills', 'know-fit-review'))).toBe(false);
    expect(existsSync(join(projectDir, '.codebuddy', 'skills', 'know-fit-review'))).toBe(false);
    expect(existsSync(join(projectDir, '.workbuddy'))).toBe(false);
    const installed = result.installed as InstalledMap;
    expect(installed['codex']!.every((x) => x.mode === 'reuse')).toBe(true);
    expect(installed['dsh']!.every((x) => x.mode === 'reuse')).toBe(true);
  });

  it('installs user-scope skills into home-dir using ~/.workbuddy/skills for workbuddy', () => {
    const homeDir = createTempDir('knowfit-install-user-');
    const result = installSkills({
      repoRoot: REPO_ROOT,
      scope: 'user',
      homeDir,
      target: 'all',
      dshMirror: true,
    });

    expect(result.ok).toBe(true);
    expect(result.skills).toEqual(['know-fit']);
    expect(existsSync(join(homeDir, '.agents', 'skills', 'know-fit', 'SKILL.md'))).toBe(true);
    expect(existsSync(join(homeDir, '.claude', 'skills', 'know-fit', 'SKILL.md'))).toBe(true);
    expect(existsSync(join(homeDir, '.workbuddy', 'skills', 'know-fit', 'SKILL.md'))).toBe(true);
    expect(existsSync(join(homeDir, '.dsh', 'skills', 'know-fit', 'SKILL.md'))).toBe(true);
    expect(existsSync(join(homeDir, '.agents', 'skills', 'know-fit-review'))).toBe(false);
    expect(existsSync(join(homeDir, '.workbuddy', 'skills', 'know-fit-review'))).toBe(false);
    expect(existsSync(join(homeDir, '.codebuddy'))).toBe(false);
  });

  it('supports --copy mode, symlink fallback on EPERM, and --dry-run without mutating disk', () => {
    const dryDir = createTempDir('knowfit-install-dry-');
    const dryRes = installSkills({
      repoRoot: REPO_ROOT,
      scope: 'project',
      projectDir: dryDir,
      target: 'all',
      dryRun: true,
    });
    expect(dryRes.dryRun).toBe(true);
    expect(existsSync(join(dryDir, '.agents'))).toBe(false);
    expect(existsSync(join(dryDir, '.claude'))).toBe(false);

    const copyDir = createTempDir('knowfit-install-copy-');
    const copyRes = installSkills({
      repoRoot: REPO_ROOT,
      scope: 'project',
      projectDir: copyDir,
      target: 'claude',
      copy: true,
    });
    const copyInstalled = copyRes.installed as InstalledMap;
    expect(copyInstalled['claude']!.every((x) => x.mode === 'copy')).toBe(true);
    expect(lstatSync(join(copyDir, '.claude', 'skills', 'know-fit')).isSymbolicLink()).toBe(false);

    const fallbackDir = createTempDir('knowfit-install-fallback-');
    const fallbackRes = installSkills({
      repoRoot: REPO_ROOT,
      scope: 'project',
      projectDir: fallbackDir,
      target: 'workbuddy',
      symlinkImpl: () => {
        const err = new Error('operation not permitted') as NodeJS.ErrnoException;
        err.code = 'EPERM';
        throw err;
      },
    });
    const fallbackInstalled = fallbackRes.installed as InstalledMap;
    expect(fallbackInstalled['workbuddy']!.every((x) => x.mode === 'copy-fallback')).toBe(true);
    expect(existsSync(join(fallbackDir, '.codebuddy', 'skills', 'know-fit', 'scripts', 'knowfit.mjs'))).toBe(true);
  });

  it('installs via CLI and runs installed scripts/knowfit.mjs with zero node_modules end-to-end', () => {
    const projectDir = createTempDir('knowfit-e2e-proj-');
    const dataDir = createTempDir('knowfit-e2e-data-');

    const installOut = runJson(
      INSTALL_SCRIPT,
      ['--target', 'all', '--scope', 'project', '--project-dir', projectDir, '--json'],
      REPO_ROOT,
    );
    expect(installOut.ok).toBe(true);
    expect(installOut.skills).toEqual(['know-fit']);

    const knowfitCli = join(projectDir, '.claude', 'skills', 'know-fit', 'scripts', 'knowfit.mjs');
    const workbuddyCli = join(projectDir, '.codebuddy', 'skills', 'know-fit', 'scripts', 'knowfit.mjs');

    const initOut = runJson(knowfitCli, ['init', '--dir', dataDir], projectDir);
    expect(initOut.ok).toBe(true);

    const profileOut = runJson(
      knowfitCli,
      ['profile', 'set', '--dir', dataDir, '--json', '{"goal":"增肌","weight_kg":75,"default_rpe":8}'],
      projectDir,
    );
    expect(profileOut.ok).toBe(true);

    const normOut = runJson(knowfitCli, ['normalize', '--names', '平板卧推,引体向上,神秘动作'], projectDir);
    expect(normOut.ok).toBe(true);
    const normResults = (normOut.data as { results: { exercise_id: string | null }[] }).results;
    expect(normResults[0]?.exercise_id).toBe('bench_press');
    expect(normResults[1]?.exercise_id).toBe('pull_up');
    expect(normResults[2]?.exercise_id).toBeNull();

    const logOut = runJson(
      knowfitCli,
      [
        'workout',
        'log',
        '--dir',
        dataDir,
        '--json',
        JSON.stringify({
          date: '2026-12-10',
          split_label: '推拉混合',
          exercises: [
            {
              raw_name: '平板卧推',
              sets: [
                { weight_kg: 80, reps: 8, set_type: 'working' },
                { weight_kg: 80, reps: 8, set_type: 'working' },
              ],
            },
            {
              raw_name: '引体向上',
              sets: [{ weight_kg: 0, reps: 10, set_type: 'working' }],
            },
          ],
        }),
      ],
      projectDir,
    );
    expect(logOut.ok).toBe(true);
    const sessionId = (logOut.data as { workout: { id: string } }).workout.id;

    const statsOut = runJson(
      workbuddyCli,
      ['stats', '--dir', dataDir, '--from', '2026-12-07', '--to', '2026-12-13'],
      projectDir,
    );
    expect(statsOut.ok).toBe(true);
    expect((statsOut.data as { hard_sets: number }).hard_sets).toBe(3);

    const assessOut = runJson(knowfitCli, ['assess', '--dir', dataDir, '--session', sessionId], projectDir);
    expect(assessOut.ok).toBe(true);
    expect((assessOut.data as { verdict: { version: number } }).verdict.version).toBe(2);
  });
});
