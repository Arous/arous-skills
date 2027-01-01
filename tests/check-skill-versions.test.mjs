import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const checker = path.join(repoRoot, 'scripts', 'check-skill-versions.mjs');

async function makeSandbox(options = {}) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'arous-skill-versions-'));
  const skillDir = path.join(dir, 'skills', 'demo-skill');
  await fs.mkdir(skillDir, { recursive: true });

  const skillName = options.skillName ?? 'demo-skill';
  const skillVersion = options.skillVersion ?? '1.0.0';
  const rootVersion = options.rootVersion ?? skillVersion;
  const includeHistory = options.includeHistory ?? true;

  await fs.writeFile(
    path.join(dir, 'README.md'),
    `# Sandbox\n\n| \`demo-skill\` | \`${rootVersion}\` | Demo |\n`,
  );
  await fs.writeFile(
    path.join(skillDir, 'SKILL.md'),
    `---\nname: ${skillName}\nmetadata:\n  version: "${skillVersion}"\n---\n\n# Demo\n`,
  );
  const historyRow = includeHistory ? `| \`${skillVersion}\` | 2027-01-01 | init |\n` : '';
  await fs.writeFile(
    path.join(skillDir, 'README.md'),
    `# demo-skill\n\nVersion: \`${skillVersion}\`\n\n## Version History\n\n| Version | Date | Summary |\n|---|---|---|\n${historyRow}`,
  );
  return dir;
}

function runChecker(args) {
  return spawnSync(process.execPath, [checker, ...args], { encoding: 'utf8' });
}

test('live repository passes skill version check', () => {
  const res = runChecker(['--root', repoRoot]);
  assert.equal(res.status, 0, res.stderr || res.stdout);
  assert.match(res.stdout, /PASS skill versions verified/);
});

test('planted fault: drifted version in root README exits 1', async () => {
  const dir = await makeSandbox({ rootVersion: '9.9.9' });
  try {
    const res = runChecker(['--root', dir]);
    assert.equal(res.status, 1, res.stdout + res.stderr);
    assert.match(res.stderr, /README\.md: missing matching row/);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('planted fault: missing Version History row exits 1', async () => {
  const dir = await makeSandbox({ includeHistory: false });
  try {
    const res = runChecker(['--root', dir]);
    assert.equal(res.status, 1, res.stdout + res.stderr);
    assert.match(res.stderr, /missing changelog entry/);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('planted fault: SKILL.md name mismatch exits 1', async () => {
  const dir = await makeSandbox({ skillName: 'wrong-name' });
  try {
    const res = runChecker(['--root', dir]);
    assert.equal(res.status, 1, res.stdout + res.stderr);
    assert.match(res.stderr, /does not match directory/);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
