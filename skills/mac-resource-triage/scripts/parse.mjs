// Pure text parsers. PIDs and PPIDs exist only inside parsePs and never leave it.
import { basename } from 'node:path';
import { AGENT_LABELS } from './snapshot.mjs';

// Returns null when no row is parseable. A row that does not parse (for example "?" fields) makes
// the system total and agent counts null (complete: false); a missing fseventsd row is null, never 0.
export function parsePs(ps, ncpu) {
  const byPid = new Map();
  let bad = 0;
  for (const line of ps.split('\n')) {
    if (!line.trim()) continue;
    const m = line.match(/^\s*(\d+)\s+(\d+)\s+([\d.]+)\s+(\d+)\s+(.+)$/);
    if (!m) bad++;
    else if (!byPid.has(+m[1])) byPid.set(+m[1], { ppid: +m[2], cpu: +m[3], rss: +m[4], name: basename(m[5]) });
  }
  if (byPid.size === 0) return null;
  const procs = [...byPid.values()];
  const fsRows = procs.filter((p) => p.name === 'fseventsd');
  const agents = {};
  for (const [pid, p] of byPid) {
    if (!AGENT_LABELS.includes(p.name)) continue;
    let root = pid; // a same-name ancestor owns this process, so helpers are not extra agents
    for (let d = 0, cur = p; d < 20 && byPid.has(cur.ppid) && byPid.get(cur.ppid).name === p.name; d++) { root = cur.ppid; cur = byPid.get(cur.ppid); }
    const a = (agents[p.name] ??= { roots: new Set(), cpuPct: 0, rssKb: 0 });
    a.roots.add(root); a.cpuPct += p.cpu; a.rssKb += p.rss; // rssKb is an upper bound: shared pages repeat
  }
  for (const l of Object.keys(agents)) agents[l] = { instances: agents[l].roots.size, cpuPct: Math.round(agents[l].cpuPct * 100) / 100, rssKb: agents[l].rssKb };
  return {
    complete: bad === 0,
    cpuPct: bad === 0 ? Math.min(100, Math.round((procs.reduce((n, p) => n + p.cpu, 0) / ncpu) * 100) / 100) : null,
    fseventsdCpuPct: fsRows.length ? fsRows.reduce((n, p) => n + p.cpu, 0) : null,
    agents: bad === 0 ? agents : null,
  };
}

// Returns null when the status text is unparseable. Percent is kept raw; it is never turned into an estimate.
export function parseTm(st) {
  const running = st.match(/Running\s*=\s*(\d)/);
  if (!running) return null;
  const ph = st.match(/BackupPhase\s*=\s*"?([A-Za-z]+)/)?.[1] ?? '';
  const on = running[1] === '1';
  const phase = !on ? 'idle' : ph === 'Copying' ? 'copying' : /^Thinning/.test(ph) ? 'thinning' : /^(Finishing|Finalizing)/.test(ph) ? 'finalizing' : 'other';
  const bytes = st.match(/\bbytes\s*=\s*(\d+)/);
  const pct = st.match(/\bPercent\s*=\s*"?(-?[\d.]+)/);
  return { running: on, phase, bytesCopied: bytes ? Number(bytes[1]) : null, percentRaw: pct ? Number(pct[1]) : null };
}
