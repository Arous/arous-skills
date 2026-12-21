#!/usr/bin/env node
// Collect one sanitized, read-only macOS snapshot as JSON. Node builtins only; no shell, no elevated privileges, no writes.
// PIDs and PPIDs live in memory only while rolling up agent processes; they are never stored or printed.
import { realSource } from './queries.mjs';
import { parsePs, parseTm } from './parse.mjs';
import { arch, cpus, totalmem } from 'node:os';
import { pathToFileURL } from 'node:url';
import { validateSnapshot } from './snapshot.mjs';

const sleep = (s) => new Promise((r) => setTimeout(r, s * 1000));

export async function collect(opts = {}, source = realSource) {
  const { samples = 3, interval = 10, checks = [], variable } = opts;
  const unknown = [];
  const num = (v) => (v === null ? null : Number(v));
  const miss = (field, reason) => { if (!unknown.some((u) => u.field === field)) unknown.push({ field, reason }); return null; };
  const read = (field, query, arg) => {
    try { return source.read(query, arg); } catch (e) {
      const text = `${e?.code ?? ''} ${e?.stderr ?? ''}`;
      return miss(field, /EPERM|EACCES|not permitted|permission|denied|Full Disk/i.test(text) ? 'denied' : 'unavailable');
    }
  };
  const pick = (field, text, re) => {
    const m = text === null ? null : text.match(re);
    return m ? m[1] : (text === null ? null : miss(field, 'parse'));
  };
  const ncpu = Math.max(1, cpus().length);
  const osv = read('os_version', 'osversion');
  const env = { arch: arch(), osMajor: osv ? parseInt(osv, 10) || null : null, ncpu, memGb: Math.max(1, Math.round(totalmem() / 2 ** 30)) };

  const rows = [];
  for (let i = 0; i < samples; i++) {
    if (i) await sleep(interval);
    const x = { t: new Date().toISOString(), cpuPct: null, fseventsdCpuPct: null, compressedPages: null, swapOuts: null, swapUsedMb: null, pressure: null, agents: null, tm: null };
    const ps = read('ps', 'ps');
    const parsed = ps === null ? null : parsePs(ps, ncpu);
    if (ps !== null && (parsed === null || !parsed.complete)) miss('ps', 'parse');
    if (parsed !== null) { x.cpuPct = parsed.cpuPct; x.fseventsdCpuPct = parsed.fseventsdCpuPct; x.agents = parsed.agents; }
    const vm = read('vm_stat', 'vm_stat');
    x.compressedPages = num(pick('vm_stat', vm, /Pages occupied by compressor:\s+(\d+)/));
    x.swapOuts = num(pick('vm_stat', vm, /Swapouts:\s+(\d+)/));
    x.swapUsedMb = num(pick('swapusage', read('swapusage', 'swapusage'), /used = ([\d.]+)M/));
    const pr = num(pick('pressure', read('pressure', 'pressure'), /^\s*(\d+)/));
    x.pressure = [1, 2, 4].includes(pr) ? pr : null;
    const st = read('tm_status', 'tm_status');
    if (st !== null) {
      x.tm = parseTm(st);
      if (x.tm === null) miss('tm_status', 'parse');
    }
    rows.push(x);
  }

  const lb = read('tm_latest', 'tm_latest');
  const stamps = lb === null ? [] : [...lb.matchAll(/(\d{4})-(\d{2})-(\d{2})-(\d{2})(\d{2})(\d{2})/g)];
  const lastStamp = stamps[stamps.length - 1];
  const latestBackupAt = lastStamp ? new Date(+lastStamp[1], +lastStamp[2] - 1, +lastStamp[3], +lastStamp[4], +lastStamp[5], +lastStamp[6]).toISOString() : (lb === null ? null : miss('tm_latest', 'parse'));
  const freeOf = (field, p) => {
    const out = read(field, 'df', p);
    const m = out === null ? null : (out.split('\n')[1] ?? '').match(/\s(\d+)\s+(\d+)\s+(\d+)\s+\d+%/);
    return m ? Math.round((+m[3] / (+m[2] + +m[3])) * 1000) / 10 : (out === null ? null : miss(field, 'parse'));
  };
  const dest = read('tm_dest', 'tm_dest');
  const mount = dest === null ? null : dest.match(/Mount Point\s*:\s*(\/.+)/)?.[1]?.trim() ?? null; // local use only, never stored
  const disk = { freePct: freeOf('df_data', '/System/Volumes/Data'), destFreePct: mount ? freeOf('df_dest', mount) : null };
  const exclusion = checks.map(({ label, path }, i) => {
    const field = `exclude_${i + 1}`; // short index, so a 32-character label can never overflow the field token
    const out = read(field, 'tm_excluded', path);
    return { label, excluded: out === null ? null : /\[Excluded\]/.test(out) ? true : /\[Included\]/.test(out) ? false : miss(field, 'parse') };
  });
  const snap = { schema: 1, capturedAt: new Date().toISOString(), ...(variable ? { variable } : {}), env, samples: rows, latestBackupAt, disk, exclusion, unknown };
  const errs = validateSnapshot(snap);
  if (errs.length) throw new Error(`snapshot failed privacy validation: ${errs[0]}`);
  return snap;
}

export async function main(argv, io = { out: (s) => process.stdout.write(s), err: (s) => process.stderr.write(s) }, source = realSource) {
  const opts = { samples: 3, interval: 10, checks: [] };
  try {
    for (let i = 0; i < argv.length; i += 2) {
      const [k, v] = [argv[i], argv[i + 1] ?? ''];
      if (k === '--samples') opts.samples = /^\d+$/.test(v) ? +v : NaN;
      else if (k === '--interval') opts.interval = /^\d+$/.test(v) ? +v : NaN;
      else if (k === '--variable') opts.variable = v;
      else if (k === '--check') { const m = v.match(/^([a-z0-9_-]{1,32})=(\/.+)$/); if (!m) throw new Error('--check needs label=/absolute/path'); opts.checks.push({ label: m[1], path: m[2] }); }
      else throw new Error('usage: collect.mjs [--samples 1-12] [--interval 5-60] [--variable token] [--check label=/path]');
    }
    if (!(opts.samples >= 1 && opts.samples <= 12)) throw new Error('--samples must be 1 to 12');
    if (!(opts.interval >= 5 && opts.interval <= 60)) throw new Error('--interval must be 5 to 60');
    io.out(`${JSON.stringify(await collect(opts, source), null, 2)}\n`);
    return 0;
  } catch (e) { io.err(`collect: ${e.message}\n`); return 2; }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2)).then((c) => { process.exitCode = c; });
