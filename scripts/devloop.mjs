#!/usr/bin/env node
import * as fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const defaultRoot = path.resolve(scriptDir, '..');
const LANDING_SKIPPED = ['skill-python-ui-tests', 'skillevaluator-tier1'];

function parseArgs(argv) {
  let mode = 'full';
  let modeSeen = false;
  let root = defaultRoot;
  let json = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--landing' || arg === '--full') {
      const next = arg === '--landing' ? 'landing' : 'full';
      if (modeSeen && mode !== next) {
        throw Object.assign(new Error('Cannot specify both --landing and --full'), { exitCode: 2 });
      }
      mode = next;
      modeSeen = true;
    } else if (arg === '--json') {
      json = true;
    } else if (arg === '--root') {
      const value = argv[i + 1];
      if (!value || value.startsWith('-')) {
        throw Object.assign(new Error('Missing value for --root'), { exitCode: 2 });
      }
      root = path.resolve(value);
      i += 1;
    } else if (arg.startsWith('--root=')) {
      const value = arg.slice('--root='.length);
      if (!value) {
        throw Object.assign(new Error('Missing value for --root'), { exitCode: 2 });
      }
      root = path.resolve(value);
    } else {
      throw Object.assign(new Error(`Unknown option: ${arg}`), { exitCode: 2 });
    }
  }
  return { mode, root, json };
}

async function exists(target) {
  try {
    await fs.access(target);
    return true;
  } catch {
    return false;
  }
}

async function isDir(target) {
  try {
    return (await fs.stat(target)).isDirectory();
  } catch {
    return false;
  }
}

async function discover(root) {
  const skillsDir = path.join(root, 'skills');
  if (!(await isDir(skillsDir))) {
    throw Object.assign(new Error(`Missing skills/ directory under ${root}`), { exitCode: 2 });
  }

  const skillEntries = (await fs.readdir(skillsDir, { withFileTypes: true }))
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b));

  const repoTests = [];
  const repoTestsDir = path.join(root, 'tests');
  if (await isDir(repoTestsDir)) {
    for (const entry of await fs.readdir(repoTestsDir, { withFileTypes: true })) {
      if (entry.isFile() && entry.name.endsWith('.test.mjs')) {
        if (process.env.DEVLOOP_IN_TEST === '1' && entry.name === 'devloop.test.mjs') continue;
        repoTests.push(path.join(repoTestsDir, entry.name));
      }
    }
    repoTests.sort((a, b) => a.localeCompare(b));
  }

  const skillNodeTests = [];
  const skillPyTests = [];
  for (const skill of skillEntries) {
    const testsDir = path.join(skillsDir, skill, 'tests');
    if (!(await isDir(testsDir))) continue;
    for (const entry of await fs.readdir(testsDir, { withFileTypes: true })) {
      if (!entry.isFile()) continue;
      if (entry.name.endsWith('.test.mjs')) {
        skillNodeTests.push(path.join(testsDir, entry.name));
      } else if (entry.name.startsWith('test-') && entry.name.endsWith('.py')) {
        skillPyTests.push(path.join(testsDir, entry.name));
      }
    }
  }
  skillNodeTests.sort((a, b) => a.localeCompare(b));
  skillPyTests.sort((a, b) => a.localeCompare(b));

  return { skillEntries, repoTests, skillNodeTests, skillPyTests };
}

function summarize(output, status) {
  const lines = output
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('(Use `node --trace-warnings') && line !== '}' && line !== '{');
  const failLine = lines.find((line) => /^(✖|FAIL|AssertionError|Error:|ℹ fail [1-9])/.test(line));
  if (status !== 0 && failLine) return failLine.slice(0, 240);
  return lines.length ? lines[lines.length - 1].slice(0, 240) : `exit ${status}`;
}

function runStep(name, cmd, args, cwd, timeoutMs = 120000) {
  const childEnv = { ...process.env, DEVLOOP_IN_TEST: '1' };
  delete childEnv.NODE_TEST_CONTEXT;
  const res = spawnSync(cmd, args, {
    cwd,
    encoding: 'utf8',
    timeout: timeoutMs,
    env: childEnv,
  });
  if (res.error) {
    return {
      name,
      ok: false,
      exitCode: res.error.code === 'ETIMEDOUT' ? 124 : 1,
      detail: res.error.message.slice(0, 240),
    };
  }
  const status = res.status ?? 1;
  const combined = `${res.stdout || ''}\n${res.stderr || ''}`.trim();
  return {
    name,
    ok: status === 0,
    exitCode: status,
    detail: summarize(combined, status),
  };
}

