#!/usr/bin/env node
import * as fs from 'node:fs/promises';

function validate(input) {
  const string = (value, name, allowEmpty = false) => {
    if (typeof value !== 'string' || (!allowEmpty && !value.trim())) throw new Error(`${name} must be ${allowEmpty ? 'a string' : 'a non-empty string'}`);
  };
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Expected a JSON object');
  string(input.title, 'title');
  string(input.subtitle, 'subtitle', true);
  if (!Array.isArray(input.decisions)) throw new Error('decisions must be an array');
  const ids = new Set();
  for (const decision of input.decisions) {
    if (!decision || typeof decision !== 'object') throw new Error('Each decision must be an object');
    for (const field of ['id', 'version', 'category', 'title', 'summary', 'rationale', 'invariant']) string(decision[field], `decision.${field}`, ['summary', 'rationale', 'invariant'].includes(field));
    if (ids.has(decision.id)) throw new Error(`Duplicate decision ID: ${decision.id}`);
    ids.add(decision.id);
    if (!['settled', 'open'].includes(decision.status)) throw new Error(`Invalid status for ${decision.id}`);
    if (!Array.isArray(decision.options) || !decision.options.length) throw new Error(`${decision.id}.options must contain at least one option`);
    const optionIds = new Set();
    for (const option of decision.options) {
      if (!option || typeof option !== 'object') throw new Error('Each option must be an object');
      for (const field of ['id', 'label', 'summary']) string(option[field], `option.${field}`, field === 'summary');
      if (optionIds.has(option.id)) throw new Error(`Duplicate option ID: ${option.id}`);
      optionIds.add(option.id);
      if (option.recommended !== undefined && typeof option.recommended !== 'boolean') throw new Error('option.recommended must be boolean');
      if (option.tradeOff !== undefined) string(option.tradeOff, 'option.tradeOff', true);
    }
    if (decision.status === 'settled' && !optionIds.has(decision.currentOptionId)) throw new Error(`${decision.id}.currentOptionId must reference an option`);
    if (decision.customPlaceholder !== undefined) string(decision.customPlaceholder, 'customPlaceholder', true);
  }
  return input;
}


const escapeHTML = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const [inputPath, outputPath] = process.argv.slice(2);
if (process.argv.length !== 4 || !/\.json$/i.test(inputPath || '') || !/\.html?$/i.test(outputPath || '')) {
  console.error('Usage: node render-decision-board.mjs <decisions.json> <board.html>');
  process.exitCode = 1;
} else {
  try {
    const data = validate(JSON.parse(await fs.readFile(inputPath, 'utf8')));
    const json = JSON.stringify(data).replace(/[<>&\u2028\u2029]/g, char => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`);
    const template = await fs.readFile(new URL('../assets/decision-board.html', import.meta.url), 'utf8');
    const runtime = await fs.readFile(new URL('./decision-board-runtime.js', import.meta.url), 'utf8');
    const replacements = new Map([
      ['__AROUS_TITLE__', escapeHTML(data.title)],
      ['__AROUS_SUBTITLE__', escapeHTML(data.subtitle)],
      ['{"__AROUS_DATA__":true}', json],
    ]);
    const html = template
      .replace('<script src="../scripts/decision-board-runtime.js"></script>', () => `<script>${runtime}</script>`)
      .replace(/__AROUS_TITLE__|__AROUS_SUBTITLE__|\{"__AROUS_DATA__":true\}/g, token => replacements.get(token));
    if (Buffer.byteLength(html, 'utf8') >= 512 * 1024) throw new Error('Board must be smaller than 512 KB; split the decision set before rendering.');
    await fs.writeFile(outputPath, html, 'utf8');
    console.log(`Decision board rendered: ${outputPath} (${Buffer.byteLength(html, 'utf8')} bytes)`);
  } catch (error) {
    console.error(`Decision board rendering failed: ${error.message}`);
    process.exitCode = 1;
  }
}
