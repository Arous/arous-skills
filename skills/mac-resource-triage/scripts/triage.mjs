#!/usr/bin/env node
// Read-only macOS resource triage over sanitized snapshots. Node builtins only; no network, no actions.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { AGENT_LABELS, validateSnapshot } from './snapshot.mjs';
import { LIMITS, round, findings, agents } from './findings.mjs';
import { timeMachine } from './backup.mjs';

export { AGENT_LABELS, LIMITS, validateSnapshot };

function assertSnapshot(s, name) {
  const errs = validateSnapshot(s);
  if (errs.length) throw new Error(`${name}: ${errs.slice(0, 5).join('; ')}`);
}

const metricsOf = (s) => {
  const f = Object.fromEntries(findings(s).map((x) => [x.id, x.evidence]));
  const a = agents(s);
  return { fseventsdMeanCpuPct: f.fseventsd.meanCpuPct ?? null, systemMeanCpuPct: f.cpu.meanCpuPct ?? null, swapOutDelta: f.memory.swapOutDelta, compressedPages: f.memory.compressedPages, freePct: f.disk.freePct, lowActivityAgentInstances: a.lowActivityInstances };
};

export function analyze(before, after) {
  assertSnapshot(before, 'before');
  let comparison = null;
  if (after) {
    assertSnapshot(after, 'after');
    if (typeof after.variable !== 'string') throw new Error('after.variable must name the single variable changed since before');
    if (JSON.stringify(before.env) !== JSON.stringify(after.env)) throw new Error('env differs between snapshots: more than one variable changed');
    if (Date.parse(before.capturedAt) >= Date.parse(after.samples[0].t)) throw new Error('after must start strictly later than before ended');
    const mb = metricsOf(before);
    const ma = metricsOf(after);
    const delta = Object.fromEntries(Object.keys(mb).map((k) => [k, mb[k] === null || ma[k] === null ? null : round(ma[k] - mb[k])]));
    comparison = { variable: after.variable, delta };
  }
  const cur = after ?? before;
  return {
    scope: 'short-sample observation; not a long-term finding; low activity is not confirmed idle',
    findings: findings(cur), agents: agents(cur), timeMachine: timeMachine(before, after), unknown: cur.unknown, comparison,
  };
}

export function main(argv, io = { out: (s) => process.stdout.write(s), err: (s) => process.stderr.write(s) }) {
  const files = argv.filter((a) => !a.startsWith('--'));
  if (files.length < 1 || files.length > 2 || files.length !== argv.length) { io.err('usage: triage.mjs <before.json> [after.json]\n'); return 2; }
  try {
    const [b, a] = files.map((f) => JSON.parse(readFileSync(f, 'utf8')));
    io.out(`${JSON.stringify(analyze(b, a), null, 2)}\n`);
    return 0;
  } catch (error) {
    io.err(`triage: ${error instanceof SyntaxError ? 'input is not valid JSON' : error.code === 'ENOENT' ? 'input file not found' : error.message}\n`);
    return 2;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = main(process.argv.slice(2));
