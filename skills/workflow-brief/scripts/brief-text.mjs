// Text safety and byte-budgeted rendering for workflow-brief. Node builtins only.

export const LIMITS = { headline: 60, line: 100, next: 160, detail: 200, ids: 10, maxLines: 5, minBytes: 160, maxBytes: 1_000_000 };

const URL_RE = /\b[a-z][a-z0-9+.-]*:\/\/\S+/gi;
// Collapse newlines, tabs, other control and separator characters so one field can never add lines.
export const clean = (v) => String(v ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, ' ').replace(/\s+/g, ' ').trim();
// Clip by code points so multi-byte characters and surrogate pairs are never split.
export const clip = (s, n) => { const cps = Array.from(s); return cps.length <= n ? s : `${cps.slice(0, n - 1).join('')}…`; };
// Body text never carries URLs; they belong in the links section.
export const bodyText = (v, n) => clip(clean(v).replace(URL_RE, '[link]'), n);
export const idList = (ids) => {
  const shown = ids.slice(0, LIMITS.ids).map((id) => clip(clean(id), 40)).join(', ');
  return ids.length > LIMITS.ids ? `${shown} +${ids.length - LIMITS.ids} more` : shown;
};

// Detail lines for exceptions and relations; "after" reads as "<item> runs after <prerequisite>".
export const exceptionLine = (e) => bodyText(`${e.type} (${e.items.length}): ${idList(e.items)} — ${e.detail}`, LIMITS.detail);
export function relationLine(r, maxPairGroup) {
  if (r.relation === 'after') return bodyText(`relation: ${r.item} runs after ${r.after}`, LIMITS.detail);
  if (r.relation === 'not-evaluated') return bodyText(`relation: group ${r.group} has ${r.size} items; pairwise relations not evaluated (limit ${maxPairGroup})`, LIMITS.detail);
  return bodyText(`relation: ${r.items[0]} ${r.relation} ${r.items[1]}`, LIMITS.detail);
}

// Links keep their URL (they live under Details), with whitespace and control characters removed.
export const linkLine = (id, url) => clip(`${clean(id)}: ${clean(url)}`, LIMITS.detail);

export class BriefBudgetError extends Error {}

export function renderBrief(brief) {
  const max = brief.maxBytes;
  const fits = (t) => Buffer.byteLength(t, 'utf8') <= max;
  const top = (lines) => [brief.headline, ...lines];
  const tail = [`Next: ${brief.next}`, `Totals: open ${brief.totals.open} · awaiting decision ${brief.totals.awaitingDecision} · as of ${brief.asOf}`];
  const compose = (lines, details) => `${[...top(lines), ...tail, 'Details:', ...details.map((d) => `- ${d}`)].join('\n')}\n`;
  const { critical, other, links } = brief.detailSections;
  const omitted = (n, what) => (n ? [`${n} ${what} omitted (byte budget ${max}); use --json for all`] : []);
  const attempts = [
    [brief.lines, [...critical, ...other, ...links]],
    [brief.lines, [...critical, ...other, ...omitted(links.length, 'links')]],
    [brief.lines, [...critical, ...omitted(other.length + links.length, 'detail lines and links')]],
    [[`${brief.groups.length} group(s); body omitted (byte budget ${max})`], [...critical, ...omitted(other.length + links.length, 'detail lines and links')]],
  ];
  for (const [lines, details] of attempts) {
    const text = compose(lines, details);
    if (fits(text)) return text;
  }
  const need = Buffer.byteLength(compose(attempts[3][0], attempts[3][1]), 'utf8');
  throw new BriefBudgetError(`brief needs ${need} bytes for mandatory content (headline, next action, totals, pending decisions) but maxBytes is ${max}`);
}
