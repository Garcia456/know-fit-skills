import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import {
  EXPECTED_KNOW_FIT_REFERENCES,
  validateAllSkills,
  validateDshPlugin,
  validateManifests,
  validateRootPlugin,
  validateSkillDir,
  validateSkillSync,
  verifyRepository,
} from '../scripts/verify-repo.mjs';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const tempDirs: string[] = [];

function createTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe('repository verification validators', () => {
  it('passes full verification against the live repository and enforces strict body line budgets', () => {
    const result = verifyRepository(REPO_ROOT);
    expect(result.errors).toEqual([]);
    expect(result.ok).toBe(true);
    expect(result.checks).toEqual({
      sync: true,
      skills: true,
      rootPlugin: true,
      manifests: true,
      dshPlugin: true,
    });

    expect(result.skills).toHaveLength(1);
    const knowFit = result.skills.find((s: { name: string }) => s.name === 'know-fit');
    expect(knowFit).toBeDefined();
    expect(knowFit!.bodyLines).toBeLessThan(200);
    for (const ref of EXPECTED_KNOW_FIT_REFERENCES) {
      expect(knowFit!.referencedAssets).toContain(`references/${ref}`);
    }
    expect(knowFit!.referencedAssets).toContain('scripts/knowfit.mjs');
  });

  it('rejects skill frontmatter with disallowed fields, mismatched names, long bodies, or broken asset links', () => {
    const root = createTempDir('knowfit-skill-neg-');

    const badFieldsDir = join(root, 'bad-fields');
    mkdirSync(badFieldsDir, { recursive: true });
    writeFileSync(
      join(badFieldsDir, 'SKILL.md'),
      [
        '---',
        'name: bad-fields',
        'description: Valid description.',
        'triggers:',
        '  - invalid',
        '---',
        '',
        '# Body',
      ].join('\n'),
    );
    const badFieldsRes = validateSkillDir(badFieldsDir);
    expect(badFieldsRes.ok).toBe(false);
    expect(badFieldsRes.errors.some((e: string) => e.includes('disallowed frontmatter field "triggers"'))).toBe(true);

    const badNameDir = join(root, 'good-folder');
    mkdirSync(badNameDir, { recursive: true });
    writeFileSync(
      join(badNameDir, 'SKILL.md'),
      [
        '---',
        'name: Bad_Name',
        'description: Valid description.',
        '---',
        '',
        '# Body',
        'See `references/missing.md` and `scripts/missing.mjs`.',
      ].join('\n'),
    );
    const badNameRes = validateSkillDir(badNameDir);
    expect(badNameRes.ok).toBe(false);
    expect(badNameRes.errors.some((e: string) => e.includes('must equal directory name'))).toBe(true);
    expect(badNameRes.errors.some((e: string) => e.includes('references/missing.md'))).toBe(true);
    expect(badNameRes.errors.some((e: string) => e.includes('scripts/missing.mjs'))).toBe(true);

    const longBodyDir = join(root, 'long-body');
    mkdirSync(longBodyDir, { recursive: true });
    const lines = Array.from({ length: 505 }, (_, i) => `line ${i + 1}`).join('\n');
    writeFileSync(
      join(longBodyDir, 'SKILL.md'),
      `---\nname: long-body\ndescription: Valid description.\n---\n${lines}\n`,
    );
    const longBodyRes = validateSkillDir(longBodyDir);
    expect(longBodyRes.ok).toBe(false);
    expect(longBodyRes.errors.some((e: string) => e.includes('< 500 lines'))).toBe(true);
  });

  it('rejects root plugin.json with disallowed top-level keys outside Agent Plugins 1.0.0 closed schema', () => {
    const root = createTempDir('knowfit-plugin-neg-');
    writeFileSync(
      join(root, 'plugin.json'),
      JSON.stringify({
        $schema: 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json',
        name: 'know-fit',
        version: '0.1.0',
        description: 'Test plugin',
        skills: './skills/',
        hooks: './hooks.json',
        commands: './commands/',
      }),
    );

    const res = validateRootPlugin(root);
    expect(res.ok).toBe(false);
    expect(res.errors.some((e: string) => e.includes('"skills"'))).toBe(true);
    expect(res.errors.some((e: string) => e.includes('"hooks"'))).toBe(true);
    expect(res.errors.some((e: string) => e.includes('"commands"'))).toBe(true);
  });

  it('detects bundle drift and legacy know-fit-review directory in validateSkillSync', () => {
    const root = createTempDir('knowfit-sync-neg-');
    mkdirSync(join(root, 'dist'), { recursive: true });
    mkdirSync(join(root, 'skills', 'know-fit', 'scripts'), { recursive: true });
    mkdirSync(join(root, 'skills', 'know-fit-review', 'scripts'), { recursive: true });

    writeFileSync(join(root, 'dist', 'knowfit.mjs'), 'console.log("v2");\n');
    writeFileSync(join(root, 'skills', 'know-fit', 'scripts', 'knowfit.mjs'), 'console.log("v1");\n');
    writeFileSync(join(root, 'skills', 'know-fit-review', 'scripts', 'knowfit.mjs'), 'console.log("v2");\n');

    const res = validateSkillSync(root);
    expect(res.ok).toBe(false);
    expect(res.errors.some((e: string) => e.includes('know-fit-review'))).toBe(true);
    expect(res.errors.some((e: string) => e.includes('out of sync'))).toBe(true);
  });

  it('rejects extra legacy skill directories or missing/extra reference files in validateAllSkills', () => {
    const root = createTempDir('knowfit-single-skill-neg-');
    cpSync(join(REPO_ROOT, 'skills'), join(root, 'skills'), { recursive: true });
    mkdirSync(join(root, 'skills', 'know-fit-review'), { recursive: true });
    writeFileSync(
      join(root, 'skills', 'know-fit-review', 'SKILL.md'),
      '---\nname: know-fit-review\ndescription: legacy\n---\n\n# Legacy\n',
    );
    rmSync(join(root, 'skills', 'know-fit', 'references', 'review-template.md'));
    writeFileSync(join(root, 'skills', 'know-fit', 'references', 'orphan.md'), '# orphan\n');

    const res = validateAllSkills(root);
    expect(res.ok).toBe(false);
    expect(res.errors.some((e: string) => e.includes('skills/know-fit-review must not exist'))).toBe(true);
    expect(res.errors.some((e: string) => e.includes('review-template.md'))).toBe(true);
    expect(res.errors.some((e: string) => e.includes('orphan.md'))).toBe(true);
  });

  it('detects invalid MCP transport types and broken path references across platform manifests', () => {
    const root = createTempDir('knowfit-manifest-neg-');
    mkdirSync(join(root, '.claude-plugin'), { recursive: true });
    mkdirSync(join(root, '.agents', 'plugins'), { recursive: true });
    mkdirSync(join(root, 'adapters', 'workbuddy', '.workbuddy-plugin'), { recursive: true });

    writeFileSync(
      join(root, 'mcp.json'),
      JSON.stringify({
        mcpServers: {
          kb: { type: 'http', url: '${KNOWFIT_MCP_URL}' },
        },
      }),
    );
    writeFileSync(
      join(root, '.mcp.json'),
      JSON.stringify({
        mcpServers: {
          kb: { type: 'streamable-http', url: '${KNOWFIT_MCP_URL}' },
        },
      }),
    );
    writeFileSync(
      join(root, '.claude-plugin', 'plugin.json'),
      JSON.stringify({
        name: 'know-fit',
        version: '0.1.0',
        description: 'test',
        skills: './missing-skills/',
        mcpServers: './missing-mcp.json',
        userConfig: {},
      }),
    );
    writeFileSync(
      join(root, '.claude-plugin', 'marketplace.json'),
      JSON.stringify({
        name: 'market',
        owner: { name: 'owner' },
        plugins: [{ name: 'know-fit', source: './non-existent' }],
      }),
    );
    writeFileSync(
      join(root, '.agents', 'plugins', 'marketplace.json'),
      JSON.stringify({
        name: 'codex-market',
        plugins: [{ name: 'know-fit', source: { source: 'local', path: './missing-dir' } }],
      }),
    );
    writeFileSync(
      join(root, 'adapters', 'workbuddy', '.workbuddy-plugin', 'plugin.json'),
      JSON.stringify({
        name: 'know-fit',
        version: '0.1.0',
        description: 'wb',
        skills: '../../missing-skills/',
      }),
    );

    const res = validateManifests(root);
    expect(res.ok).toBe(false);
    expect(res.errors.some((e: string) => e.includes('mcp.json'))).toBe(true);
    expect(res.errors.some((e: string) => e.includes('.mcp.json'))).toBe(true);
    expect(res.errors.some((e: string) => e.includes('.claude-plugin/plugin.json'))).toBe(true);
    expect(res.errors.some((e: string) => e.includes('.claude-plugin/marketplace.json'))).toBe(true);
    expect(res.errors.some((e: string) => e.includes('.agents/plugins/marketplace.json'))).toBe(true);
    expect(res.errors.some((e: string) => e.includes('adapters/workbuddy/.workbuddy-plugin/plugin.json'))).toBe(true);
  });

  it('verifies exercise-catalog.md stays in sync with exercises.json', () => {
    const root = createTempDir('knowfit-catalog-neg-');
    cpSync(join(REPO_ROOT, 'skills'), join(root, 'skills'), { recursive: true });
    mkdirSync(join(root, 'packages', 'core', 'src', 'seed'), { recursive: true });
    cpSync(
      join(REPO_ROOT, 'packages', 'core', 'src', 'seed', 'exercises.json'),
      join(root, 'packages', 'core', 'src', 'seed', 'exercises.json'),
    );
    writeFileSync(join(root, 'skills', 'know-fit', 'references', 'exercise-catalog.md'), '# incomplete\n');

    const res = validateAllSkills(root);
    expect(res.ok).toBe(false);
    expect(res.errors.some((e: string) => e.includes('exercise-catalog.md missing'))).toBe(true);
  });

  it('rejects malformed DSH plugin manifest, cordis.patch.yml, client bundle, or plugin-index.json', () => {
    const root = createTempDir('knowfit-dsh-neg-');
    mkdirSync(join(root, 'packages', 'dsh-plugin', 'dist'), { recursive: true });
    mkdirSync(join(root, 'adapters', 'dsh'), { recursive: true });

    writeFileSync(
      join(root, 'packages', 'dsh-plugin', 'package.json'),
      JSON.stringify({
        name: 'wrong-name',
        version: 'invalid',
        dsh: { bundle: { patch: './missing.yml' }, client: { platform: 'desktop' } },
        exports: { '.': './dist/missing.js', './client': './dist/client.js' },
      }),
    );
    writeFileSync(join(root, 'packages', 'dsh-plugin', 'dist', 'client.js'), 'console.log("plain");');
    writeFileSync(join(root, 'packages', 'dsh-plugin', 'cordis.patch.yml'), '- insert:\n    - id: other\n      name: other\n');
    writeFileSync(join(root, 'adapters', 'dsh', 'plugin-index.json'), JSON.stringify({ format: 2, plugins: [] }));

    const res = validateDshPlugin(root);
    expect(res.ok).toBe(false);
    expect(res.errors.some((e: string) => e.includes('dsh.client.platform'))).toBe(true);
    expect(res.errors.some((e: string) => e.includes('__ModuleLoader__'))).toBe(true);
    expect(res.errors.some((e: string) => e.includes('cordis.patch.yml'))).toBe(true);
    expect(res.errors.some((e: string) => e.includes('plugin-index.json'))).toBe(true);
  });
});
