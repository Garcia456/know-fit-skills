import { Buffer } from 'node:buffer';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath, URL } from 'node:url';

const require = createRequire(new URL('../packages/core/package.json', import.meta.url));
const { parse: parseYaml } = require('yaml');

export const ALLOWED_SKILL_FIELDS = new Set([
  'name',
  'description',
  'license',
  'compatibility',
  'metadata',
  'allowed-tools',
]);

export const ALLOWED_PLUGIN_TOP_KEYS = new Set([
  '$schema',
  'name',
  'version',
  'description',
  'author',
  'homepage',
  'repository',
  'license',
  'keywords',
  'extensions',
]);

export const EXPECTED_PLUGIN_SCHEMA = 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json';

export const EXPECTED_SKILL_NAME = 'know-fit';

export const EXPECTED_KNOW_FIT_REFERENCES = [
  'cli-commands.md',
  'data-format.md',
  'exercise-catalog.md',
  'guardrails.md',
  'muscle-weekly-targets.md',
  'review-template.md',
];

const KEBAB_NAME_RE = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;
const SEMVER_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
const ASSET_REF_RE = /(?:^|[\s(`"'])(?:\.\/|<skill_dir>\/)?((?:references|scripts)\/[A-Za-z0-9._/-]+)/g;

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readJsonFile(filePath, label, errors) {
  if (!existsSync(filePath)) {
    errors.push(`${label}: file not found (${filePath})`);
    return null;
  }
  try {
    return JSON.parse(readFileSync(filePath, 'utf8'));
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    errors.push(`${label}: invalid JSON (${detail})`);
    return null;
  }
}

function parseSkillMarkdown(content) {
  const normalized = content.replace(/\r\n/g, '\n');
  if (!normalized.startsWith('---\n')) {
    return { error: 'Missing YAML frontmatter opening delimiter (---)' };
  }
  const endMarker = '\n---';
  const closingIndex = normalized.indexOf(endMarker, 4);
  if (closingIndex === -1) {
    return { error: 'Missing YAML frontmatter closing delimiter (---)' };
  }
  const afterClosing = closingIndex + endMarker.length;
  const nextChar = normalized[afterClosing];
  if (nextChar !== undefined && nextChar !== '\n') {
    return { error: 'Invalid YAML frontmatter closing delimiter' };
  }
  const yamlSource = normalized.slice(4, closingIndex);
  const body = normalized.slice(afterClosing).replace(/^\n/, '');
  try {
    const data = parseYaml(yamlSource);
    return { data, body };
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return { error: `Invalid YAML frontmatter: ${detail}` };
  }
}

export function extractReferencedAssets(body) {
  const refs = new Set();
  for (const match of body.matchAll(ASSET_REF_RE)) {
    const raw = match[1];
    if (!raw) continue;
    const cleaned = raw.replace(/[),.;:!?`"']+$/, '');
    if (!cleaned || cleaned.includes('*') || cleaned.endsWith('/')) continue;
    refs.add(cleaned);
  }
  return [...refs].sort();
}

export function validateSkillSync(repoRoot) {
  const errors = [];
  const distFile = resolve(repoRoot, 'dist', 'knowfit.mjs');
  const target = resolve(repoRoot, 'skills', EXPECTED_SKILL_NAME, 'scripts', 'knowfit.mjs');
  const legacyReviewDir = resolve(repoRoot, 'skills', 'know-fit-review');

  if (existsSync(legacyReviewDir)) {
    errors.push(`Legacy skill directory must not exist: ${legacyReviewDir}`);
  }

  if (!existsSync(distFile)) {
    errors.push(`dist/knowfit.mjs not found; run "pnpm build" first`);
    return { ok: false, errors };
  }

  if (!existsSync(target)) {
    errors.push(`Missing synced CLI bundle: ${target}`);
    return { ok: false, errors };
  }

  const distBytes = readFileSync(distFile);
  const targetBytes = readFileSync(target);
  if (Buffer.compare(distBytes, targetBytes) !== 0) {
    errors.push(`CLI bundle out of sync with dist/knowfit.mjs: ${target}`);
  }

  return { ok: errors.length === 0, errors };
}

export function validateSkillDir(skillDir) {
  const errors = [];
  const dirName = basename(skillDir);
  const skillFile = resolve(skillDir, 'SKILL.md');

  if (!existsSync(skillFile)) {
    errors.push(`${dirName}: missing SKILL.md`);
    return { ok: false, errors, bodyLines: 0, referencedAssets: [] };
  }

  const content = readFileSync(skillFile, 'utf8');
  const parsed = parseSkillMarkdown(content);
  if (parsed.error) {
    errors.push(`${dirName}: ${parsed.error}`);
    return { ok: false, errors, bodyLines: 0, referencedAssets: [] };
  }

  const { data, body } = parsed;
  if (!isPlainObject(data)) {
    errors.push(`${dirName}: frontmatter must be a YAML mapping`);
    return { ok: false, errors, bodyLines: 0, referencedAssets: [] };
  }

  for (const key of Object.keys(data)) {
    if (!ALLOWED_SKILL_FIELDS.has(key)) {
      errors.push(`${dirName}: disallowed frontmatter field "${key}"`);
    }
  }

  if (typeof data.name !== 'string') {
    errors.push(`${dirName}: frontmatter "name" must be a string`);
  } else {
    if (data.name.length < 1 || data.name.length > 64) {
      errors.push(`${dirName}: frontmatter "name" must be 1-64 characters`);
    }
    if (!KEBAB_NAME_RE.test(data.name) || data.name.includes('--')) {
      errors.push(`${dirName}: frontmatter "name" must match lowercase [a-z0-9-] without leading/trailing/consecutive hyphens`);
    }
    if (data.name !== dirName) {
      errors.push(`${dirName}: frontmatter "name" ("${data.name}") must equal directory name ("${dirName}")`);
    }
  }

  if (typeof data.description !== 'string') {
    errors.push(`${dirName}: frontmatter "description" must be a string`);
  } else {
    const trimmed = data.description.trim();
    if (trimmed.length < 1 || data.description.length > 1024) {
      errors.push(`${dirName}: frontmatter "description" must be 1-1024 characters and non-empty`);
    }
  }

  if (data.license !== undefined && (typeof data.license !== 'string' || !data.license.trim())) {
    errors.push(`${dirName}: frontmatter "license" must be a non-empty string`);
  }

  if (
    data.compatibility !== undefined &&
    (typeof data.compatibility !== 'string' || !data.compatibility.trim() || data.compatibility.length > 500)
  ) {
    errors.push(`${dirName}: frontmatter "compatibility" must be a non-empty string up to 500 chars`);
  }

  if (data.metadata !== undefined) {
    if (!isPlainObject(data.metadata)) {
      errors.push(`${dirName}: frontmatter "metadata" must be a key-value map`);
    } else {
      for (const [k, v] of Object.entries(data.metadata)) {
        if (typeof v !== 'string' && typeof v !== 'number' && typeof v !== 'boolean') {
          errors.push(`${dirName}: frontmatter "metadata.${k}" must be a scalar value`);
        }
      }
    }
  }

  if (
    data['allowed-tools'] !== undefined &&
    (typeof data['allowed-tools'] !== 'string' || !data['allowed-tools'].trim())
  ) {
    errors.push(`${dirName}: frontmatter "allowed-tools" must be a non-empty string`);
  }

  const bodyLines = body.length === 0 ? 0 : body.split('\n').length;
  if (bodyLines >= 500) {
    errors.push(`${dirName}: SKILL.md body must be < 500 lines (got ${bodyLines})`);
  }

  const referencedAssets = extractReferencedAssets(body);
  for (const rel of referencedAssets) {
    const abs = resolve(skillDir, rel);
    if (!existsSync(abs) || !statSync(abs).isFile()) {
      errors.push(`${dirName}: referenced asset not found: ${rel}`);
    }
  }

  return { ok: errors.length === 0, errors, bodyLines, referencedAssets };
}

export function validateAllSkills(repoRoot) {
  const errors = [];
  const skillsRoot = resolve(repoRoot, 'skills');
  if (!existsSync(skillsRoot)) {
    errors.push('skills/ directory not found');
    return { ok: false, errors, skills: [] };
  }

  const entries = readdirSync(skillsRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

  if (entries.length === 0) {
    errors.push('skills/ directory contains no skill subdirectories');
    return { ok: false, errors, skills: [] };
  }

  if (entries.includes('know-fit-review')) {
    errors.push('skills/know-fit-review must not exist; review workflow is merged into skills/know-fit');
  }

  if (entries.length !== 1 || entries[0] !== EXPECTED_SKILL_NAME) {
    errors.push(
      `skills/ must contain exactly one skill directory ("${EXPECTED_SKILL_NAME}"), found: ${entries.join(', ')}`,
    );
  }

  const skills = [];
  for (const name of entries) {
    const res = validateSkillDir(resolve(skillsRoot, name));
    skills.push({ name, bodyLines: res.bodyLines, referencedAssets: res.referencedAssets });
    errors.push(...res.errors);
  }

  const knowFitSkill = skills.find((s) => s.name === EXPECTED_SKILL_NAME);
  const refsDir = resolve(skillsRoot, EXPECTED_SKILL_NAME, 'references');
  if (!existsSync(refsDir)) {
    errors.push(`${EXPECTED_SKILL_NAME}: missing references/ directory`);
  } else {
    const actualRefFiles = readdirSync(refsDir, { withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => entry.name)
      .sort();
    const expectedSet = new Set(EXPECTED_KNOW_FIT_REFERENCES);
    const actualSet = new Set(actualRefFiles);
    const referencedRefSet = new Set(
      (knowFitSkill?.referencedAssets ?? []).filter((asset) => asset.startsWith('references/')),
    );

    for (const fileName of EXPECTED_KNOW_FIT_REFERENCES) {
      if (!actualSet.has(fileName)) {
        errors.push(`${EXPECTED_SKILL_NAME}: missing expected reference file references/${fileName}`);
      }
      if (knowFitSkill && !referencedRefSet.has(`references/${fileName}`)) {
        errors.push(`${EXPECTED_SKILL_NAME}: SKILL.md must reference references/${fileName}`);
      }
    }
    for (const fileName of actualRefFiles) {
      if (!expectedSet.has(fileName)) {
        errors.push(`${EXPECTED_SKILL_NAME}: unexpected extra reference file references/${fileName}`);
      }
    }
  }

  const catalogFile = resolve(skillsRoot, 'know-fit', 'references', 'exercise-catalog.md');
  const seedFile = resolve(repoRoot, 'packages', 'core', 'src', 'seed', 'exercises.json');
  if (existsSync(catalogFile) && existsSync(seedFile)) {
    const catalogText = readFileSync(catalogFile, 'utf8');
    const seed = JSON.parse(readFileSync(seedFile, 'utf8'));
    for (const region of seed.muscle_regions ?? []) {
      if (!catalogText.includes(`\`${region.id}\``)) {
        errors.push(`exercise-catalog.md missing muscle region id "${region.id}"`);
      }
    }
    for (const ex of seed.exercises ?? []) {
      if (!catalogText.includes(`\`${ex.id}\``)) {
        errors.push(`exercise-catalog.md missing exercise id "${ex.id}"`);
      }
    }
  }

  return { ok: errors.length === 0, errors, skills };
}

export function validateRootPlugin(repoRoot) {
  const errors = [];
  const filePath = resolve(repoRoot, 'plugin.json');
  const data = readJsonFile(filePath, 'plugin.json', errors);
  if (!data) return { ok: false, errors };

  if (!isPlainObject(data)) {
    errors.push('plugin.json: root must be a JSON object');
    return { ok: false, errors };
  }

  for (const key of Object.keys(data)) {
    if (!ALLOWED_PLUGIN_TOP_KEYS.has(key)) {
      errors.push(`plugin.json: disallowed top-level key "${key}" (closed Agent Plugins 1.0.0 schema)`);
    }
  }

  if (data.$schema !== EXPECTED_PLUGIN_SCHEMA) {
    errors.push(`plugin.json: "$schema" must be "${EXPECTED_PLUGIN_SCHEMA}"`);
  }

  if (typeof data.name !== 'string' || !KEBAB_NAME_RE.test(data.name)) {
    errors.push('plugin.json: "name" must be a valid lowercase kebab-case string');
  }

  if (typeof data.version !== 'string' || !SEMVER_RE.test(data.version)) {
    errors.push('plugin.json: "version" must be a valid semver string');
  }

  if (typeof data.description !== 'string' || !data.description.trim()) {
    errors.push('plugin.json: "description" must be a non-empty string');
  }

  if (data.keywords !== undefined) {
    if (!Array.isArray(data.keywords) || !data.keywords.every((k) => typeof k === 'string' && k.trim())) {
      errors.push('plugin.json: "keywords" must be an array of non-empty strings');
    }
  }

  if (data.extensions !== undefined && !isPlainObject(data.extensions)) {
    errors.push('plugin.json: "extensions" must be an object');
  }

  return { ok: errors.length === 0, errors };
}

function validateMcpServersFile(filePath, label, expectedType, errors) {
  const data = readJsonFile(filePath, label, errors);
  if (!data) return;
  if (!isPlainObject(data) || !isPlainObject(data.mcpServers)) {
    errors.push(`${label}: must contain an "mcpServers" object`);
    return;
  }
  const serverEntries = Object.entries(data.mcpServers);
  if (serverEntries.length === 0) {
    errors.push(`${label}: "mcpServers" must define at least one server`);
    return;
  }
  for (const [serverName, cfg] of serverEntries) {
    if (!isPlainObject(cfg)) {
      errors.push(`${label}: mcpServers.${serverName} must be an object`);
      continue;
    }
    if (cfg.type !== expectedType) {
      errors.push(`${label}: mcpServers.${serverName}.type must be "${expectedType}"`);
    }
    if (typeof cfg.url !== 'string' || !cfg.url.trim()) {
      errors.push(`${label}: mcpServers.${serverName}.url must be a non-empty string`);
    }
    if (cfg.headers !== undefined) {
      if (!isPlainObject(cfg.headers) || !Object.values(cfg.headers).every((v) => typeof v === 'string')) {
        errors.push(`${label}: mcpServers.${serverName}.headers must be a map of strings`);
      }
    }
  }
}

function validatePathRefs(baseDir, refValue, fieldLabel, errors) {
  const paths = typeof refValue === 'string' ? [refValue] : Array.isArray(refValue) ? refValue : null;
  if (!paths || paths.length === 0 || !paths.every((p) => typeof p === 'string' && p.trim())) {
    errors.push(`${fieldLabel}: must be a non-empty path string or array of path strings`);
    return;
  }
  for (const p of paths) {
    const abs = resolve(baseDir, p);
    if (!existsSync(abs)) {
      errors.push(`${fieldLabel}: referenced path does not exist (${p})`);
    }
  }
}

export function validateManifests(repoRoot) {
  const errors = [];

  validateMcpServersFile(resolve(repoRoot, 'mcp.json'), 'mcp.json', 'streamable-http', errors);
  validateMcpServersFile(resolve(repoRoot, '.mcp.json'), '.mcp.json', 'http', errors);

  const claudePluginPath = resolve(repoRoot, '.claude-plugin', 'plugin.json');
  const claudePlugin = readJsonFile(claudePluginPath, '.claude-plugin/plugin.json', errors);
  if (claudePlugin) {
    if (!isPlainObject(claudePlugin)) {
      errors.push('.claude-plugin/plugin.json: root must be a JSON object');
    } else {
      if (typeof claudePlugin.name !== 'string' || !claudePlugin.name.trim()) {
        errors.push('.claude-plugin/plugin.json: "name" must be a non-empty string');
      }
      if (typeof claudePlugin.version !== 'string' || !SEMVER_RE.test(claudePlugin.version)) {
        errors.push('.claude-plugin/plugin.json: "version" must be a valid semver string');
      }
      if (typeof claudePlugin.description !== 'string' || !claudePlugin.description.trim()) {
        errors.push('.claude-plugin/plugin.json: "description" must be a non-empty string');
      }
      if (claudePlugin.skills === undefined) {
        errors.push('.claude-plugin/plugin.json: "skills" is required');
      } else {
        validatePathRefs(repoRoot, claudePlugin.skills, '.claude-plugin/plugin.json skills', errors);
      }
      if (typeof claudePlugin.mcpServers === 'string') {
        validatePathRefs(repoRoot, claudePlugin.mcpServers, '.claude-plugin/plugin.json mcpServers', errors);
      } else if (!isPlainObject(claudePlugin.mcpServers)) {
        errors.push('.claude-plugin/plugin.json: "mcpServers" must be a file path or object');
      }
      if (!isPlainObject(claudePlugin.userConfig)) {
        errors.push('.claude-plugin/plugin.json: "userConfig" must be an object');
      } else {
        const validUserConfigTypes = new Set(['string', 'number', 'boolean', 'directory', 'file']);
        for (const requiredKey of ['KNOWFIT_MCP_URL', 'KNOWFIT_MCP_TOKEN', 'KNOWFIT_DATA_DIR']) {
          const item = claudePlugin.userConfig[requiredKey];
          if (
            !isPlainObject(item) ||
            typeof item.type !== 'string' ||
            !validUserConfigTypes.has(item.type) ||
            typeof item.title !== 'string' ||
            typeof item.description !== 'string'
          ) {
            errors.push(`.claude-plugin/plugin.json: userConfig.${requiredKey} must define valid type, title, and description`);
          }
        }
      }
    }
  }

  const claudeMarketPath = resolve(repoRoot, '.claude-plugin', 'marketplace.json');
  const claudeMarket = readJsonFile(claudeMarketPath, '.claude-plugin/marketplace.json', errors);
  if (claudeMarket) {
    if (!isPlainObject(claudeMarket)) {
      errors.push('.claude-plugin/marketplace.json: root must be a JSON object');
    } else {
      if (typeof claudeMarket.name !== 'string' || !claudeMarket.name.trim()) {
        errors.push('.claude-plugin/marketplace.json: "name" must be a non-empty string');
      }
      if (!isPlainObject(claudeMarket.owner) || typeof claudeMarket.owner.name !== 'string') {
        errors.push('.claude-plugin/marketplace.json: "owner.name" must be a string');
      }
      if (!Array.isArray(claudeMarket.plugins) || claudeMarket.plugins.length === 0) {
        errors.push('.claude-plugin/marketplace.json: "plugins" must be a non-empty array');
      } else {
        for (const [idx, entry] of claudeMarket.plugins.entries()) {
          if (!isPlainObject(entry)) {
            errors.push(`.claude-plugin/marketplace.json: plugins[${idx}] must be an object`);
            continue;
          }
          if (typeof entry.name !== 'string' || !entry.name.trim()) {
            errors.push(`.claude-plugin/marketplace.json: plugins[${idx}].name must be a non-empty string`);
          }
          if (typeof entry.source !== 'string' || !entry.source.trim()) {
            errors.push(`.claude-plugin/marketplace.json: plugins[${idx}].source must be a non-empty string`);
          } else {
            const abs = resolve(repoRoot, entry.source);
            if (!existsSync(abs) || !existsSync(resolve(abs, '.claude-plugin', 'plugin.json'))) {
              errors.push(`.claude-plugin/marketplace.json: plugins[${idx}].source "${entry.source}" does not point to a valid Claude plugin root`);
            }
          }
        }
      }
    }
  }

  const codexMarketPath = resolve(repoRoot, '.agents', 'plugins', 'marketplace.json');
  const codexMarket = readJsonFile(codexMarketPath, '.agents/plugins/marketplace.json', errors);
  if (codexMarket) {
    if (!isPlainObject(codexMarket)) {
      errors.push('.agents/plugins/marketplace.json: root must be a JSON object');
    } else {
      if (typeof codexMarket.name !== 'string' || !codexMarket.name.trim()) {
        errors.push('.agents/plugins/marketplace.json: "name" must be a non-empty string');
      }
      if (!Array.isArray(codexMarket.plugins) || codexMarket.plugins.length === 0) {
        errors.push('.agents/plugins/marketplace.json: "plugins" must be a non-empty array');
      } else {
        for (const [idx, entry] of codexMarket.plugins.entries()) {
          if (!isPlainObject(entry) || typeof entry.name !== 'string' || !entry.name.trim()) {
            errors.push(`.agents/plugins/marketplace.json: plugins[${idx}].name must be a non-empty string`);
            continue;
          }
          const sourcePath =
            typeof entry.source === 'string'
              ? entry.source
              : isPlainObject(entry.source) && typeof entry.source.path === 'string'
                ? entry.source.path
                : null;
          if (!sourcePath) {
            errors.push(`.agents/plugins/marketplace.json: plugins[${idx}].source must specify a path`);
          } else if (!existsSync(resolve(repoRoot, sourcePath))) {
            errors.push(`.agents/plugins/marketplace.json: plugins[${idx}].source path does not exist (${sourcePath})`);
          }
        }
      }
    }
  }

  const wbPluginPath = resolve(repoRoot, 'adapters', 'workbuddy', '.workbuddy-plugin', 'plugin.json');
  const wbPlugin = readJsonFile(wbPluginPath, 'adapters/workbuddy/.workbuddy-plugin/plugin.json', errors);
  if (wbPlugin) {
    const wbRoot = dirname(dirname(wbPluginPath));
    if (!isPlainObject(wbPlugin)) {
      errors.push('adapters/workbuddy/.workbuddy-plugin/plugin.json: root must be a JSON object');
    } else {
      if (typeof wbPlugin.name !== 'string' || !wbPlugin.name.trim()) {
        errors.push('adapters/workbuddy/.workbuddy-plugin/plugin.json: "name" must be a non-empty string');
      }
      if (typeof wbPlugin.version !== 'string' || !SEMVER_RE.test(wbPlugin.version)) {
        errors.push('adapters/workbuddy/.workbuddy-plugin/plugin.json: "version" must be a valid semver string');
      }
      if (typeof wbPlugin.description !== 'string' || !wbPlugin.description.trim()) {
        errors.push('adapters/workbuddy/.workbuddy-plugin/plugin.json: "description" must be a non-empty string');
      }
      if (wbPlugin.skills !== undefined) {
        validatePathRefs(wbRoot, wbPlugin.skills, 'adapters/workbuddy/.workbuddy-plugin/plugin.json skills', errors);
      }
      if (typeof wbPlugin.mcpServers === 'string') {
        validatePathRefs(wbRoot, wbPlugin.mcpServers, 'adapters/workbuddy/.workbuddy-plugin/plugin.json mcpServers', errors);
      }
    }
  }

  return { ok: errors.length === 0, errors };
}

export function validateDshPlugin(repoRoot) {
  const errors = [];
  const pkgDir = resolve(repoRoot, 'packages', 'dsh-plugin');
  const pkgPath = resolve(pkgDir, 'package.json');
  const pkg = readJsonFile(pkgPath, 'packages/dsh-plugin/package.json', errors);

  if (pkg) {
    if (!isPlainObject(pkg)) {
      errors.push('packages/dsh-plugin/package.json: root must be a JSON object');
    } else {
      if (pkg.name !== '@know-fit/dsh-plugin') {
        errors.push('packages/dsh-plugin/package.json: "name" must be "@know-fit/dsh-plugin"');
      }
      if (typeof pkg.version !== 'string' || !SEMVER_RE.test(pkg.version)) {
        errors.push('packages/dsh-plugin/package.json: "version" must be a valid semver string');
      }
      if (!isPlainObject(pkg.engines) || typeof pkg.engines.dsh !== 'string' || !pkg.engines.dsh.trim()) {
        errors.push('packages/dsh-plugin/package.json: "engines.dsh" must be a non-empty SemVer range');
      }
      if (!isPlainObject(pkg.dsh)) {
        errors.push('packages/dsh-plugin/package.json: "dsh" manifest object is required');
      } else {
        if (
          !isPlainObject(pkg.dsh.bundle) ||
          (typeof pkg.dsh.bundle.patch !== 'string' && !Array.isArray(pkg.dsh.bundle.patch))
        ) {
          errors.push('packages/dsh-plugin/package.json: "dsh.bundle.patch" is required');
        } else {
          validatePathRefs(pkgDir, pkg.dsh.bundle.patch, 'packages/dsh-plugin/package.json dsh.bundle.patch', errors);
        }
        if (!isPlainObject(pkg.dsh.client) || pkg.dsh.client.platform !== 'web') {
          errors.push('packages/dsh-plugin/package.json: "dsh.client.platform" must be "web"');
        }
      }
      if (!isPlainObject(pkg.exports)) {
        errors.push('packages/dsh-plugin/package.json: "exports" is required');
      } else {
        const mainExport = pkg.exports['.'];
        const clientExport = pkg.exports['./client'];
        const mainTarget =
          typeof mainExport === 'string'
            ? mainExport
            : isPlainObject(mainExport)
              ? mainExport.import ?? mainExport.default
              : null;
        const clientTarget =
          typeof clientExport === 'string'
            ? clientExport
            : isPlainObject(clientExport)
              ? clientExport.default ?? clientExport.import
              : null;
        if (typeof mainTarget !== 'string' || !existsSync(resolve(pkgDir, mainTarget))) {
          errors.push('packages/dsh-plugin/package.json: exports["."] built artifact missing; run "pnpm build"');
        }
        if (typeof clientTarget !== 'string' || !existsSync(resolve(pkgDir, clientTarget))) {
          errors.push('packages/dsh-plugin/package.json: exports["./client"] built artifact missing; run "pnpm build"');
        } else {
          const clientText = readFileSync(resolve(pkgDir, clientTarget), 'utf8');
          if (!clientText.includes('window.__ModuleLoader__.load(') || !clientText.includes('@know-fit/dsh-plugin')) {
            errors.push('packages/dsh-plugin: client bundle missing DSH __ModuleLoader__ registration envelope');
          }
        }
      }
    }
  }

  const patchPath = resolve(pkgDir, 'cordis.patch.yml');
  if (!existsSync(patchPath)) {
    errors.push(`packages/dsh-plugin/cordis.patch.yml: file not found (${patchPath})`);
  } else {
    try {
      const rawPatch = readFileSync(patchPath, 'utf8');
      const parsedPatch = parseYaml(rawPatch, {
        customTags: [
          {
            tag: 'tag:yaml.org,2002:js',
            resolve: (str) => str,
          },
        ],
      });
      if (!Array.isArray(parsedPatch) || parsedPatch.length === 0) {
        errors.push('packages/dsh-plugin/cordis.patch.yml: must be a non-empty YAML array');
      } else {
        const insertedRows = parsedPatch.flatMap((entry) =>
          isPlainObject(entry) && Array.isArray(entry.insert) ? entry.insert : [],
        );
        const hasHostRow = insertedRows.some(
          (row) => isPlainObject(row) && row.name === '@know-fit/dsh-plugin',
        );
        if (!hasHostRow) {
          errors.push('packages/dsh-plugin/cordis.patch.yml: must insert a "@know-fit/dsh-plugin" row');
        }
        const mcpRow = insertedRows.find(
          (row) => isPlainObject(row) && row.name === '@deepseek-ai/dsh-mcp-client',
        );
        if (!mcpRow) {
          errors.push('packages/dsh-plugin/cordis.patch.yml: must include an optional "@deepseek-ai/dsh-mcp-client" row');
        } else {
          if (!isPlainObject(mcpRow.config) || mcpRow.config.transport !== 'streamable-http') {
            errors.push('packages/dsh-plugin/cordis.patch.yml: mcp row must configure transport "streamable-http"');
          }
          if (mcpRow.disabled === undefined) {
            errors.push('packages/dsh-plugin/cordis.patch.yml: mcp row must define a "disabled" guard when KNOWFIT_MCP_URL is unset');
          }
        }
      }
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      errors.push(`packages/dsh-plugin/cordis.patch.yml: invalid YAML (${detail})`);
    }
  }

  const indexPath = resolve(repoRoot, 'adapters', 'dsh', 'plugin-index.json');
  const indexData = readJsonFile(indexPath, 'adapters/dsh/plugin-index.json', errors);
  if (indexData) {
    if (!isPlainObject(indexData)) {
      errors.push('adapters/dsh/plugin-index.json: root must be a JSON object');
    } else {
      if (indexData.format !== 1) {
        errors.push('adapters/dsh/plugin-index.json: "format" must be 1');
      }
      if (!isPlainObject(indexData.title) || typeof indexData.title.en !== 'string' || !indexData.title.en.trim()) {
        errors.push('adapters/dsh/plugin-index.json: "title.en" must be a non-empty string');
      }
      if (!Array.isArray(indexData.plugins) || indexData.plugins.length === 0) {
        errors.push('adapters/dsh/plugin-index.json: "plugins" must be a non-empty array');
      } else {
        const entry = indexData.plugins.find((p) => isPlainObject(p) && p.name === '@know-fit/dsh-plugin');
        if (!entry) {
          errors.push('adapters/dsh/plugin-index.json: must list "@know-fit/dsh-plugin"');
        } else {
          if (!Array.isArray(entry.versions) || entry.versions.length === 0) {
            errors.push('adapters/dsh/plugin-index.json: "@know-fit/dsh-plugin" must declare at least one version');
          } else {
            for (const [idx, ver] of entry.versions.entries()) {
              if (!isPlainObject(ver) || typeof ver.version !== 'string' || !SEMVER_RE.test(ver.version)) {
                errors.push(`adapters/dsh/plugin-index.json: versions[${idx}].version must be valid semver`);
              }
              if (
                !isPlainObject(ver) ||
                typeof ver.publishTimestamp !== 'number' ||
                !Number.isInteger(ver.publishTimestamp) ||
                ver.publishTimestamp < 0
              ) {
                errors.push(`adapters/dsh/plugin-index.json: versions[${idx}].publishTimestamp must be a non-negative integer`);
              }
              if (
                !isPlainObject(ver) ||
                !isPlainObject(ver.source) ||
                (ver.source.type !== 'npm' && ver.source.type !== 'git')
              ) {
                errors.push(`adapters/dsh/plugin-index.json: versions[${idx}].source.type must be "npm" or "git"`);
              }
            }
          }
        }
      }
    }
  }

  return { ok: errors.length === 0, errors };
}

export function verifyRepository(repoRoot) {
  const sync = validateSkillSync(repoRoot);
  const skills = validateAllSkills(repoRoot);
  const rootPlugin = validateRootPlugin(repoRoot);
  const manifests = validateManifests(repoRoot);
  const dshPlugin = validateDshPlugin(repoRoot);
  const errors = [
    ...sync.errors,
    ...skills.errors,
    ...rootPlugin.errors,
    ...manifests.errors,
    ...dshPlugin.errors,
  ];

  return {
    ok: errors.length === 0,
    errors,
    checks: {
      sync: sync.ok,
      skills: skills.ok,
      rootPlugin: rootPlugin.ok,
      manifests: manifests.ok,
      dshPlugin: dshPlugin.ok,
    },
    skills: skills.skills,
  };
}

const isMain =
  process.argv[1] && resolve(fileURLToPath(import.meta.url)) === resolve(process.argv[1]);

if (isMain) {
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const result = verifyRepository(repoRoot);
  if (!result.ok) {
    process.stderr.write(`${JSON.stringify(result, null, 2)}\n`);
    process.exit(1);
  }
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
}
