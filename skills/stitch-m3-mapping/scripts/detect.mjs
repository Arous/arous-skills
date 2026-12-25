import * as fs from 'node:fs/promises';
import path from 'node:path';
import {
  BROWNFIELD_UI_DEPS,
  CSS_VAR_DECL_RE,
  M3_PACKAGES,
  STYLE_EXTS,
  stripCssAndBlockComments,
  walkFiles,
} from './rules.mjs';

export async function detectProjectMode(projectDir) {
  const resolved = path.resolve(projectDir);
  const stat = await fs.stat(resolved);
  if (!stat.isDirectory()) {
    throw new Error(`Expected directory for detect: ${projectDir}`);
  }

  const files = await walkFiles(resolved);
  const signals = [];
  const tokenPrefixes = new Set();
  const m3Signals = [];

  for (const filePath of files) {
    const rel = path.relative(resolved, filePath);
    const base = path.basename(filePath);
    const ext = path.extname(filePath).toLowerCase();

    if (/^tailwind\.config\.(?:js|cjs|mjs|ts)$/i.test(base)) {
      signals.push({ kind: 'tailwind-config', path: rel });
    } else if (base === 'components.json') {
      signals.push({ kind: 'shadcn-components', path: rel });
    } else if (/^(?:theme\.(?:ts|js|mjs|cjs)|tokens\.(?:css|scss|json))$/i.test(base)) {
      signals.push({ kind: 'theme-file', path: rel });
    } else if (base === 'DESIGN.md') {
      signals.push({ kind: 'design-md', path: rel });
    } else if (base === 'package.json') {
      try {
        const pkg = JSON.parse(await fs.readFile(filePath, 'utf8'));
        const deps = { ...pkg.dependencies, ...pkg.devDependencies };
        for (const depName of Object.keys(deps)) {
          if (BROWNFIELD_UI_DEPS.has(depName) || depName.startsWith('@radix-ui/')) {
            signals.push({ kind: 'ui-dependency', detail: depName, path: rel });
          }
          if (M3_PACKAGES.has(depName)) {
            m3Signals.push({ kind: 'm3-dependency', detail: depName, path: rel });
          }
        }
      } catch {
        // Ignore malformed package.json during heuristic detection.
      }
    }

    if (STYLE_EXTS.has(ext)) {
      try {
        const content = stripCssAndBlockComments(await fs.readFile(filePath, 'utf8'));
        for (const match of content.matchAll(CSS_VAR_DECL_RE)) {
          const varName = match[1];
          if (varName.startsWith('--md-sys-') || varName.startsWith('--md-ref-') || varName.startsWith('--md-comp-')) {
            m3Signals.push({ kind: 'm3-token', detail: varName, path: rel });
          } else {
            const parts = varName.split('-').filter(Boolean);
            tokenPrefixes.add(parts.length >= 1 ? `--${parts[0]}-` : varName);
          }
        }
      } catch {
        // Ignore unreadable style file.
      }
    }
  }

  const nonM3Prefixes = [...tokenPrefixes].sort();
  if (nonM3Prefixes.length > 0) {
    signals.push({ kind: 'css-custom-properties', detail: nonM3Prefixes.slice(0, 8).join(', ') });
  }

  const brownfieldStrongCount = signals.filter((s) => s.kind !== 'design-md').length;
  const designMdOnly = signals.length === 1 && signals[0].kind === 'design-md';

  let mode = 'greenfield';
  let confidence = 'high';
  let recommendedStrategy = 'pure-m3-1to1';

  if (brownfieldStrongCount > 0) {
    mode = 'brownfield';
    confidence = brownfieldStrongCount >= 2 ? 'high' : 'medium';
    recommendedStrategy = 'semantic-role-adapter';
  } else if (designMdOnly && m3Signals.length === 0) {
    mode = 'brownfield';
    confidence = 'low';
    recommendedStrategy = 'confirm-design-md-origin';
  }

  return {
    target: resolved,
    mode,
    confidence,
    recommendedStrategy,
    signals,
    m3Signals: m3Signals.slice(0, 12),
    existingTokenPrefixes: nonM3Prefixes,
    scannedFiles: files.length,
  };
}
