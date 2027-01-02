#!/usr/bin/env node
import * as fs from 'node:fs/promises';
import path from 'node:path';

const VALID_SURFACES = new Set([
  'vacuous-contract',
  'stale-cache',
  'partial-gate-masking',
  'lookup-shadowing',
  'boundary-race',
]);
const VALID_SEVERITIES = new Set(['critical', 'high', 'medium', 'low']);
const VALID_STATUSES = new Set(['open', 'fixed', 'accepted-risk']);

function usageError(message) {
  const err = new Error(message);
  err.exitCode = 2;
  return err;
}

function parseArgs(argv) {
  let filePath = null;
  let format = 'text';
  let failOnOpen = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--fail-on-open') {
      failOnOpen = true;
    } else if (arg === '--format') {
      const val = argv[i + 1];
      if (val !== 'json' && val !== 'text') {
        throw usageError(`Invalid --format value: ${val ?? '(missing)'} (expected json or text)`);
      }
      format = val;
      i += 1;
    } else if (arg.startsWith('--format=')) {
      const val = arg.slice('--format='.length);
      if (val !== 'json' && val !== 'text') {
        throw usageError(`Invalid --format value: ${val} (expected json or text)`);
      }
      format = val;
    } else if (arg.startsWith('-')) {
      throw usageError(`Unknown option: ${arg}`);
    } else if (!filePath) {
      filePath = arg;
    } else {
      throw usageError(`Unexpected extra argument: ${arg}`);
    }
  }

  if (!filePath) {
    throw usageError('Usage: node scripts/ledger.mjs <ledger.json> [--format json|text] [--fail-on-open]');
  }
  return { filePath: path.resolve(filePath), format, failOnOpen };
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function validateSchema(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw usageError('Ledger root must be a JSON object');
  }
  if (!isNonEmptyString(data.audit_target)) {
    throw usageError("Ledger missing non-empty string field 'audit_target'");
  }
  if (!isNonEmptyString(data.audited_at)) {
    throw usageError("Ledger missing non-empty string field 'audited_at'");
  }
  if (!Array.isArray(data.untested_surfaces) || data.untested_surfaces.some((item) => !isNonEmptyString(item))) {
    throw usageError("Ledger missing string array field 'untested_surfaces'");
  }
  if (!Array.isArray(data.findings)) {
    throw usageError("Ledger missing array field 'findings'");
  }

  for (let i = 0; i < data.findings.length; i += 1) {
    const f = data.findings[i];
    const label = `findings[${i}]`;
    if (!f || typeof f !== 'object' || Array.isArray(f)) {
      throw usageError(`${label} must be an object`);
    }
    if (!isNonEmptyString(f.id)) {
      throw usageError(`${label}.id must be a non-empty string`);
    }
    if (!VALID_SURFACES.has(f.surface)) {
      throw usageError(`${label}.surface invalid: '${String(f.surface)}'`);
    }
    if (!VALID_SEVERITIES.has(f.severity)) {
      throw usageError(`${label}.severity invalid: '${String(f.severity)}'`);
    }
    if (!VALID_STATUSES.has(f.status)) {
      throw usageError(`${label}.status invalid: '${String(f.status)}'`);
    }
    if (!isNonEmptyString(f.repro)) {
      throw usageError(`${label}.repro must be a non-empty string`);
    }
  }
}

function evaluateLedger(data, failOnOpen) {
  const semanticErrors = [];
  const seenIds = new Set();
  const byStatus = { open: 0, fixed: 0, 'accepted-risk': 0 };
  const bySeverity = { critical: 0, high: 0, medium: 0, low: 0 };
  const bySurface = {
    'vacuous-contract': 0,
    'stale-cache': 0,
    'partial-gate-masking': 0,
    'lookup-shadowing': 0,
    'boundary-race': 0,
  };

  for (const f of data.findings) {
    const normalizedId = f.id.trim();
    if (seenIds.has(normalizedId)) {
      semanticErrors.push(`Duplicate finding id '${normalizedId}'`);
    } else {
      seenIds.add(normalizedId);
    }

    if (f.status === 'fixed' && !isNonEmptyString(f.regression_test)) {
      semanticErrors.push(`Finding '${f.id}' is marked fixed without non-empty 'regression_test'`);
    }
    if (f.status === 'accepted-risk' && !isNonEmptyString(f.rationale)) {
      semanticErrors.push(`Finding '${f.id}' is marked accepted-risk without non-empty 'rationale'`);
    }

    byStatus[f.status] += 1;
    bySeverity[f.severity] += 1;
    bySurface[f.surface] += 1;
  }

  const openGateFailed = failOnOpen && byStatus.open > 0;
  if (openGateFailed) {
    semanticErrors.push(`--fail-on-open triggered: ${byStatus.open} open finding(s)`);
  }

  const ok = semanticErrors.length === 0;
  return {
    ok,
    exitCode: ok ? 0 : 1,
    audit_target: data.audit_target,
    audited_at: data.audited_at,
    totalFindings: data.findings.length,
    byStatus,
    bySeverity,
    bySurface,
    untested_surfaces: data.untested_surfaces,
    errors: semanticErrors,
  };
}

async function main() {
  const { filePath, format, failOnOpen } = parseArgs(process.argv.slice(2));
  let raw;
  try {
    raw = await fs.readFile(filePath, 'utf8');
  } catch (error) {
    throw usageError(`Cannot read ledger file '${filePath}': ${error.message}`);
  }

  let data;
  try {
    data = JSON.parse(raw);
  } catch (error) {
    throw usageError(`Invalid JSON in '${filePath}': ${error.message}`);
  }

  validateSchema(data);
  const result = evaluateLedger(data, failOnOpen);

  if (format === 'json') {
    console.log(JSON.stringify(result, null, 2));
  } else {
    const tag = result.ok ? 'PASS' : 'FAIL';
    console.log(`[${tag}] wrong-yes ledger for ${result.audit_target} (${result.audited_at})`);
    console.log(
      `Findings: ${result.totalFindings} total (open=${result.byStatus.open}, fixed=${result.byStatus.fixed}, accepted-risk=${result.byStatus['accepted-risk']})`,
    );
    console.log(
      `Untested surfaces (${result.untested_surfaces.length}): ${result.untested_surfaces.length ? result.untested_surfaces.join(', ') : 'none'}`,
    );
    for (const err of result.errors) {
      console.error(`ERROR: ${err}`);
    }
  }

  process.exitCode = result.exitCode;
}

main().catch((error) => {
  console.error(`ledger: ${error.message}`);
  process.exitCode = error.exitCode || 2;
});
