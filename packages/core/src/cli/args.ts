import { existsSync, readFileSync } from 'node:fs';

export interface CliSuccess<T = unknown> {
  ok: true;
  data: T;
}

export interface CliFailure {
  ok: false;
  error: {
    code: string;
    message: string;
    hint: string;
  };
}

export type CliEnvelope<T = unknown> = CliSuccess<T> | CliFailure;

export class CliError extends Error {
  readonly code: string;
  readonly hint: string;

  constructor(code: string, message: string, hint: string) {
    super(message);
    this.name = 'CliError';
    this.code = code;
    this.hint = hint;
  }
}

export interface ParsedArgs {
  positionals: string[];
  flags: Record<string, string | boolean>;
}

const BOOLEAN_FLAGS = new Set(['help', 'h', 'version', 'v']);

export function parseArgs(argv: string[]): ParsedArgs {
  const positionals: string[] = [];
  const flags: Record<string, string | boolean> = {};

  for (let i = 0; i < argv.length; i++) {
    const token = argv[i]!;
    if (token === '--') {
      positionals.push(...argv.slice(i + 1));
      break;
    }
    if (token.startsWith('--')) {
      const eqIdx = token.indexOf('=');
      if (eqIdx !== -1) {
        const key = token.slice(2, eqIdx);
        const val = token.slice(eqIdx + 1);
        flags[key] = val;
        continue;
      }
      const key = token.slice(2);
      if (BOOLEAN_FLAGS.has(key)) {
        flags[key] = true;
        continue;
      }
      const next = argv[i + 1];
      if (next === undefined || (next.startsWith('--') && next.length > 2)) {
        throw new CliError(
          'MISSING_FLAG_VALUE',
          `Option --${key} requires a value`,
          `Provide a value after --${key}, e.g. --${key} <value>`,
        );
      }
      flags[key] = next;
      i += 1;
      continue;
    }
    if (token === '-h') {
      flags.help = true;
      continue;
    }
    if (token === '-v') {
      flags.version = true;
      continue;
    }
    positionals.push(token);
  }

  return { positionals, flags };
}

export function getStringFlag(flags: Record<string, string | boolean>, key: string): string | undefined {
  const value = flags[key];
  if (typeof value === 'string') return value;
  return undefined;
}

export function requireStringFlag(
  flags: Record<string, string | boolean>,
  key: string,
  hint: string,
): string {
  const value = getStringFlag(flags, key)?.trim();
  if (!value) {
    throw new CliError('MISSING_REQUIRED_OPTION', `Missing required option --${key}`, hint);
  }
  return value;
}

export function parseNumberFlag(
  flags: Record<string, string | boolean>,
  key: string,
  hint: string,
): number | undefined {
  const raw = getStringFlag(flags, key);
  if (raw === undefined) return undefined;
  const num = Number(raw);
  if (!Number.isFinite(num)) {
    throw new CliError('INVALID_NUMBER', `Option --${key} must be a valid number, got "${raw}"`, hint);
  }
  return num;
}

export function readJsonPayload(flags: Record<string, string | boolean>, hint: string): unknown {
  const rawJson = getStringFlag(flags, 'json');
  const filePath = getStringFlag(flags, 'file');

  if (rawJson !== undefined && filePath !== undefined) {
    throw new CliError(
      'CONFLICTING_OPTIONS',
      'Cannot specify both --json and --file at the same time',
      hint,
    );
  }

  let content: string;
  if (filePath !== undefined) {
    if (!existsSync(filePath)) {
      throw new CliError('FILE_NOT_FOUND', `Input file not found: ${filePath}`, hint);
    }
    content = readFileSync(filePath, 'utf8');
  } else if (rawJson !== undefined) {
    content = rawJson;
  } else {
    throw new CliError('MISSING_INPUT', 'Expected either --json or --file', hint);
  }

  try {
    return JSON.parse(content);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new CliError('INVALID_JSON', `Failed to parse JSON input: ${detail}`, hint);
  }
}
