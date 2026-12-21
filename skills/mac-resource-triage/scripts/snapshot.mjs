// Strict snapshot schema: tokens, ISO times, and numbers only. Paths, ids, and log text cannot pass.
export const AGENT_LABELS = ['omp', 'claude', 'codex', 'gemini', 'opencode'];
const TOKEN = /^[a-z0-9_-]{1,32}$/;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;
const PHASES = ['copying', 'thinning', 'finalizing', 'idle', 'other'];
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const num = (v, lo, hi, int) => v === null || (Number.isFinite(v) && v >= lo && v <= hi && (!int || Number.isInteger(v)));
const iso = (v) => typeof v === 'string' && ISO.test(v) && !Number.isNaN(Date.parse(v));
// Returns error strings that name fields only, never input values (no echo of paths, ids, or logs).
export function validateSnapshot(s) {
  const errs = [];
  const shape = (v, path, keys) => {
    if (!isObj(v)) { errs.push(`${path} must be an object`); return false; }
    if (Object.keys(v).some((k) => !keys.includes(k))) errs.push(`${path} has a field that is not allowed (name withheld)`);
    return true;
  };
  const check = (ok, msg) => { if (!ok) errs.push(msg); };
  if (!shape(s, 'snapshot', ['schema', 'capturedAt', 'variable', 'env', 'samples', 'latestBackupAt', 'disk', 'exclusion', 'unknown'])) return errs;
  check(s.schema === 1, 'schema must be 1');
  check(iso(s.capturedAt), 'capturedAt must be an ISO UTC timestamp');
  check(s.variable === undefined || (typeof s.variable === 'string' && TOKEN.test(s.variable)), 'variable must be one token [a-z0-9_-]');
  if (shape(s.env, 'env', ['arch', 'osMajor', 'ncpu', 'memGb'])) {
    check(typeof s.env.arch === 'string' && TOKEN.test(s.env.arch), 'env.arch must be a token');
    check(num(s.env.osMajor, 1, 99, true) && num(s.env.memGb, 1, 4096, true) && num(s.env.ncpu, 1, 1024, true) && s.env.ncpu !== null, 'env numbers out of range');
  }
  if (!Array.isArray(s.samples) || s.samples.length < 1 || s.samples.length > 12) errs.push('samples must hold 1 to 12 entries');
  else {
    let prev = -Infinity;
    s.samples.forEach((x, i) => {
      const p = `samples[${i}]`;
      if (!shape(x, p, ['t', 'cpuPct', 'fseventsdCpuPct', 'compressedPages', 'swapOuts', 'swapUsedMb', 'pressure', 'agents', 'tm'])) return;
      check(iso(x.t), `${p}.t must be an ISO UTC timestamp`);
      const t = Date.parse(x.t);
      check(t > prev, `${p}.t must be strictly later than the previous sample`);
      prev = t;
      check(num(x.cpuPct, 0, 100) && num(x.fseventsdCpuPct, 0, 1000), `${p} cpu out of range`);
      check(num(x.compressedPages, 0, 1e12, true) && num(x.swapOuts, 0, 1e15, true) && num(x.swapUsedMb, 0, 1e9), `${p} memory counters out of range`);
      check(x.pressure === null || [1, 2, 4].includes(x.pressure), `${p}.pressure must be 1, 2, 4 or null`);
      if (x.agents !== null) {
        if (shape(x.agents, `${p}.agents`, AGENT_LABELS)) for (const [l, a] of Object.entries(x.agents)) {
          if (shape(a, `${p}.agents.${l}`, ['instances', 'cpuPct', 'rssKb'])) check(Number.isInteger(a.instances) && a.instances >= 1 && num(a.cpuPct, 0, 1e5) && a.cpuPct !== null && num(a.rssKb, 0, 1e10, true) && a.rssKb !== null, `${p}.agents.${l} out of range`);
        }
      }
      if (x.tm !== null && shape(x.tm, `${p}.tm`, ['running', 'phase', 'bytesCopied', 'percentRaw'])) {
        check(typeof x.tm.running === 'boolean', `${p}.tm.running must be boolean`);
        check(x.tm.phase === null || PHASES.includes(x.tm.phase), `${p}.tm.phase is not a known phase`);
        check(num(x.tm.bytesCopied, 0, 1e18, true) && num(x.tm.percentRaw, -1, 100), `${p}.tm numbers out of range`);
      }
    });
    if (iso(s.capturedAt) && prev > Date.parse(s.capturedAt)) errs.push('capturedAt must not precede the last sample');
  }
  check(s.latestBackupAt === null || iso(s.latestBackupAt), 'latestBackupAt must be an ISO UTC timestamp or null');
  if (shape(s.disk, 'disk', ['freePct', 'destFreePct'])) check(num(s.disk.freePct, 0, 100) && num(s.disk.destFreePct, 0, 100), 'disk percentages out of range');
  if (!Array.isArray(s.exclusion) || s.exclusion.length > 16) errs.push('exclusion must be a list of at most 16 entries');
  else s.exclusion.forEach((e, i) => { if (shape(e, `exclusion[${i}]`, ['label', 'excluded'])) check(typeof e.label === 'string' && TOKEN.test(e.label) && (e.excluded === null || typeof e.excluded === 'boolean'), `exclusion[${i}] invalid`); });
  if (!Array.isArray(s.unknown) || s.unknown.length > 32) errs.push('unknown must be a list of at most 32 entries');
  else s.unknown.forEach((u, i) => { if (shape(u, `unknown[${i}]`, ['field', 'reason'])) check(typeof u.field === 'string' && TOKEN.test(u.field) && ['denied', 'unavailable', 'parse'].includes(u.reason), `unknown[${i}] invalid`); });
  return errs;
}

