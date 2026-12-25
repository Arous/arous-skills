#!/usr/bin/env node
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { auditPath } from './audit.mjs';
import { detectProjectMode } from './detect.mjs';

export { auditPath, detectProjectMode };

export function parseArgs(argv) {
  const args = argv.slice(2);
  if (args.length === 0) {
    throw new Error('Missing command. Expected "detect <dir>" or "audit <target> --mode <greenfield|brownfield>".');
  }
  const command = args[0];
  if (command !== 'detect' && command !== 'audit') {
    throw new Error(`Unknown command '${command}'. Expected "detect" or "audit".`);
  }

  const positionals = [];
  let mode = '';
  let format = 'json';
  const allowPrefixes = [];

  for (let i = 1; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--mode') {
      mode = args[++i] ?? '';
      if (!mode) throw new Error('Missing value for --mode.');
    } else if (arg === '--format') {
      format = args[++i] ?? '';
      if (format !== 'json' && format !== 'text') {
        throw new Error(`Invalid --format '${format}'. Expected 'json' or 'text'.`);
      }
    } else if (arg === '--allow-prefix') {
      const prefix = args[++i] ?? '';
      if (!prefix) throw new Error('Missing value for --allow-prefix.');
      allowPrefixes.push(prefix);
    } else if (arg.startsWith('--')) {
      throw new Error(`Unknown flag '${arg}'.`);
    } else {
      positionals.push(arg);
    }
  }

  if (positionals.length !== 1) {
    throw new Error(`Expected exactly 1 target path for '${command}', got ${positionals.length}.`);
  }
  if (command === 'audit' && mode !== 'greenfield' && mode !== 'brownfield') {
    throw new Error('audit requires --mode greenfield or --mode brownfield.');
  }
  return { command, target: positionals[0], mode, format, allowPrefixes };
}

function formatDetectText(result) {
  const lines = [
    `Mode: ${result.mode} (confidence: ${result.confidence})`,
    `Recommended strategy: ${result.recommendedStrategy}`,
    `Scanned files: ${result.scannedFiles}`,
    `Signals (${result.signals.length}):`,
  ];
  for (const s of result.signals) {
    lines.push(`  - ${s.kind}${s.detail ? `: ${s.detail}` : ''}${s.path ? ` (${s.path})` : ''}`);
  }
  return lines.join('\n');
}

function formatAuditText(result) {
  const lines = [
    `Audit: ${result.passed ? 'PASS' : 'FAIL'} (${result.mode})`,
    `Scanned files: ${result.scannedFiles} (token files skipped for literals: ${result.tokenFilesSkippedForLiterals})`,
    `Errors: ${result.errorCount} · Warnings: ${result.warningCount}`,
  ];
  if (result.mode === 'greenfield') lines.push(`M3 token usages: ${result.m3TokenUsages}`);
  for (const f of result.findings) {
    lines.push(`  [${f.severity}] ${f.rule} ${f.file}:${f.line} — ${f.message}`);
  }
  return lines.join('\n');
}

export async function main(argv = process.argv) {
  let parsed;
  try {
    parsed = parseArgs(argv);
  } catch (err) {
    console.error(`ERROR: ${err.message}`);
    return 2;
  }

  try {
    if (parsed.command === 'detect') {
      const result = await detectProjectMode(parsed.target);
      console.log(parsed.format === 'text' ? formatDetectText(result) : JSON.stringify(result, null, 2));
      return 0;
    }

    const result = await auditPath(parsed.target, {
      mode: parsed.mode,
      allowPrefixes: parsed.allowPrefixes,
    });
    console.log(parsed.format === 'text' ? formatAuditText(result) : JSON.stringify(result, null, 2));
    return result.passed ? 0 : 1;
  } catch (err) {
    console.error(`ERROR: ${err.message}`);
    return 2;
  }
}

const isEntrypoint = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isEntrypoint) {
  main(process.argv).then((code) => {
    process.exitCode = code;
  });
}
