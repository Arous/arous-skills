import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const devloop = path.join(repoRoot, 'scripts', 'devloop.mjs');

async function makeSandbox({ failSkill = false } = {}) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'arous-devloop-'));
  const skills = ['alpha', 'beta'];
  const rows = [];

  for (const name of skills) {
    const skillDir = path.join(dir, 'skills', name);
    await fs.mkdir(path.join(skillDir, 'tests'), { recursive: true });
    rows.push(`| \`${name}\` | \`1.0.0\` | Synthetic ${name} |`);
    await fs.writeFile(
      path.join(skillDir, 'SKILL.md'),
      `---\nname: ${name}\nmetadata:\n  version: "1.0.0"\n---\n`,
    );
    await fs.writeFile(
      path.join(skillDir, 'README.md'),
      `# ${name}\n\nVersion: \`1.0.0\`\n\n| \`1.0.0\` | 2027-01-01 | init |\n`,
    );
    const body =
      failSkill && name === 'beta'
        ? "import assert from 'node:assert/strict';\nimport test from 'node:test';\ntest('boom', () => assert.equal(1, 2));\n"
        : "import assert from 'node:assert/strict';\nimport test from 'node:test';\ntest('ok', () => assert.equal(1, 1));\n";
    await fs.writeFile(path.join(skillDir, 'tests', `${name}.test.mjs`), body);
  }

  await fs.writeFile(path.join(dir, 'README.md'), `# Sandbox\n\n${rows.join('\n')}\n`);
  return dir;
}

function runDevloop(args) {
  return spawnSync(process.execPath, [devloop, ...args], { encoding: 'utf8' });
}

test('landing discovers all skills and discloses skipped full-only steps', async () => {
  const dir = await makeSandbox();
  try {
    const textRes = runDevloop(['--landing', '--root', dir]);
    assert.equal(textRes.status, 0, textRes.stdout + textRes.stderr);
    const lines = textRes.stdout
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    assert.equal(lines[lines.length - 1], 'SKIPPED (landing): skill-python-ui-tests, skillevaluator-tier1');

    const jsonRes = runDevloop(['--landing', '--root', dir, '--json']);
    assert.equal(jsonRes.status, 0, jsonRes.stderr);
    const payload = JSON.parse(jsonRes.stdout);
    assert.equal(payload.ok, true);
    assert.deepEqual(payload.discoveredSkills, ['alpha', 'beta']);
    assert.deepEqual(payload.skipped, ['skill-python-ui-tests', 'skillevaluator-tier1']);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('planted failing skill test exits 1', async () => {
  const dir = await makeSandbox({ failSkill: true });
  try {
    const res = runDevloop(['--landing', '--root', dir, '--json']);
    assert.equal(res.status, 1, res.stdout + res.stderr);
    const payload = JSON.parse(res.stdout);
    const nodeStep = payload.steps.find((step) => step.name === 'skill-node-tests');
    assert.equal(nodeStep.ok, false);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('invalid flag exits 2', () => {
  const res = runDevloop(['--bogus']);
  assert.equal(res.status, 2);
});
