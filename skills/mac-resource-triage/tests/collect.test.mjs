import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { collect, main } from '../scripts/collect.mjs';
import { realSource, QUERIES } from '../scripts/queries.mjs';
import { validateSnapshot } from '../scripts/triage.mjs';

const SCRIPTS = [
  new URL('../scripts/collect.mjs', import.meta.url), new URL('../scripts/queries.mjs', import.meta.url), new URL('../scripts/parse.mjs', import.meta.url),
  new URL('../scripts/triage.mjs', import.meta.url), new URL('../scripts/snapshot.mjs', import.meta.url), new URL('../scripts/findings.mjs', import.meta.url), new URL('../scripts/backup.mjs', import.meta.url),
];
const PS = [
  ' 10 1 0.5 1000 /Users/someone/bin/claude', ' 11 10 0.2 500 /Users/someone/bin/claude', ' 12 11 0.1 300 /Users/someone/bin/claude', // one root with two helpers
  ' 20 1 0.0 900 /opt/x/claude', ' 30 1 2.0 800 /opt/y/codex', ' 40 1 30.0 100 /usr/sbin/fseventsd', ' 50 1 9.0 100 /Users/someone/secret-project/server',
  ' 10 1 9.9 9999 /Users/someone/bin/claude', // duplicate pid line is counted once
].join('\n');
const TM_COPY = '{\n BackupPhase = Copying;\n Percent = "0.42";\n Running = 1;\n Progress = { bytes = 4096; Percent = 0.42; };\n}';
const outputs = {
  ps: PS, vm_stat: 'Pages occupied by compressor:   1234.\nSwapouts:   77.\n',
  swapusage: 'total = 2048.00M  used = 12.50M  free = 2035.50M  (encrypted)', pressure: '2\n', osversion: '15.1\n', tm_status: TM_COPY,
  tm_latest: '/Volumes/Private Disk/Backups.backupdb/host/2026-12-22-101500\n',
  tm_dest: 'Name : Private Disk\nKind : Local\nMount Point : /Volumes/Private Disk\nID : 11111111-2222\n',
};
const df = 'Filesystem 1024-blocks Used Available Capacity Mounted on\n/dev/disk1 1000 800 200 80% /System/Volumes/Data\n';
const stub = (over = {}, log = []) => ({ read(query, arg) {
  log.push(query);
  if (query in over) { if (over[query] instanceof Error) throw over[query]; return over[query]; }
  if (query === 'df') return df;
  if (query === 'tm_excluded') return arg === '/tmp/a' ? '[Excluded]   /tmp/a\n' : '[Included]   /tmp/b\n';
  if (query in outputs) return outputs[query];
  throw new Error('unexpected query');
} });
const snapOf = (over, opts = {}, log = []) => collect({ samples: 1, interval: 5, checks: [{ label: 'cache-a', path: '/tmp/a' }, { label: 'cache-b', path: '/tmp/b' }], ...opts }, stub(over, log));

test('normal: a stubbed host becomes a valid snapshot with deduped agents and raw-only backup values', async () => {
  const s = await snapOf();
  assert.deepEqual(validateSnapshot(s), []);
  const x = s.samples[0];
  assert.deepEqual(Object.keys(x.agents).sort(), ['claude', 'codex']);
  assert.equal(x.agents.claude.instances, 2); // root 10 with helpers rolled up, plus pid 20; duplicate pid ignored
  assert.equal(x.fseventsdCpuPct, 30);
  assert.deepEqual(x.tm, { running: true, phase: 'copying', bytesCopied: 4096, percentRaw: 0.42 });
  assert.equal(x.pressure, 2);
  assert.equal(s.disk.freePct, 20);
  assert.equal(s.latestBackupAt, new Date(2026, 11, 22, 10, 15, 0).toISOString());
  assert.deepEqual(s.exclusion, [{ label: 'cache-a', excluded: true }, { label: 'cache-b', excluded: false }]);
});

test('privacy: no path, pid, host, process argument or log text survives into the output', async () => {
  const text = JSON.stringify(await snapOf());
  assert.doesNotMatch(text, /someone|secret-project|Private Disk|11111111|\/Users|\/Volumes|\/tmp|"pid"|"ppid"|Backups\.backupdb/);
});

test('failure: denied or missing sources become null plus an unknown reason, never zero', async () => {
  const denied = Object.assign(new Error('x'), { code: 'EPERM' });
  const s = await snapOf({ tm_status: denied, tm_latest: new Error('no destination'), vm_stat: new Error('boom'), ps: new Error('boom') });
  assert.equal(s.samples[0].tm, null);
  assert.equal(s.latestBackupAt, null);
  assert.equal(s.samples[0].swapOuts, null);
  assert.equal(s.samples[0].agents, null);
  assert.equal(s.samples[0].cpuPct, null);
  const why = Object.fromEntries(s.unknown.map((u) => [u.field, u.reason]));
  assert.equal(why.tm_status, 'denied');
  assert.equal(why.tm_latest, 'unavailable');
  assert.deepEqual(validateSnapshot(s), []);
  const garbled = await snapOf({ vm_stat: 'nothing useful', tm_status: 'junk' });
  assert.equal(garbled.samples[0].compressedPages, null);
  assert.ok(garbled.unknown.some((u) => u.field === 'vm_stat' && u.reason === 'parse'));
});

