import * as fs from 'node:fs/promises';
import path from 'node:path';

export const SKIP_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  '.next',
  'coverage',
  '.turbo',
  '.cache',
]);

export const SCANNABLE_EXTS = new Set([
  '.css',
  '.scss',
  '.tsx',
  '.jsx',
  '.html',
  '.vue',
  '.svelte',
  '.dart',
  '.kt',
]);

export const STYLE_EXTS = new Set(['.css', '.scss']);

export const BROWNFIELD_UI_DEPS = new Set([
  'tailwindcss',
  '@tailwindcss/postcss',
  '@tailwindcss/vite',
  '@mui/material',
  '@chakra-ui/react',
  'antd',
  'styled-components',
  '@emotion/react',
  '@mantine/core',
  'daisyui',
]);

export const M3_PACKAGES = new Set(['@material/web', '@material/mwc-button']);
export const M3_ALLOWED_RADII_PX = new Set([0, 4, 8, 12, 16, 28, 9999]);

const MAX_WALK_DEPTH = 6;
const MAX_WALK_FILES = 500;
const TOKEN_DEF_HEADER = /\/\*\s*m3-token-definitions\s*\*\//i;
const TOKEN_DEF_BASENAME = /^(?:m3-)?(?:tokens|theme)\.css$/i;
const TOKEN_DEF_SUFFIX = /\.tokens\.(?:css|scss)$/i;

export const HEX_LITERAL_RE = /#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b/g;
export const COLOR_FN_RE = /\b(?:rgba?|hsla?)\s*\(([^)]*)\)/gi;
export const CSS_BORDER_RADIUS_RE = /\bborder(?:-(?:top|bottom)-(?:left|right))?-radius\s*:\s*([^;}\n]+)/gi;
export const TW_ARBITRARY_RADIUS_RE = /\brounded(?:-[trblse]{1,2})?-\[(\d+(?:\.\d+)?)px\]/g;
export const M3_TOKEN_REF_RE = /--md-(?:sys|ref)-[a-z0-9-]+/gi;
export const M3_CODE_TOKEN_RE = /--md-(?:sys|ref)-|MaterialTheme\.colorScheme|\bcolorScheme\./g;
export const CSS_VAR_DECL_RE = /(--[a-z][a-z0-9-]*)\s*:/gi;
export const GLOBAL_SELECTOR_RE = /^(?:[^{}]*,)?\s*(?::root|html|body|\*)\s*(?:,[^{}]*)?$/;

export function isTokenDefinitionFile(filePath, content) {
  const base = path.basename(filePath);
  if (TOKEN_DEF_BASENAME.test(base) || TOKEN_DEF_SUFFIX.test(base)) return true;
  return TOKEN_DEF_HEADER.test(content.slice(0, 600));
}

export function stripCssAndBlockComments(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, (match) => match.replace(/[^\n]/g, ' '));
}

export function isUrlOrIdFragment(line, matchIndex) {
  const before = line.slice(Math.max(0, matchIndex - 16), matchIndex);
  if (/(?:href|xlink:href|src|action|id|for|aria-[a-z-]+)\s*=\s*["']?$/i.test(before)) return true;
  return /url\(\s*["']?$/i.test(before);
}

export function lineNumberAt(text, index) {
  let line = 1;
  for (let i = 0; i < index; i += 1) {
    if (text.charCodeAt(i) === 10) line += 1;
  }
  return line;
}

export function lineSliceAt(text, index) {
  const start = text.lastIndexOf('\n', Math.max(0, index - 1)) + 1;
  const end = text.indexOf('\n', index);
  return text.slice(start, end === -1 ? text.length : end);
}

export function extractCssBlocks(text) {
  const blocks = [];
  const cleaned = stripCssAndBlockComments(text);
  const stack = [];
  let selectorStart = 0;

  for (let cursor = 0; cursor < cleaned.length; cursor += 1) {
    const ch = cleaned[cursor];
    if (ch === '{') {
      const selector = cleaned.slice(selectorStart, cursor).trim().replace(/\s+/g, ' ');
      const isScopedM3 =
        selector.includes('.m3-scope') ||
        selector.includes('[data-m3-scope]') ||
        stack.some((s) => s.isScopedM3);
      stack.push({ selector, bodyStart: cursor + 1, headerStart: selectorStart, isScopedM3 });
      selectorStart = cursor + 1;
    } else if (ch === '}') {
      const top = stack.pop();
      if (top) {
        blocks.push({ ...top, bodyEnd: cursor, body: cleaned.slice(top.bodyStart, cursor) });
      }
      selectorStart = cursor + 1;
    } else if (ch === ';') {
      selectorStart = cursor + 1;
    }
  }
  return blocks;
}

export function isIndexInsideScopedM3(blocks, index) {
  return blocks.some((b) => b.isScopedM3 && index >= b.bodyStart && index <= b.bodyEnd);
}

export async function walkFiles(rootDir, { maxDepth = MAX_WALK_DEPTH, maxFiles = MAX_WALK_FILES } = {}) {
  const files = [];
  const queue = [{ dir: rootDir, depth: 0 }];

  while (queue.length > 0 && files.length < maxFiles) {
    const { dir, depth } = queue.shift();
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (files.length >= maxFiles) break;
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory() && !SKIP_DIRS.has(entry.name) && depth < maxDepth) {
        queue.push({ dir: fullPath, depth: depth + 1 });
      } else if (entry.isFile()) {
        files.push(fullPath);
      }
    }
  }
  return files;
}
