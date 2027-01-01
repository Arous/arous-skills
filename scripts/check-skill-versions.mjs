#!/usr/bin/env node
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const defaultRepoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const semverPattern = /^\d+\.\d+\.\d+$/;

function parseArgs(argv) {
  let root = defaultRepoRoot;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--root') {
      const value = argv[i + 1];
      if (!value || value.startsWith('-')) {
        const err = new Error('Missing value for --root');
        err.exitCode = 2;
        throw err;
      }
      root = path.resolve(value);
      i += 1;
    } else if (arg.startsWith('--root=')) {
      const value = arg.slice('--root='.length);
      if (!value) {
        const err = new Error('Missing value for --root');
        err.exitCode = 2;
        throw err;
      }
      root = path.resolve(value);
    } else {
      const err = new Error(`Unknown option: ${arg}`);
      err.exitCode = 2;
      throw err;
    }
  }
  return { root };
}

function unquoteYamlScalar(raw) {
  const value = raw.trim();
  if (!value) return '';
  const quote = value[0];
  if (quote === '"' || quote === "'") {
    const close = value.indexOf(quote, 1);
    if (close === -1) throw new Error('unterminated quoted YAML scalar');
    const trailing = value.slice(close + 1).trim();
    if (trailing && !trailing.startsWith('#')) throw new Error('unexpected trailing characters after quoted scalar');
    return value.slice(1, close).trim();
  }
  return value.replace(/\s+#.*$/, '').trim();
}

function parseFrontmatter(markdown, filePath) {
  const clean = markdown.replace(/^\uFEFF/, '');
  const match = clean.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!match) throw new Error(`${filePath}: missing YAML frontmatter`);

  let name = '';
  let version = '';
  let inMetadata = false;
  let metadataIndent = -1;

  for (const line of match[1].split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const indent = line.match(/^[ \t]*/)[0].length;

    if (indent === 0) {
      inMetadata = false;
      metadataIndent = -1;
      const top = trimmed.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
      if (!top) continue;
      if (top[1] === 'name') name = unquoteYamlScalar(top[2]);
      else if (top[1] === 'metadata' && (!top[2] || top[2].startsWith('#'))) inMetadata = true;
      continue;
    }

    if (inMetadata) {
      if (metadataIndent === -1) metadataIndent = indent;
      if (indent === metadataIndent) {
        const child = trimmed.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
        if (child && child[1] === 'version') version = unquoteYamlScalar(child[2]);
      }
    }
  }

  if (!name) throw new Error(`${filePath}: missing top-level 'name' field`);
  if (!version) throw new Error(`${filePath}: missing 'metadata.version' field`);
  return { name, version };
}

async function exists(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function main() {
  const { root: repoRoot } = parseArgs(process.argv.slice(2));
  const skillsDir = path.join(repoRoot, 'skills');
  const entries = (await fs.readdir(skillsDir, { withFileTypes: true }))
    .filter((entry) => entry.isDirectory())
    .sort((a, b) => a.name.localeCompare(b.name));

  if (!entries.length) throw new Error('No skill directories found under skills/');

  const rootReadme = await fs.readFile(path.join(repoRoot, 'README.md'), 'utf8');
  const errors = [];
  const verified = [];

  for (const entry of entries) {
    const dirName = entry.name;
    const skillMdPath = path.join(skillsDir, dirName, 'SKILL.md');
    if (!(await exists(skillMdPath))) {
      errors.push(`skills/${dirName}: missing SKILL.md`);
      continue;
    }

    let name;
    let version;
    try {
      ({ name, version } = parseFrontmatter(await fs.readFile(skillMdPath, 'utf8'), `skills/${dirName}/SKILL.md`));
    } catch (error) {
      errors.push(error.message);
      continue;
    }

    if (name !== dirName) {
      errors.push(`skills/${dirName}/SKILL.md: name '${name}' does not match directory '${dirName}'`);
    }
    if (!semverPattern.test(version)) {
      errors.push(`skills/${dirName}/SKILL.md: version '${version}' must follow MAJOR.MINOR.PATCH`);
    }

    const rootRowPattern = new RegExp(`^\\|\\s*\\\`${escapeRegExp(name)}\\\`\\s*\\|\\s*\\\`${escapeRegExp(version)}\\\`\\s*\\|`, 'm');
    if (!rootRowPattern.test(rootReadme)) {
      errors.push(`README.md: missing matching row '| \`${name}\` | \`${version}\` |'`);
    }

    const skillReadmePath = path.join(skillsDir, dirName, 'README.md');
    if (await exists(skillReadmePath)) {
      const skillReadme = await fs.readFile(skillReadmePath, 'utf8');
      const headerSlice = skillReadme.split(/\r?\n/).slice(0, 25).join('\n');
      const headerVersionPattern = new RegExp(`Version:\\s*\\\`${escapeRegExp(version)}\\\``);
      const historyVersionPattern = new RegExp(`^\\|\\s*\\\`${escapeRegExp(version)}\\\`\\s*\\|`, 'm');
      if (!headerVersionPattern.test(headerSlice)) {
        errors.push(`skills/${dirName}/README.md: missing 'Version: \`${version}\`' in top header`);
      }
      if (!historyVersionPattern.test(skillReadme)) {
        errors.push(`skills/${dirName}/README.md: missing changelog entry for \`${version}\``);
      }
    }

    verified.push(`${name}@${version}`);
  }

  if (errors.length) {
    for (const error of errors) console.error(`ERROR: ${error}`);
    process.exitCode = 1;
    return;
  }

  console.log(`PASS skill versions verified (${verified.length}): ${verified.join(', ')}`);
}

main().catch((error) => {
  console.error(`Version check failed: ${error.message}`);
  process.exitCode = error.exitCode || 1;
});
