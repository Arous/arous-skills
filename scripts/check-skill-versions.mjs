#!/usr/bin/env node
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const skillsDir = path.join(repoRoot, 'skills');
const semverPattern = /^\d+\.\d+\.\d+$/;

function parseFrontmatter(markdown, filePath) {
  const match = markdown.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) throw new Error(`${filePath}: missing YAML frontmatter`);
  const block = match[1];
  const nameMatch = block.match(/^name:\s*["']?([^"'\r\n]+?)["']?\s*$/m);
  const versionMatch = block.match(/^metadata:\s*\r?\n(?:[ \t]+[^\r\n]+\r?\n)*?[ \t]+version:\s*["']?([^"'\r\n]+?)["']?\s*$/m);
  if (!nameMatch) throw new Error(`${filePath}: missing top-level 'name' field`);
  if (!versionMatch) throw new Error(`${filePath}: missing 'metadata.version' field`);
  return { name: nameMatch[1].trim(), version: versionMatch[1].trim() };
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

    const { name, version } = parseFrontmatter(await fs.readFile(skillMdPath, 'utf8'), `skills/${dirName}/SKILL.md`);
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
      const headerVersionPattern = new RegExp(`Version:\\s*\\\`${escapeRegExp(version)}\\\``);
      const historyVersionPattern = new RegExp(`^\\|\\s*\\\`${escapeRegExp(version)}\\\`\\s*\\|`, 'm');
      if (!headerVersionPattern.test(skillReadme)) {
        errors.push(`skills/${dirName}/README.md: missing 'Version: \`${version}\`' header declaration`);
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
  process.exitCode = 1;
});
