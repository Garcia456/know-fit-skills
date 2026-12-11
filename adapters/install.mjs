#!/usr/bin/env node
import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, rmSync, symlinkSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, relative, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const VALID_TARGETS = new Set(['claude', 'codex', 'workbuddy', 'dsh', 'all']);
const VALID_SCOPES = new Set(['project', 'user']);
const BOOLEAN_FLAGS = new Set(['copy', 'dry-run', 'json', 'dsh-mirror', 'help', 'h']);

export const DEFAULT_REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export function parseInstallArgs(argv) {
  const options = {
    target: 'all',
    targets: ['claude', 'codex', 'workbuddy', 'dsh'],
    scope: 'project',
    projectDir: process.cwd(),
    homeDir: homedir(),
    copy: false,
    dryRun: false,
    json: false,
    dshMirror: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === '-h' || token === '--help') {
      options.help = true;
      continue;
    }
    if (!token.startsWith('--')) {
      throw new Error(`Unexpected positional argument: ${token}`);
    }
    const eqIdx = token.indexOf('=');
    const key = eqIdx === -1 ? token.slice(2) : token.slice(2, eqIdx);
    let value;
    if (eqIdx !== -1) {
      value = token.slice(eqIdx + 1);
    } else if (BOOLEAN_FLAGS.has(key)) {
      value = true;
    } else {
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) {
        throw new Error(`Option --${key} requires a value`);
      }
      value = next;
      i += 1;
    }

    switch (key) {
      case 'target':
        options.target = String(value).trim().toLowerCase();
        break;
      case 'scope':
        options.scope = String(value).trim().toLowerCase();
        break;
      case 'project-dir':
        options.projectDir = String(value);
        break;
      case 'home-dir':
        options.homeDir = String(value);
        break;
      case 'copy':
        options.copy = Boolean(value);
        break;
      case 'dry-run':
        options.dryRun = Boolean(value);
        break;
      case 'json':
        options.json = Boolean(value);
        break;
      case 'dsh-mirror':
        options.dshMirror = Boolean(value);
        break;
      default:
        throw new Error(`Unknown option: --${key}`);
    }
  }

  const parsedTargets = options.target
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

  if (parsedTargets.length === 0 || !parsedTargets.every((t) => VALID_TARGETS.has(t))) {
    throw new Error(`Invalid --target "${options.target}". Expected one of: claude, codex, workbuddy, dsh, all`);
  }

  if (!VALID_SCOPES.has(options.scope)) {
    throw new Error(`Invalid --scope "${options.scope}". Expected "project" or "user"`);
  }

  options.targets = parsedTargets.includes('all')
    ? ['claude', 'codex', 'workbuddy', 'dsh']
    : [...new Set(parsedTargets)];

  return options;
}

function removeExistingPath(targetPath) {
  try {
    lstatSync(targetPath);
    rmSync(targetPath, { recursive: true, force: true });
  } catch {
    return;
  }
}

function discoverSkills(sourceSkillsRoot) {
  if (!existsSync(sourceSkillsRoot)) {
    throw new Error(`Source skills directory not found: ${sourceSkillsRoot}`);
  }
  const names = readdirSync(sourceSkillsRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(resolve(sourceSkillsRoot, entry.name, 'SKILL.md')))
    .map((entry) => entry.name)
    .sort();
  if (names.length === 0) {
    throw new Error(`No valid skills found under: ${sourceSkillsRoot}`);
  }
  return names;
}

function linkOrCopyDirectory(canonicalPath, destinationPath, options) {
  const { copy, dryRun, symlinkImpl } = options;
  if (dryRun) {
    return {
      source: canonicalPath,
      destination: destinationPath,
      mode: copy ? 'copy' : 'symlink',
      dryRun: true,
    };
  }

  mkdirSync(dirname(destinationPath), { recursive: true });
  removeExistingPath(destinationPath);

  if (copy) {
    cpSync(canonicalPath, destinationPath, { recursive: true });
    return {
      source: canonicalPath,
      destination: destinationPath,
      mode: 'copy',
      dryRun: false,
    };
  }

  try {
    const linkType = process.platform === 'win32' ? 'junction' : 'dir';
    const linkTarget =
      process.platform === 'win32'
        ? canonicalPath
        : relative(dirname(destinationPath), canonicalPath);
    symlinkImpl(linkTarget, destinationPath, linkType);
    return {
      source: canonicalPath,
      destination: destinationPath,
      mode: process.platform === 'win32' ? 'junction' : 'symlink',
      dryRun: false,
    };
  } catch {
    removeExistingPath(destinationPath);
    cpSync(canonicalPath, destinationPath, { recursive: true });
    return {
      source: canonicalPath,
      destination: destinationPath,
      mode: 'copy-fallback',
      dryRun: false,
    };
  }
}

