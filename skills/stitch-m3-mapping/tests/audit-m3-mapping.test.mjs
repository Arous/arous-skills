import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import * as fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { auditPath, detectProjectMode } from '../scripts/audit-m3-mapping.mjs';

const execFileAsync = promisify(execFile);
const testDir = path.dirname(fileURLToPath(import.meta.url));
const skillDir = path.resolve(testDir, '..');
const scriptPath = path.join(skillDir, 'scripts', 'audit-m3-mapping.mjs');
const greenfieldDir = path.join(skillDir, 'assets', 'example-greenfield');
const brownfieldDir = path.join(skillDir, 'assets', 'example-brownfield');

async function runCli(args) {
  try {
    const { stdout, stderr } = await execFileAsync(process.execPath, [scriptPath, ...args]);
    return { code: 0, stdout, stderr };
  } catch (err) {
    return { code: err.code ?? 1, stdout: err.stdout ?? '', stderr: err.stderr ?? '' };
  }
}

async function withTempDir(fn) {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'stitch-m3-test-'));
  try {
    return await fn(tmp);
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
}

describe('detectProjectMode', () => {
  it('detects greenfield for pure M3 fixture', async () => {
    const res = await detectProjectMode(greenfieldDir);
    assert.equal(res.mode, 'greenfield');
    assert.equal(res.recommendedStrategy, 'pure-m3-1to1');
    assert.ok(res.m3Signals.length > 0);
  });

  it('detects greenfield for empty directory', async () => {
    await withTempDir(async (tmp) => {
      const res = await detectProjectMode(tmp);
      assert.equal(res.mode, 'greenfield');
      assert.equal(res.signals.length, 0);
    });
  });

  it('detects brownfield for Tailwind/token fixture', async () => {
    const res = await detectProjectMode(brownfieldDir);
    assert.equal(res.mode, 'brownfield');
    assert.equal(res.confidence, 'high');
    assert.equal(res.recommendedStrategy, 'semantic-role-adapter');
    assert.ok(res.signals.some((s) => s.kind === 'tailwind-config'));
    assert.ok(res.signals.some((s) => s.kind === 'ui-dependency' && s.detail === 'tailwindcss'));
    assert.ok(res.existingTokenPrefixes.includes('--brand-'));
  });
});

describe('auditPath greenfield mode', () => {
  it('passes cleanly on example-greenfield fixture', async () => {
    const res = await auditPath(greenfieldDir, { mode: 'greenfield' });
    assert.equal(res.passed, true);
    assert.equal(res.errorCount, 0);
    assert.equal(res.tokenFilesSkippedForLiterals, 1);
    assert.ok(res.m3TokenUsages > 0);
  });

  it('flags hardcoded hex, color functions, and arbitrary radii without false positives', async () => {
    await withTempDir(async (tmp) => {
      const badCss = path.join(tmp, 'Bad.css');
      await fs.writeFile(
        badCss,
        [
          '.bad {',
          '  color: #6750A4;',
          '  background: rgba(10, 20, 30, 0.5);',
          '  border-radius: 13px;',
          '  outline-color: rgb(var(--brand-rgb));',
          '  /* #ffffff inside comment should be ignored */',
          '}',
          '<a href="#section-1">Jump</a>',
        ].join('\n'),
        'utf8',
      );
      const res = await auditPath(badCss, { mode: 'greenfield' });
      assert.equal(res.passed, false);
      const rules = res.findings.map((f) => f.rule);
      assert.ok(rules.includes('hardcoded-hex'));
      assert.ok(rules.includes('hardcoded-color-fn'));
      assert.ok(rules.includes('arbitrary-radius'));
      assert.equal(res.findings.filter((f) => f.rule === 'hardcoded-hex').length, 1);
      assert.equal(res.findings.filter((f) => f.rule === 'hardcoded-color-fn').length, 1);
      assert.equal(res.findings.filter((f) => f.rule === 'arbitrary-radius').length, 1);
    });
  });

  it('flags arbitrary Tailwind pixel radius classes', async () => {
    await withTempDir(async (tmp) => {
      const comp = path.join(tmp, 'Card.tsx');
      await fs.writeFile(comp, '<div className="rounded-[13px] rounded-[12px]" />', 'utf8');
      const res = await auditPath(comp, { mode: 'greenfield' });
      assert.equal(res.passed, false);
      assert.equal(res.findings.length, 1);
      assert.equal(res.findings[0].value, 'rounded-[13px]');
    });
  });
});

