import { execFileSync } from 'node:child_process';

// Fixed read-only queries, each with a literal command and argument list. Nothing else can run:
// an unknown query name throws before any process starts. Only df and isexcluded take a local path.
const OPTS = { encoding: 'utf8', timeout: 10000, stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 16 * 1024 * 1024 };
export const QUERIES = {
  ps: () => execFileSync('ps', ['-axo', 'pid=,ppid=,pcpu=,rss=,comm='], OPTS),
  vm_stat: () => execFileSync('vm_stat', [], OPTS),
  swapusage: () => execFileSync('sysctl', ['-n', 'vm.swapusage'], OPTS),
  pressure: () => execFileSync('sysctl', ['-n', 'kern.memorystatus_vm_pressure_level'], OPTS),
  osversion: () => execFileSync('sysctl', ['-n', 'kern.osproductversion'], OPTS),
  tm_status: () => execFileSync('tmutil', ['status'], OPTS),
  tm_latest: () => execFileSync('tmutil', ['latestbackup'], OPTS),
  tm_dest: () => execFileSync('tmutil', ['destinationinfo'], OPTS),
  df: (p) => execFileSync('df', ['-k', p], OPTS),
  tm_excluded: (p) => execFileSync('tmutil', ['isexcluded', p], OPTS),
};
export const realSource = { read(query, arg) {
  if (!Object.hasOwn(QUERIES, query)) throw new Error('refused: query is not on the read-only list');
  if (arg !== undefined && !(typeof arg === 'string' && arg.startsWith('/'))) throw new Error('refused: argument must be an absolute path');
  return QUERIES[query](arg);
} };
