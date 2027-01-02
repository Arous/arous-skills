import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const skillRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ledgerScript = path.join(skillRoot, 'scripts', 'ledger.mjs');
const exampleLedger = path.join(skillRoot, 'assets', 'example-ledger.json');

function runLedger(args) {
  return spawnSync(process.execPath, [ledgerScript, ...args], { encoding: 'utf8' });
}

async function withTempLedger(data, fn) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'wrong-yes-ledger-'));
  const file = path.join(dir, 'ledger.json');
  await fs.writeFile(file, JSON.stringify(data, null, 2));
  try {
    return await fn(file);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

test('example ledger passes validation and reports summary counts', () => {
  const res = runLedger([exampleLedger, '--format', 'json']);
  assert.equal(res.status, 0, res.stderr || res.stdout);
  const payload = JSON.parse(res.stdout);
  assert.equal(payload.ok, true);
  assert.equal(payload.totalFindings, 2);
  assert.equal(payload.byStatus.fixed, 1);
  assert.equal(payload.byStatus.open, 1);
  assert.equal(payload.untested_surfaces.length, 1);
});

test('--fail-on-open exits 1 when example ledger has open finding', () => {
  const res = runLedger([exampleLedger, '--fail-on-open']);
  assert.equal(res.status, 1, res.stdout + res.stderr);
  assert.match(res.stderr, /--fail-on-open/);
});

test('planted fault: fixed finding missing regression_test exits 1', async () => {
  const data = {
    audit_target: 'svc',
    audited_at: '2027-01-02',
    untested_surfaces: [],
    findings: [
      { id: 'WY-1', surface: 'vacuous-contract', severity: 'high', status: 'fixed', repro: 'break assert' },
    ],
  };
  await withTempLedger(data, (file) => {
    const res = runLedger([file]);
    assert.equal(res.status, 1, res.stdout + res.stderr);
    assert.match(res.stderr, /regression_test/);
  });
});

test('planted fault: accepted-risk finding missing rationale exits 1', async () => {
  const data = {
    audit_target: 'svc',
    audited_at: '2027-01-02',
    untested_surfaces: [],
    findings: [
      { id: 'WY-1', surface: 'partial-gate-masking', severity: 'low', status: 'accepted-risk', repro: 'omit skip line' },
    ],
  };
  await withTempLedger(data, (file) => {
    const res = runLedger([file]);
    assert.equal(res.status, 1, res.stdout + res.stderr);
    assert.match(res.stderr, /rationale/);
  });
});

test('planted fault: duplicate finding id exits 1', async () => {
  const data = {
    audit_target: 'svc',
    audited_at: '2027-01-02',
    untested_surfaces: [],
    findings: [
      { id: 'WY-1', surface: 'lookup-shadowing', severity: 'medium', status: 'open', repro: 'shadow module' },
      { id: 'WY-1', surface: 'stale-cache', severity: 'medium', status: 'open', repro: 'stale cache' },
    ],
  };
  await withTempLedger(data, (file) => {
    const res = runLedger([file]);
    assert.equal(res.status, 1, res.stdout + res.stderr);
    assert.match(res.stderr, /Duplicate finding id/);
  });
});

test('planted fault: duplicate finding id after trimming exits 1', async () => {
  const data = {
    audit_target: 'svc',
    audited_at: '2027-01-02',
    untested_surfaces: [],
    findings: [
      { id: 'WY-1', surface: 'lookup-shadowing', severity: 'medium', status: 'open', repro: 'shadow module' },
      { id: ' WY-1 ', surface: 'stale-cache', severity: 'medium', status: 'open', repro: 'whitespace duplicate id' },
    ],
  };
  await withTempLedger(data, (file) => {
    const res = runLedger([file]);
    assert.equal(res.status, 1, res.stdout + res.stderr);
    assert.match(res.stderr, /Duplicate finding id 'WY-1'/);
  });
});

test('invalid surface enum exits 2', async () => {
  const data = {
    audit_target: 'svc',
    audited_at: '2027-01-02',
    untested_surfaces: [],
    findings: [
      { id: 'WY-1', surface: 'unknown-surface', severity: 'low', status: 'open', repro: 'x' },
    ],
  };
  await withTempLedger(data, (file) => {
    const res = runLedger([file]);
    assert.equal(res.status, 2, res.stdout + res.stderr);
    assert.match(res.stderr, /surface invalid/);
  });
});

test('missing untested_surfaces exits 2', async () => {
  const data = {
    audit_target: 'svc',
    audited_at: '2027-01-02',
    findings: [],
  };
  await withTempLedger(data, (file) => {
    const res = runLedger([file]);
    assert.equal(res.status, 2, res.stdout + res.stderr);
    assert.match(res.stderr, /untested_surfaces/);
  });
});