async function resolvePython() {
  const homebrew = '/opt/homebrew/bin/python3';
  return (await exists(homebrew)) ? homebrew : 'python3';
}

async function main() {
  const { mode, root, json } = parseArgs(process.argv.slice(2));
  if (!(await isDir(root))) {
    throw Object.assign(new Error(`Root is not a directory: ${root}`), { exitCode: 2 });
  }

  const { skillEntries, repoTests, skillNodeTests, skillPyTests } = await discover(root);
  const steps = [];
  const skipped = mode === 'landing' ? [...LANDING_SKIPPED] : [];

  const versionChecker = path.join(scriptDir, 'check-skill-versions.mjs');
  steps.push(runStep('skill-versions', process.execPath, [versionChecker, '--root', root], root));

  if (repoTests.length) {
    steps.push(runStep('repo-tests', process.execPath, ['--test', ...repoTests], root));
  } else {
    steps.push({ name: 'repo-tests', ok: true, exitCode: 0, detail: 'no repo tests/*.test.mjs' });
  }

  if (skillNodeTests.length) {
    steps.push(runStep('skill-node-tests', process.execPath, ['--test', ...skillNodeTests], root));
  } else {
    steps.push({
      name: 'skill-node-tests',
      ok: true,
      exitCode: 0,
      detail: 'no skills/*/tests/*.test.mjs',
    });
  }

  if (mode === 'full') {
    const py = await resolvePython();
    if (skillPyTests.length) {
      let pyFailed = null;
      for (const testFile of skillPyTests) {
        const res = runStep('skill-python-ui-tests', py, [testFile], root, 180000);
        if (!res.ok) {
          pyFailed = { ...res, detail: `${path.relative(root, testFile)}: ${res.detail}` };
          break;
        }
      }
      steps.push(
        pyFailed || {
          name: 'skill-python-ui-tests',
          ok: true,
          exitCode: 0,
          detail: `passed ${skillPyTests.length} python UI test(s)`,
        },
      );
    } else {
      steps.push({
        name: 'skill-python-ui-tests',
        ok: true,
        exitCode: 0,
        detail: 'no skills/*/tests/test-*.py',
      });
    }

    let evalFailed = null;
    const evalTmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'arous-skills-skillevaluator-'));
    try {
      for (const skill of skillEntries) {
        const outDir = path.join(evalTmpRoot, skill);
        const res = runStep(
          'skillevaluator-tier1',
          'uvx',
          ['--python', '3.13', '--from', 'skillevaluator', 'skillevaluator', 'validate', `./skills/${skill}`, '--tiers', '1', '-o', outDir],
          root,
          180000,
        );
        if (!res.ok) {
          evalFailed = { ...res, detail: `${skill}: ${res.detail}` };
          break;
        }
      }
    } finally {
      await fs.rm(evalTmpRoot, { recursive: true, force: true });
    }
    steps.push(
      evalFailed || {
        name: 'skillevaluator-tier1',
        ok: true,
        exitCode: 0,
        detail: `validated ${skillEntries.length} skill(s)`,
      },
    );
  }

  const ok = steps.every((step) => step.ok);
  const exitCode = ok ? 0 : 1;

  if (json) {
    console.log(
      JSON.stringify(
        {
          mode,
          root,
          ok,
          exitCode,
          discoveredSkills: skillEntries,
          steps,
          skipped,
        },
        null,
        2,
      ),
    );
    process.exitCode = exitCode;
    return;
  }

  for (const step of steps) {
    console.log(`[${step.ok ? 'PASS' : 'FAIL'}] ${step.name}: ${step.detail}`);
  }
  if (skipped.length) {
    console.log(`SKIPPED (landing): ${skipped.join(', ')}`);
  } else {
    console.log('SKIPPED: none');
  }
  process.exitCode = exitCode;
}

main().catch((error) => {
  console.error(`devloop: ${error.message}`);
  process.exitCode = error.exitCode || 1;
});
