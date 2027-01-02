import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const scriptPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../scripts/audit-prototype.mjs');

function runAudit(html, extraArgs = []) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dpf-test-'));
  const file = path.join(dir, 'proto.html');
  fs.writeFileSync(file, html, 'utf8');
  try {
    return spawnSync(process.execPath, [scriptPath, file, ...extraArgs], { encoding: 'utf8' });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const VALID_HTML = `<!doctype html><html><head><style>
/* Comment mentioning 100vh must be ignored */
html,body{margin:0;padding:0}
.stage{position:relative}
.pa-device{width:375px;height:812px}
</style></head><body>
<div class="stage">
  <aside data-annotations><div data-target="hero">DB mapping note</div></aside>
  <div class="pa-device"><main id="hero">Real UI only</main></div>
  <svg class="leaders"></svg>
</div>
</body></html>`;

test('passes a valid self-contained isolated prototype', () => {
  const res = runAudit(VALID_HTML, ['--strict-no-select', '--forbid-in-device', 'paper_references', '--json']);
  assert.equal(res.status, 0, res.stderr || res.stdout);
  const out = JSON.parse(res.stdout);
  assert.equal(out.ok, true);
  assert.equal(out.device_frames, 1);
  assert.equal(out.errors, 0);
});

test('fails on external URLs, 100vh, non-flush body, and native select', () => {
  const bad = `<!doctype html><html><head><style>
    body { max-width: 960px; padding: 16px; height: 100vh; background: url(https://cdn.example.com/a.png); }
  </style></head><body>
    <script src="https://cdn.example.com/app.js"></script>
    <div class="pa-device"><select><option>x</option></select></div>
    <aside data-annotations></aside><svg></svg>
  </body></html>`;
  const res = runAudit(bad, ['--strict-no-select', '--json']);
  assert.equal(res.status, 1);
  const ids = new Set(JSON.parse(res.stdout).findings.map((f) => f.id));
  assert.ok(ids.has('external-url'));
  assert.ok(ids.has('no-100vh'));
  assert.ok(ids.has('flush-root'));
  assert.ok(ids.has('no-native-select'));
});

test('fails when forbidden metadata leaks inside device frame', () => {
  const leaked = VALID_HTML.replace('Real UI only', 'table: paper_references');
  const res = runAudit(leaked, ['--forbid-in-device', 'paper_references', '--json']);
  assert.equal(res.status, 1);
  const ids = new Set(JSON.parse(res.stdout).findings.map((f) => f.id));
  assert.ok(ids.has('device-meta-leak'));
});

test('fails when device frame or external SVG leader layer is missing', () => {
  const noFrame = '<!doctype html><html><body><div>No frame</div></body></html>';
  const res1 = runAudit(noFrame, ['--json']);
  assert.equal(res1.status, 1);
  assert.ok(JSON.parse(res1.stdout).findings.some((f) => f.id === 'device-frame'));

  const noSvg = '<!doctype html><html><body><div class="pa-device">UI</div><aside data-annotations>note</aside></body></html>';
  const res2 = runAudit(noSvg, ['--json']);
  assert.equal(res2.status, 1);
  assert.ok(JSON.parse(res2.stdout).findings.some((f) => f.id === 'external-annotations'));
});

const exampleProto = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../assets/example-prototype.html');

test('bundled example prototype passes strict audit', () => {
  const res = spawnSync(process.execPath, [scriptPath, exampleProto, '--strict-no-select', '--json'], { encoding: 'utf8' });
  assert.equal(res.status, 0, res.stderr || res.stdout);
  const out = JSON.parse(res.stdout);
  assert.equal(out.ok, true);
  assert.equal(out.device_frames, 1);
  assert.equal(out.errors, 0);
});

test('balanced nested div parsing catches leak inside nested element and ignores note outside', () => {
  const nestedOk = `<!doctype html><html><head><style>html,body{margin:0;padding:0}</style></head><body>
    <div class="pa-device"><div class="outer"><div class="inner">Clean UI</div></div></div>
    <aside data-annotations>paper_references note stays outside</aside><svg></svg>
  </body></html>`;
  const okRes = runAudit(nestedOk, ['--forbid-in-device', 'paper_references', '--json']);
  assert.equal(okRes.status, 0, okRes.stdout + okRes.stderr);

  const nestedLeak = nestedOk.replace('Clean UI', 'paper_references leak');
  const failRes = runAudit(nestedLeak, ['--forbid-in-device', 'paper_references', '--json']);
  assert.equal(failRes.status, 1, failRes.stdout + failRes.stderr);
  assert.ok(JSON.parse(failRes.stdout).findings.some((f) => f.id === 'device-meta-leak'));
});

test('fails when prototype exceeds 512 KB limit', () => {
  const huge = VALID_HTML + '<!-- ' + 'x'.repeat(530000) + ' -->';
  const res = runAudit(huge, ['--json']);
  assert.equal(res.status, 1);
  assert.ok(JSON.parse(res.stdout).findings.some((f) => f.id === 'size-limit'));
});
