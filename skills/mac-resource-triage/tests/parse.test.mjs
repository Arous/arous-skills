import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePs } from '../scripts/parse.mjs';

const row = (pid, ppid, cpu, rss, name) => ` ${pid} ${ppid} ${cpu} ${rss} /opt/bin/${name}`;
const text = (...rows) => rows.join('\n');

test('normal: fseventsd, system total and agents come out of a complete listing', () => {
  const r = parsePs(text(row(1, 0, 1, 10, 'launchd'), row(2, 1, 12.5, 10, 'fseventsd'), row(3, 1, 0.5, 100, 'omp')), 4);
  assert.equal(r.complete, true);
  assert.equal(r.fseventsdCpuPct, 12.5);
  assert.equal(r.cpuPct, 3.5);
  assert.deepEqual(Object.keys(r.agents), ['omp']);
  assert.equal(r.agents.omp.instances, 1);
});

test('boundary: omp matches by exact executable name only; lookalikes are not counted', () => {
  const r = parsePs(text(row(1, 0, 0, 1, 'fseventsd'), row(2, 1, 0, 1, 'omp'), row(3, 1, 0, 1, 'omp-helper'), row(4, 1, 0, 1, 'ompd'), row(5, 1, 0, 1, 'Comp'), row(6, 2, 0, 1, 'omp')), 1);
  assert.equal(r.agents.omp.instances, 1); // pid 6 is a helper under pid 2
  assert.deepEqual(Object.keys(r.agents), ['omp']);
});

test('failure: a missing fseventsd row is null, not 0, and an explicit zero stays 0', () => {
  assert.equal(parsePs(text(row(1, 0, 3, 1, 'launchd')), 1).fseventsdCpuPct, null);
  assert.equal(parsePs(text(row(1, 0, 0, 1, 'fseventsd')), 1).fseventsdCpuPct, 0);
});

test('failure: an incomplete row nulls the totals and a damaged fseventsd row is not read as 0', () => {
  const r = parsePs(text(row(1, 0, 3, 1, 'launchd'), ' 2 1 ? ? /usr/libexec/fseventsd', row(3, 1, 0.5, 100, 'omp')), 4);
  assert.equal(r.complete, false);
  assert.equal(r.fseventsdCpuPct, null);
  assert.equal(r.cpuPct, null);
  assert.equal(r.agents, null);
  const other = parsePs(text(row(1, 0, 1, 1, 'fseventsd'), ' 9 1 ? ? thing'), 1);
  assert.equal(other.fseventsdCpuPct, 1); // an intact fseventsd row still counts
  assert.equal(other.cpuPct, null);
});

test('failure: wholly unparseable or empty ps is null for the caller to mark unknown', () => {
  assert.equal(parsePs('', 4), null);
  assert.equal(parsePs('\n\n', 4), null);
  assert.equal(parsePs('ps: operation not permitted\nnothing here', 4), null);
});
