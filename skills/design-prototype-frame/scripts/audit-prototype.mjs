#!/usr/bin/env node
import * as fs from 'node:fs';
import path from 'node:path';

const MAX_BYTES = 524288; // 512 KB

function parseArgs(argv) {
  const opts = { file: null, strictNoSelect: false, forbidInDevice: null, json: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--strict-no-select') opts.strictNoSelect = true;
    else if (a === '--json') opts.json = true;
    else if (a === '--forbid-in-device') {
      const next = argv[++i];
      if (!next) throw new Error('--forbid-in-device requires a regex pattern');
      opts.forbidInDevice = new RegExp(next, 'i');
    } else if (a.startsWith('-')) {
      throw new Error(`Unknown flag: ${a}`);
    } else if (!opts.file) {
      opts.file = a;
    } else {
      throw new Error(`Unexpected extra argument: ${a}`);
    }
  }
  if (!opts.file) {
    throw new Error('Usage: audit-prototype.mjs <html-file> [--strict-no-select] [--forbid-in-device <regex>] [--json]');
  }
  return opts;
}

function stripCssComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

function extractStyleBlocks(html) {
  const blocks = [];
  for (const m of html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) {
    blocks.push(m[1]);
  }
  return blocks.join('\n');
}

function stripHtmlCommentsAndScripts(html) {
  return html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
}