export function installSkills(rawOptions = {}) {
  const repoRoot = resolve(rawOptions.repoRoot ?? DEFAULT_REPO_ROOT);
  const scope = rawOptions.scope ?? 'project';
  if (!VALID_SCOPES.has(scope)) {
    throw new Error(`Invalid scope "${scope}"`);
  }

  const targetsInput = rawOptions.targets
    ? rawOptions.targets
    : rawOptions.target && rawOptions.target !== 'all'
      ? [rawOptions.target]
      : ['claude', 'codex', 'workbuddy', 'dsh'];

  for (const t of targetsInput) {
    if (!VALID_TARGETS.has(t) || t === 'all') {
      if (t !== 'all') throw new Error(`Invalid target "${t}"`);
    }
  }
  const targets = targetsInput.includes('all')
    ? ['claude', 'codex', 'workbuddy', 'dsh']
    : [...new Set(targetsInput)];

  const baseDir =
    scope === 'user'
      ? resolve(rawOptions.homeDir ?? homedir())
      : resolve(rawOptions.projectDir ?? process.cwd());
  const copy = Boolean(rawOptions.copy);
  const dryRun = Boolean(rawOptions.dryRun);
  const dshMirror = Boolean(rawOptions.dshMirror);
  const symlinkImpl = rawOptions.symlinkImpl ?? symlinkSync;

  const sourceSkillsRoot = resolve(repoRoot, 'skills');
  const skillNames = discoverSkills(sourceSkillsRoot);
  const canonicalRoot = resolve(baseDir, '.agents', 'skills');

  const canonical = [];
  for (const skill of skillNames) {
    const src = resolve(sourceSkillsRoot, skill);
    const dst = resolve(canonicalRoot, skill);
    if (!dryRun && src !== dst) {
      mkdirSync(canonicalRoot, { recursive: true });
      removeExistingPath(dst);
      cpSync(src, dst, { recursive: true });
    }
    canonical.push({
      skill,
      source: src,
      destination: dst,
      mode: src === dst ? 'in-place' : 'copy',
      dryRun,
    });
  }

  const targetResults = {};

  for (const target of targets) {
    if (target === 'codex' || (target === 'dsh' && !dshMirror)) {
      targetResults[target] = skillNames.map((skill) => ({
        skill,
        source: resolve(canonicalRoot, skill),
        destination: resolve(canonicalRoot, skill),
        mode: 'reuse',
        dryRun,
      }));
      continue;
    }

    const mirrorRoot =
      target === 'claude'
        ? resolve(baseDir, '.claude', 'skills')
        : target === 'workbuddy'
          ? scope === 'user'
            ? resolve(baseDir, '.workbuddy', 'skills')
            : resolve(baseDir, '.codebuddy', 'skills')
          : resolve(baseDir, '.dsh', 'skills');

    targetResults[target] = skillNames.map((skill) => ({
      skill,
      ...linkOrCopyDirectory(resolve(canonicalRoot, skill), resolve(mirrorRoot, skill), {
        copy,
        dryRun,
        symlinkImpl,
      }),
    }));
  }

  return {
    ok: true,
    scope,
    baseDir,
    targets,
    copy,
    dryRun,
    dshMirror,
    skills: skillNames,
    canonicalRoot,
    canonical,
    installed: targetResults,
  };
}

function formatHelp() {
  return [
    'Usage: node adapters/install.mjs [options]',
    '',
    'Options:',
    '  --target <claude|codex|workbuddy|dsh|all>  Target platform(s) (default: all)',
    '  --scope <project|user>                     Install scope (default: project)',
    '  --project-dir <path>                       Project directory for --scope project',
    '  --home-dir <path>                          Home directory for --scope user',
    '  --copy                                     Force copy instead of symlink/junction',
    '  --dsh-mirror                               Also mirror .dsh/skills/ for dsh target',
    '  --dry-run                                  Preview planned operations without writing',
    '  --json                                     Emit machine-readable JSON output',
    '  -h, --help                                 Show this help message',
  ].join('\n');
}

function formatHumanSummary(result) {
  const lines = [
    `Know-Fit Skills ${result.dryRun ? '(dry-run) ' : ''}installed`,
    `  scope: ${result.scope}`,
    `  baseDir: ${result.baseDir}`,
    `  canonical: ${result.canonicalRoot}`,
    `  skills: ${result.skills.join(', ')}`,
  ];
  for (const [target, items] of Object.entries(result.installed)) {
    for (const item of items) {
      lines.push(`  [${target}] ${item.skill}: ${item.destination} (${item.mode})`);
    }
  }
  return lines.join('\n');
}

const isMain =
  process.argv[1] && resolve(fileURLToPath(import.meta.url)) === resolve(process.argv[1]);

if (isMain) {
  try {
    const parsed = parseInstallArgs(process.argv.slice(2));
    if (parsed.help) {
      process.stdout.write(`${formatHelp()}\n`);
      process.exit(0);
    }
    const result = installSkills(parsed);
    if (parsed.json) {
      process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    } else {
      process.stdout.write(`${formatHumanSummary(result)}\n`);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`${JSON.stringify({ ok: false, error: message })}\n`);
    process.exit(1);
  }
}
