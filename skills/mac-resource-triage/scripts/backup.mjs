import { LIMITS } from './findings.mjs';

// Backup outcome from the last sample; thinning is never copy progress or success, and nothing is extrapolated.
export function timeMachine(before, after) {
  const cur = after ?? before;
  const last = cur.samples[cur.samples.length - 1].tm;
  if (!last) return { phase: null, outcome: 'unknown', percentRaw: null };
  const percentRaw = last.percentRaw;
  const done = (outcome) => ({ phase: last.phase, outcome, percentRaw });
  if (!last.running) {
    if (!after) return done('idle');
    if (!before.latestBackupAt || !after.latestBackupAt) return done('unknown');
    return done(Date.parse(after.latestBackupAt) > Date.parse(before.latestBackupAt) ? 'completed' : 'idle-no-new-backup');
  }
  if (last.phase === 'thinning') return done('thinning'); // thinning is neither copy progress nor success
  if (last.phase === 'finalizing') return done('finalizing');
  if (last.phase === 'copying') {
    const tms = cur.samples.map((x) => x.tm);
    const allCopy = tms.length >= LIMITS.minSamples && tms.every((t) => t && t.running && t.phase === 'copying' && t.bytesCopied !== null);
    // every sample must match: a mid-window advance that returns to the first value is still movement
    return done(allCopy && new Set(tms.map((t) => t.bytesCopied)).size === 1 ? 'no-observed-progress' : 'copying');
  }
  return done('running-other');
}

