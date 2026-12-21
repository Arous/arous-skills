// Interval math, usage accumulation, review quality and Markdown rendering for workflow-metrics.

export function union(intervals) {
  const sorted = intervals.filter(([s, e]) => e > s).map(([s, e]) => [s, e]).sort((a, b) => a[0] - b[0]);
  const out = [];
  for (const [s, e] of sorted) {
    const last = out.at(-1);
    if (last && s <= last[1]) last[1] = Math.max(last[1], e);
    else out.push([s, e]);
  }
  return out;
}
export const length = (intervals) => union(intervals).reduce((sum, [s, e]) => sum + e - s, 0);
// Overlap of two interval sets after merging each, so neither side is double counted.
export function overlap(a, b) {
  const ub = union(b);
  return union(a).reduce((sum, [s, e]) => sum + ub.reduce((t, [bs, be]) => t + Math.max(0, Math.min(e, be) - Math.max(s, bs)), 0), 0);
}

export const emptyUsage = () => ({
  tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
  cost: { measuredUsd: null, estimatedUsd: null, unknownTokens: 0, unpricedRows: 0 },
  rows: 0,
});

// USD is accumulated unrounded; rounding happens once in finalizeCost.
export function addUsage(u, row) {
  const parts = { input: row.inputTokens, output: row.outputTokens, cacheRead: row.cacheReadTokens, cacheWrite: row.cacheWriteTokens };
  let total = 0;
  for (const [k, v] of Object.entries(parts)) { const n = Number.isFinite(v) && v > 0 ? v : 0; u.tokens[k] += n; total += n; }
  u.tokens.total += total;
  u.rows += 1;
  const priced = Number.isFinite(row.costUsd) && row.costUsd >= 0;
  if (priced && row.costBasis === 'measured') u.cost.measuredUsd = (u.cost.measuredUsd ?? 0) + row.costUsd;
  else if (priced && row.costBasis === 'estimated') u.cost.estimatedUsd = (u.cost.estimatedUsd ?? 0) + row.costUsd;
  else { u.cost.unknownTokens += total; u.cost.unpricedRows += 1; }
}

export function mergeUsage(into, u) {
  for (const k of Object.keys(into.tokens)) into.tokens[k] += u.tokens[k];
  for (const k of ['measuredUsd', 'estimatedUsd']) if (u.cost[k] !== null) into.cost[k] = (into.cost[k] ?? 0) + u.cost[k];
  into.cost.unknownTokens += u.cost.unknownTokens;
  into.cost.unpricedRows += u.cost.unpricedRows;
  into.rows += u.rows;
}

const usd = (v) => (v === null ? null : Number(v.toFixed(12)));
export const finalizeCost = (c) => ({ ...c, measuredUsd: usd(c.measuredUsd), estimatedUsd: usd(c.estimatedUsd) });

export function quality(reviews, warnings) {
  const out = Object.create(null);
  const byItem = Object.create(null);
  for (const r of reviews) (byItem[r.item] ??= []).push(r);
  for (const [item, list] of Object.entries(byItem)) {
    const rounds = [...list].sort((a, b) => a.round - b.round)
      .map(({ round, verdict, thresholdVersion, findings }) => ({ round, verdict, thresholdVersion: thresholdVersion ?? null, findings: findings ?? null }));
    const versions = new Set(rounds.map((r) => r.thresholdVersion));
    out[item] = { rounds, reviewRounds: rounds.length, finalVerdict: rounds.at(-1).verdict, thresholdMismatch: versions.size > 1 };
  }
  const all = [...new Set(reviews.map((r) => r.thresholdVersion ?? null))];
  if (all.length > 1) warnings.push({ type: 'threshold-mismatch', versions: all, note: 'compare quality only within one threshold version' });
  return out;
}

const cell = (v, unit = '') => (v === null || v === undefined ? 'unknown' : `${unit}${v}`);
const done = (x) => (x.timeComplete && x.costComplete ? 'yes' : 'partial');
export function renderMarkdown(m) {
  const head = '| item | group | span min | active min | worker min | wait on-path | wait parallel¹ | rework | tokens | measured | estimated | unpriced tokens | complete |';
  const rows = Object.entries(m.items).map(([id, x]) => `| ${id} | ${x.group ?? '—'} | ${cell(x.spanMin)} | ${cell(x.activeMin)} | ${cell(x.workerMin)} | ${cell(x.waitMin.onPath)} | ${cell(x.waitMin.parallel)} | ${x.reworkShare === null ? 'n/a' : `${Math.round(x.reworkShare * 100)}%`} | ${x.tokens.total} | ${cell(x.cost.measuredUsd, 'USD ')} | ${cell(x.cost.estimatedUsd, 'USD ')} | ${x.cost.unknownTokens} | ${done(x)} |`);
  const groups = Object.entries(m.groups).map(([k, g]) => `| ${k} | ${g.items.join(', ')} | ${cell(g.spanMin)} | ${cell(g.activeMin)} | ${cell(g.workerMin)} | ${g.tokens.total} | ${cell(g.cost.measuredUsd, 'USD ')} | ${cell(g.cost.estimatedUsd, 'USD ')} | ${g.cost.unknownTokens} | ${done(g)} |`);
  const out = [head, `|${'---|'.repeat(13)}`, ...rows];
  if (groups.length) out.push('', '| group | items | span min | active min | worker min | tokens | measured | estimated | unpriced tokens | complete |', `|${'---|'.repeat(10)}`, ...groups);
  const un = m.unattributed;
  if (un.rows) {
    out.push('', `Unattributed usage: ${un.rows} rows, ${un.tokens.total} tokens (not spread across items).`, '');
    out.push('| unattributed rows | tokens | measured | estimated | unpriced tokens |', `|${'---|'.repeat(5)}`);
    out.push(`| ${un.rows} | ${un.tokens.total} | ${cell(un.cost.measuredUsd, 'USD ')} | ${cell(un.cost.estimatedUsd, 'USD ')} | ${un.cost.unknownTokens} |`);
  }
  if (m.warnings.length) out.push('', 'Warnings:', ...m.warnings.map((w) => `- ${w.type}: ${JSON.stringify(w)}`));
  out.push('', ...m.notes.map((n, i) => `${i === 1 ? '¹ ' : ''}${n}`));
  return `${out.join('\n')}\n`;
}
