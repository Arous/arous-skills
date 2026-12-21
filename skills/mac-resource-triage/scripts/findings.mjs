import { AGENT_LABELS } from './snapshot.mjs';

// Short-sample heuristics only: they describe the observed window, never a long-term condition.
export const LIMITS = { minSamples: 3, fseventsdCpu: 25, fseventsdRatio: 0.6, systemCpu: 80, lowAgentCpu: 1, minFreePct: 10 };
export const round = (n) => (n === null ? null : Math.round(n * 1000) / 1000);
const col = (s, k) => s.samples.map((x) => x[k]);
const known = (a) => a.filter((v) => v !== null);
const mean = (a) => (a.length ? round(a.reduce((x, y) => x + y, 0) / a.length) : null);
const item = (id, status, evidence) => ({ id, status, evidence: { basis: 'short-sample', ...evidence } });

export function findings(s) {
  const out = [];
  const gate = (vals, id, over, ev) => {
    if (!vals.length) return item(id, 'unknown', { samples: 0 });
    if (vals.length < LIMITS.minSamples) return item(id, 'insufficient', { samples: vals.length });
    return over(vals, ev);
  };
  const fs = known(col(s, 'fseventsdCpuPct'));
  out.push(gate(fs, 'fseventsd', (v) => {
    const ratio = round(v.filter((x) => x > LIMITS.fseventsdCpu).length / v.length);
    return item('fseventsd', ratio >= LIMITS.fseventsdRatio ? 'elevated' : 'ok', { samples: v.length, overRatio: ratio, meanCpuPct: mean(v) });
  }));
  const cpu = known(col(s, 'cpuPct'));
  out.push(gate(cpu, 'cpu', (v) => item('cpu', mean(v) >= LIMITS.systemCpu ? 'elevated' : 'ok', { samples: v.length, meanCpuPct: mean(v) })));
  const last = s.samples[s.samples.length - 1];
  const swaps = known(col(s, 'swapOuts'));
  // Delta needs 2 valid counters and no decrease anywhere in the window: a mid-window drop is a reset.
  const monotonic = swaps.every((v, i) => i === 0 || v >= swaps[i - 1]);
  const swapDelta = swaps.length >= 2 && monotonic ? swaps[swaps.length - 1] - swaps[0] : null;
  const warned = known(col(s, 'pressure')).some((p) => p >= 2);
  const memEv = { pressure: last.pressure, swapOutDelta: swapDelta, compressedPages: last.compressedPages, swapUsedMb: last.swapUsedMb };
  let mem = 'unknown'; // ok needs normal pressure and a usable swap delta of zero
  if (warned || (swapDelta ?? 0) > 0) mem = 'elevated';
  else if (last.pressure === 1 && swapDelta === 0) mem = 'ok';
  out.push(item('memory', mem, memEv));
  const d = s.disk;
  const pcts = [d.freePct, d.destFreePct];
  // A known low side wins; otherwise any unknown side keeps the whole finding unknown.
  const diskStatus = known(pcts).some((v) => v < LIMITS.minFreePct) ? 'elevated' : pcts.includes(null) ? 'unknown' : 'ok';
  out.push(item('disk', diskStatus, { freePct: d.freePct, destFreePct: d.destFreePct }));
  if (s.exclusion.length) {
    const open = s.exclusion.filter((e) => e.excluded === false).map((e) => e.label);
    const unk = s.exclusion.filter((e) => e.excluded === null).length;
    out.push(item('exclusion', open.length ? 'elevated' : unk ? 'unknown' : 'ok', { notExcluded: open, unknownChecks: unk }));
  }
  return out;
}

export function agents(s) {
  const per = col(s, 'agents');
  if (per.every((a) => a === null)) return { status: 'unknown', labels: {}, lowActivityInstances: null, idleConfirmed: false };
  const labels = {};
  for (const l of AGENT_LABELS) {
    const rows = per.filter((a) => a !== null).map((a) => a[l] ?? { instances: 0, cpuPct: 0 });
    if (!rows.some((r) => r.instances > 0)) continue;
    // instances is the per-sample maximum, never a sum across samples; one process counts once.
    const low = rows.length < LIMITS.minSamples ? null : rows.every((r) => r.cpuPct < LIMITS.lowAgentCpu);
    labels[l] = { instances: Math.max(...rows.map((r) => r.instances)), lowActivity: low };
  }
  const readable = per.filter((a) => a !== null).length;
  const lowN = Object.values(labels).reduce((n, x) => n + (x.lowActivity ? x.instances : 0), 0);
  return { status: 'observed', labels, lowActivityInstances: readable < LIMITS.minSamples ? null : lowN, idleConfirmed: false };
}