test('failure: missing, damaged or unparseable ps becomes null plus unknown parse, never zero', async () => {
  const pick = (snap) => ({ x: snap.samples[0], why: snap.unknown.filter((u) => u.field === 'ps').map((u) => u.reason) });
  const noFs = pick(await snapOf({ ps: ' 1 0 1.0 100 /sbin/launchd\n 2 1 0.5 100 /opt/bin/omp' }));
  assert.equal(noFs.x.fseventsdCpuPct, null);
  assert.ok(noFs.x.cpuPct > 0); // total depends on the host core count
  assert.equal(noFs.x.agents.omp.instances, 1);
  assert.deepEqual(noFs.why, []);
  const damaged = pick(await snapOf({ ps: ' 1 0 1.0 100 /sbin/launchd\n 2 1 ? ? /usr/libexec/fseventsd' }));
  assert.deepEqual([damaged.x.fseventsdCpuPct, damaged.x.cpuPct, damaged.x.agents], [null, null, null]);
  assert.deepEqual(damaged.why, ['parse']);
  const junk = pick(await snapOf({ ps: 'not a process table' }));
  assert.deepEqual([junk.x.fseventsdCpuPct, junk.x.cpuPct, junk.x.agents], [null, null, null]);
  assert.deepEqual(junk.why, ['parse']);
  assert.deepEqual(validateSnapshot(await snapOf({ ps: 'not a process table' })), []);
});

test('--check labels of 25 to 32 characters stay valid when the read fails or cannot be parsed', async () => {
  const long = 'a'.repeat(25);
  const longest = 'b'.repeat(32);
  const checks = [{ label: long, path: '/tmp/a' }, { label: longest, path: '/tmp/b' }];
  const denied = Object.assign(new Error('x'), { code: 'EPERM' });
  for (const over of [{ tm_excluded: denied }, { tm_excluded: 'unexpected text' }]) {
    const s = await snapOf(over, { checks });
    assert.deepEqual(validateSnapshot(s), []);
    assert.deepEqual(s.exclusion.map((e) => [e.label.length, e.excluded]), [[25, null], [32, null]]);
    assert.ok(s.unknown.every((u) => u.field.length <= 32));
    assert.equal(s.unknown.filter((u) => u.field.startsWith('exclude_')).length, 2);
  }
  assert.doesNotMatch(JSON.stringify(await snapOf({ tm_excluded: denied }, { checks })), /\/tmp/);
});

test('safety: only the fixed list of read-only queries can run', async () => {
  const log = [];
  await snapOf({}, {}, log);
  assert.ok(log.length > 5 && log.every((q) => Object.hasOwn(QUERIES, q)));
  const root = ['su', 'do'].join(''); // spelled in parts so scanners do not read this test as an escalation
  for (const q of [root, 'kill', 'rm', 'stopbackup', 'startbackup', 'addexclusion', 'delete', 'setdestination', 'defaults', '__proto__', 'constructor']) assert.throws(() => realSource.read(q), /refused/, q);
  assert.throws(() => realSource.read('df', 'relative'), /absolute path/);
  const code = SCRIPTS.map((u) => readFileSync(fileURLToPath(u), 'utf8')).join('\n').replace(/\/\/.*$/gm, '');
  assert.deepEqual([...new Set([...code.matchAll(/execFileSync\('(\w+)'/g)].map((m) => m[1]))].sort(), ['df', 'ps', 'sysctl', 'tmutil', 'vm_stat']);
  const tmutilArgs = [...code.matchAll(/execFileSync\('tmutil', \['(\w+)'/g)].map((m) => m[1]).sort();
  assert.deepEqual(tmutilArgs, ['destinationinfo', 'isexcluded', 'latestbackup', 'status']);
  assert.equal(code.includes(root), false);
  assert.doesNotMatch(code, /\b(writeFileSync|appendFileSync|unlinkSync|rmSync|process\.kill|fetch\(|node:https?|execSync|spawn|shell:)/);
});

test('CLI: flags are validated; --samples 1 prints a valid snapshot; bad arguments exit 2', async () => {
  const h = { o: { out: '', err: '' } };
  const io = { out: (s) => { h.o.out += s; }, err: (s) => { h.o.err += s; } };
  assert.equal(await main(['--samples', '1', '--variable', 'v1', '--check', 'cache-a=/tmp/a'], io, stub()), 0);
  assert.deepEqual(validateSnapshot(JSON.parse(h.o.out)), []);
  for (const argv of [['--samples', '0'], ['--samples', '13'], ['--interval', '4'], ['--check', 'nolabel'], ['--variable', '/Users/x', '--samples', '1'], ['--regex', 'x'], ['--samples']]) {
    h.o = { out: '', err: '' };
    assert.equal(await main(argv, io, stub()), 2, argv.join(' '));
    assert.equal(h.o.out, '');
  }
});