describe('auditPath brownfield mode', () => {
  it('passes cleanly on example-brownfield fixture', async () => {
    const res = await auditPath(brownfieldDir, { mode: 'brownfield' });
    assert.equal(res.passed, true);
    assert.equal(res.errorCount, 0);
  });

  it('flags unscoped M3 token leak and global :root M3 override', async () => {
    await withTempDir(async (tmp) => {
      const leakCss = path.join(tmp, 'Leak.css');
      await fs.writeFile(
        leakCss,
        [
          ':root {',
          '  --md-sys-color-primary: var(--brand-primary);',
          '}',
          '.card {',
          '  color: var(--md-sys-color-on-surface);',
          '}',
        ].join('\n'),
        'utf8',
      );
      const res = await auditPath(leakCss, { mode: 'brownfield' });
      assert.equal(res.passed, false);
      const rules = res.findings.map((f) => f.rule);
      assert.ok(rules.includes('brownfield-global-override'));
      assert.ok(rules.includes('brownfield-m3-leak'));
    });
  });

  it('allows M3 tokens inside .m3-scope or via --allow-prefix', async () => {
    await withTempDir(async (tmp) => {
      const scopedCss = path.join(tmp, 'Scoped.css');
      await fs.writeFile(
        scopedCss,
        [
          '.m3-scope .button {',
          '  background: var(--md-sys-color-primary);',
          '  color: var(--md-sys-color-on-primary);',
          '}',
        ].join('\n'),
        'utf8',
      );
      const scopedRes = await auditPath(scopedCss, { mode: 'brownfield' });
      assert.equal(scopedRes.passed, true);

      const allowedCss = path.join(tmp, 'Allowed.css');
      await fs.writeFile(allowedCss, '.btn { color: var(--md-sys-color-primary); }', 'utf8');
      const allowedRes = await auditPath(allowedCss, { mode: 'brownfield', allowPrefixes: ['--md-'] });
      assert.equal(allowedRes.passed, true);
    });
  });
});

describe('CLI contract and exit codes', () => {
  it('returns exit 0 for valid detect and audit runs', async () => {
    const det = await runCli(['detect', brownfieldDir, '--format', 'text']);
    assert.equal(det.code, 0);
    assert.match(det.stdout, /Mode: brownfield/);

    const aud = await runCli(['audit', greenfieldDir, '--mode', 'greenfield', '--format', 'text']);
    assert.equal(aud.code, 0);
    assert.match(aud.stdout, /Audit: PASS \(greenfield\)/);
  });

  it('returns exit 1 when audit violations are detected', async () => {
    await withTempDir(async (tmp) => {
      const bad = path.join(tmp, 'Bad.css');
      await fs.writeFile(bad, '.x { color: #123456; }', 'utf8');
      const aud = await runCli(['audit', bad, '--mode', 'greenfield']);
      assert.equal(aud.code, 1);
    });
  });

  it('returns exit 2 for invalid arguments or missing path', async () => {
    const noArgs = await runCli([]);
    assert.equal(noArgs.code, 2);

    const noMode = await runCli(['audit', greenfieldDir]);
    assert.equal(noMode.code, 2);

    const badPath = await runCli(['detect', path.join(greenfieldDir, 'does-not-exist')]);
    assert.equal(badPath.code, 2);
  });
});