function findDeviceFrameRanges(markup) {
  const openRe = /<([a-z][a-z0-9-]*)\b[^>]*\b(?:data-device-frame(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?|class\s*=\s*(?:"[^"]*\bpa-device\b[^"]*"|'[^']*\bpa-device\b[^']*'))[^>]*>/gi;
  const tagRe = /<\/?([a-z][a-z0-9-]*)\b[^>]*\/?>/gi;
  const openMatches = [...markup.matchAll(openRe)];
  const tagMatches = [...markup.matchAll(tagRe)];
  const ranges = [];
  let skipUntil = 0;

  for (const m of openMatches) {
    const start = m.index;
    if (start < skipUntil) continue;
    const tag = m[1].toLowerCase();
    const openEnd = start + m[0].length;
    let depth = 1;
    let closed = false;

    for (const tm of tagMatches) {
      if (tm.index < openEnd) continue;
      const full = tm[0];
      const name = tm[1].toLowerCase();
      if (name !== tag) continue;
      if (full.endsWith('/>')) continue;
      if (full.startsWith('</')) depth -= 1;
      else depth += 1;
      if (depth === 0) {
        const end = tm.index + full.length;
        ranges.push({ start, end, content: markup.slice(openEnd, tm.index) });
        skipUntil = end;
        closed = true;
        break;
      }
    }

    if (!closed) {
      ranges.push({ start, end: markup.length, content: markup.slice(openEnd) });
      skipUntil = markup.length;
    }
  }
  return ranges;
}

function auditHtml(html, bytes, opts) {
  const findings = [];
  const push = (id, severity, message) => findings.push({ id, severity, message });

  if (bytes >= MAX_BYTES) {
    push('size-limit', 'error', `File size ${bytes} bytes exceeds < 512 KB (${MAX_BYTES} bytes) limit`);
  }

  const css = stripCssComments(extractStyleBlocks(html));
  const markup = stripHtmlCommentsAndScripts(html);
  const inlineStyles = [...markup.matchAll(/\bstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)].map((m) => m[1] || m[2]).join('\n');
  const allCss = `${css}\n${inlineStyles}`;

  // External resource URLs (ignore plain text citations or SVG xmlns namespace strings).
  const extPatterns = [
    { re: /\b(?:src|href|data|poster)\s*=\s*["']\s*https?:\/\/[^"']+/gi, label: 'HTML resource attribute' },
    { re: /@import\s+(?:url\(\s*)?["']?\s*https?:\/\//gi, label: 'CSS @import' },
    { re: /url\(\s*["']?\s*https?:\/\//gi, label: 'CSS url()' },
    { re: /\bfetch\s*\(\s*["'`]\s*https?:\/\//gi, label: 'JS fetch call' },
    { re: /new\s+WebSocket\s*\(\s*["'`]\s*wss?:\/\//gi, label: 'JS WebSocket call' },
  ];
  for (const { re, label } of extPatterns) {
    const target = label.startsWith('JS') ? html.replace(/<!--[\s\S]*?-->/g, '') : (label.startsWith('CSS') ? css : markup);
    const matches = target.match(re);
    if (matches) push('external-url', 'error', `Found external ${label}: ${matches[0].slice(0, 80)}`);
  }

  // Zero 100vh CSS declarations.
  if (/(^|[;{\s])[^;{}]*:\s*[^;{}]*\b100vh\b/i.test(allCss)) {
    push('no-100vh', 'error', 'Found forbidden 100vh CSS declaration (breaks Orca inline embed height)');
  }

  // Flush html / body rules (no max-width or horizontal padding directly on html/body).
  const rootRuleRe = /(?:^|[},])\s*(html|body)(?:\s*,\s*(?:html|body))*\s*\{([^}]*)\}/gi;
  for (const rm of css.matchAll(rootRuleRe)) {
    const decl = rm[2];
    if (/\bmax-width\s*:/i.test(decl)) {
      push('flush-root', 'error', `Root rule (${rm[1]}) must not set max-width`);
    }
    const padMatch = decl.match(/\bpadding(?:-left|-right|-inline)?\s*:\s*([^;]+)/i);
    if (padMatch) {
      const val = padMatch[1].trim();
      const nonZeroPx = /[1-9]\d*(?:\.\d+)?(?:px|rem|em|%)/.test(val);
      if (nonZeroPx) push('flush-root', 'error', `Root rule (${rm[1]}) must not set non-zero horizontal padding (${val})`);
    }
  }

  // Device frame presence and isolation.
  const frames = findDeviceFrameRanges(markup);
  if (frames.length === 0) {
    push('device-frame', 'error', 'Missing device frame container (.pa-device or [data-device-frame])');
  } else {
    let outside = markup;
    for (const f of [...frames].sort((a, b) => b.start - a.start)) {
      outside = outside.slice(0, f.start) + outside.slice(f.end);
    }
    const hasSvgOutside = /<svg\b[^>]*>/i.test(outside);
    const hasNotesOutside = /(?:data-annotations|data-target|anno|callout|leader|note)/i.test(outside);
    if (!hasSvgOutside || !hasNotesOutside) {
      push('external-annotations', 'error', 'Missing external annotation container or SVG leader-line layer outside device frame');
    }

    for (const f of frames) {
      if (opts.forbidInDevice) {
        const hit = f.content.match(opts.forbidInDevice);
        if (hit) {
          push('device-meta-leak', 'error', `Forbidden metadata/identifier leaked inside device frame: "${hit[0]}"`);
        }
      }
      if (/\bdata-annotations\b|\bdata-harness\b/i.test(f.content)) {
        push('device-meta-leak', 'error', 'Harness or annotation attribute found inside device frame');
      }
    }
  }

  if (opts.strictNoSelect && /<select\b/i.test(markup)) {
    push('no-native-select', 'error', 'Found native <select> element (--strict-no-select)');
  }

  const errors = findings.filter((f) => f.severity === 'error');
  return {
    ok: errors.length === 0,
    file: path.resolve(opts.file),
    bytes,
    device_frames: frames.length,
    errors: errors.length,
    findings,
  };
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const buf = fs.readFileSync(opts.file);
  const report = auditHtml(buf.toString('utf8'), buf.byteLength, opts);
  if (opts.json) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  } else if (report.ok) {
    console.log(`PASS ${path.basename(report.file)} (${report.bytes} B, frames=${report.device_frames}, errors=0)`);
  } else {
    console.error(`FAIL ${path.basename(report.file)} (${report.bytes} B, errors=${report.errors}):`);
    for (const f of report.findings) console.error(`  [${f.id}] ${f.message}`);
  }
  if (!report.ok) process.exitCode = 1;
}

try {
  main();
} catch (err) {
  console.error(`audit-prototype error: ${err.message}`);
  process.exit(2);
}
