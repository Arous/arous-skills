import * as fs from 'node:fs/promises';
import path from 'node:path';
import {
  COLOR_FN_RE,
  CSS_BORDER_RADIUS_RE,
  GLOBAL_SELECTOR_RE,
  HEX_LITERAL_RE,
  M3_ALLOWED_RADII_PX,
  M3_CODE_TOKEN_RE,
  M3_TOKEN_REF_RE,
  SCANNABLE_EXTS,
  STYLE_EXTS,
  TW_ARBITRARY_RADIUS_RE,
  extractCssBlocks,
  isIndexInsideScopedM3,
  isTokenDefinitionFile,
  isUrlOrIdFragment,
  lineNumberAt,
  lineSliceAt,
  stripCssAndBlockComments,
  walkFiles,
} from './rules.mjs';

function checkHardcodedLiterals(filePath, content, findings) {
  const cleaned = stripCssAndBlockComments(content);

  for (const match of cleaned.matchAll(HEX_LITERAL_RE)) {
    const lineText = lineSliceAt(cleaned, match.index);
    const colInLine = match.index - cleaned.lastIndexOf('\n', Math.max(0, match.index - 1)) - 1;
    if (isUrlOrIdFragment(lineText, colInLine)) continue;
    findings.push({
      severity: 'error',
      rule: 'hardcoded-hex',
      file: filePath,
      line: lineNumberAt(cleaned, match.index),
      value: match[0],
      message: `Replace hardcoded hex color '${match[0]}' with a semantic token.`,
    });
  }

  for (const match of cleaned.matchAll(COLOR_FN_RE)) {
    if (/var\s*\(/i.test(match[1].trim())) continue;
    findings.push({
      severity: 'error',
      rule: 'hardcoded-color-fn',
      file: filePath,
      line: lineNumberAt(cleaned, match.index),
      value: match[0],
      message: `Replace hardcoded color function '${match[0]}' with a semantic token.`,
    });
  }

  for (const match of cleaned.matchAll(CSS_BORDER_RADIUS_RE)) {
    const expr = match[1].trim();
    if (/var\s*\(/i.test(expr)) continue;
    for (const px of expr.matchAll(/(\d+(?:\.\d+)?)px/gi)) {
      if (!M3_ALLOWED_RADII_PX.has(Number(px[1]))) {
        findings.push({
          severity: 'error',
          rule: 'arbitrary-radius',
          file: filePath,
          line: lineNumberAt(cleaned, match.index),
          value: px[0],
          message: `Border radius '${px[0]}' is outside M3 shape scale (0, 4, 8, 12, 16, 28, 9999px) and not a token.`,
        });
      }
    }
  }

  for (const match of cleaned.matchAll(TW_ARBITRARY_RADIUS_RE)) {
    if (!M3_ALLOWED_RADII_PX.has(Number(match[1]))) {
      findings.push({
        severity: 'error',
        rule: 'arbitrary-radius',
        file: filePath,
        line: lineNumberAt(cleaned, match.index),
        value: match[0],
        message: `Arbitrary Tailwind radius '${match[0]}' is outside M3 shape scale and not a token.`,
      });
    }
  }
}

function checkBrownfieldLeaks(filePath, ext, content, allowPrefixes, findings) {
  const cleaned = stripCssAndBlockComments(content);
  const blocks = STYLE_EXTS.has(ext) ? extractCssBlocks(cleaned) : [];

  if (STYLE_EXTS.has(ext)) {
    for (const block of blocks) {
      if (GLOBAL_SELECTOR_RE.test(block.selector) && /--md-(?:sys|ref|comp)-/i.test(block.body)) {
        if (!allowPrefixes.some((p) => block.body.includes(p))) {
          findings.push({
            severity: 'error',
            rule: 'brownfield-global-override',
            file: filePath,
            line: lineNumberAt(cleaned, block.headerStart),
            value: block.selector,
            message: `Global selector '${block.selector}' introduces M3 custom properties in brownfield mode.`,
          });
        }
      }
    }
  }

  for (const match of cleaned.matchAll(M3_TOKEN_REF_RE)) {
    const token = match[0];
    if (allowPrefixes.some((p) => token.startsWith(p))) continue;
    if (STYLE_EXTS.has(ext) && isIndexInsideScopedM3(blocks, match.index)) continue;
    findings.push({
      severity: 'error',
      rule: 'brownfield-m3-leak',
      file: filePath,
      line: lineNumberAt(cleaned, match.index),
      value: token,
      message: `Unscoped M3 token '${token}' used in brownfield mode; map to existing repo tokens or wrap in '.m3-scope'.`,
    });
  }
}

export async function auditPath(targetPath, { mode, allowPrefixes = [] } = {}) {
  if (mode !== 'greenfield' && mode !== 'brownfield') {
    throw new Error(`Invalid mode '${mode}'. Expected 'greenfield' or 'brownfield'.`);
  }

  const resolved = path.resolve(targetPath);
  const stat = await fs.stat(resolved);
  const candidates = stat.isDirectory() ? await walkFiles(resolved) : [resolved];
  const findings = [];
  let scannedFiles = 0;
  let tokenFilesSkippedForLiterals = 0;
  let m3TokenUsages = 0;

  for (const filePath of candidates) {
    const ext = path.extname(filePath).toLowerCase();
    if (!SCANNABLE_EXTS.has(ext)) continue;

    const content = await fs.readFile(filePath, 'utf8');
    const rel = stat.isDirectory() ? path.relative(resolved, filePath) : path.basename(filePath);
    scannedFiles += 1;

    if (isTokenDefinitionFile(filePath, content)) {
      tokenFilesSkippedForLiterals += 1;
    } else {
      checkHardcodedLiterals(rel, content, findings);
    }

    if (mode === 'brownfield') {
      checkBrownfieldLeaks(rel, ext, content, allowPrefixes, findings);
    } else {
      const m3Matches = stripCssAndBlockComments(content).match(M3_CODE_TOKEN_RE);
      if (m3Matches) m3TokenUsages += m3Matches.length;
    }
  }

  const errorCount = findings.filter((f) => f.severity === 'error').length;
  const warningCount = findings.filter((f) => f.severity === 'warning').length;

  return {
    target: resolved,
    mode,
    scannedFiles,
    tokenFilesSkippedForLiterals,
    m3TokenUsages,
    errorCount,
    warningCount,
    passed: errorCount === 0,
    findings,
  };
}
