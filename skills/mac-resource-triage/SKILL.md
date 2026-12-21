---
name: mac-resource-triage
description: Use when a Mac feels slow or a Time Machine backup runs long; read-only short-sample check of fseventsd, memory, CPU, agents, backup phase, disk and exclusions.
compatibility: Requires macOS and Node.js 20+. Node built-ins only, no network, no elevated privileges, no writes. Reads only fixed read-only system queries.
allowed-tools: Read Bash(node:*)
metadata:
  author: arous
  version: "1.0.0"
  tags: macos, diagnostics, time-machine
---

# Mac resource triage

## Purpose

Collect one sanitized snapshot of a Mac and say what the short window shows. It never kills, deletes, or changes anything, and never claims more than the window supports.

## When to use

- fseventsd, compression, swap, or CPU load looks high, or agent tools seem to pile up.
- A Time Machine backup is long and you need to tell copying, thinning, and finished apart.
- Not for fixing anything: the skill only diagnoses; any action is the person's decision.

## Prerequisites

macOS, Node.js 20 or newer. `tmutil` or `df` queries that lack permission become `unknown`.

## Scripts

| Script | Input | Output |
|---|---|---|
| `scripts/collect.mjs` | `--samples 1-12` (default 3), `--interval 5-60` seconds (default 10), `--variable token`, `--check label=/abs/path` (repeat) | Snapshot JSON on stdout |
| `scripts/triage.mjs` | A before snapshot, optionally followed by an after snapshot | Findings JSON; exit 0 analyzed, 2 invalid input |

Supporting modules (`snapshot`, `findings`, `backup`, `queries`, `parse`) hold the schema, rules, and parsers. Collection runs only a fixed list of read-only queries with literal arguments: `ps`, `vm_stat`, three `sysctl -n` keys, `df -k`, and `tmutil` status, latestbackup, destinationinfo, isexcluded. Anything else is refused. Process ids exist in memory only to roll helper processes into one agent and are never stored or printed. The collector drops paths, hosts, users, arguments, and log text, then validates its own output.

## Instructions

1. Run `node scripts/collect.mjs --samples 3 > before.json` (about 20 seconds). Add `--check cache=/path` for a directory expected to be excluded from backup.
2. Run `node scripts/triage.mjs before.json`. Report each finding with its status and evidence, and the backup outcome.
3. To test one change, the owner makes exactly one change by hand; the agent never makes it. Then collect the after snapshot with `--variable <token>` into a second file and run `node scripts/triage.mjs before.json <second file>`. The report shows deltas for that one variable.
4. Say that the result is a short sample, not a long-term finding.

## Statuses and rules

- Status is `ok`, `elevated`, `insufficient` (fewer than 3 samples), or `unknown` (not readable, never treated as zero).
- fseventsd is elevated when at least 60 percent of samples exceed 25 percent CPU. Thresholds are fixed short-sample heuristics.
- Agents are classified by exact executable name only (`omp`, `claude`, `codex`, `gemini`, `opencode`). Each process counts once, helpers roll into their root, and instances are the per-sample maximum. Low activity (under 1 percent CPU in every sample) needs 3 or more samples where agents were readable; with fewer, the low-activity count and its before/after delta are null. It is never confirmed idle. Anything else is not counted: other tools, wrapper scripts, renamed binaries, or agents hosted inside a generic runtime such as `node` all go unseen, so counts are a lower bound.
- A missing fseventsd row is `unknown`, not zero. A `ps` row that does not parse (for example `?` fields) makes the system CPU and agent counts unknown for that sample, and an entirely unparseable `ps` makes all three unknown; each is listed under unknown with reason `parse`.
- Backup outcome: `copying`, `no-observed-progress` (copy bytes identical in every one of 3 or more samples; a candidate only, and any movement, even one that returns to the first value, keeps it `copying`), `thinning` (neither copy progress nor success), `finalizing`, `idle`, `completed`, `idle-no-new-backup`, `running-other`, `unknown`. `completed` needs two snapshots, a newer latest-backup time in the second, and no backup running. The raw percent is shown as read; no ETA or remaining time is ever computed.
- Memory is `ok` only with normal pressure and at least 2 valid swap-out counters that never decrease; a decrease anywhere in the window (a reset) makes the swap delta null, so the status is `unknown`. A known warning or critical pressure, or swap-outs growing, is `elevated` first.
- Disk is `elevated` when either the data volume or the backup destination is known to be below 10 percent free, even if the other side is unreadable; otherwise one unreadable side makes it `unknown`. A `--check` path reported not excluded is elevated; paths are reported by label only.
- Comparison needs one token variable, an identical environment, and an after snapshot that starts later than the before snapshot ended; otherwise exit 2.

## Examples

`node scripts/triage.mjs assets/example-before.json assets/example-after.json` (synthetic): before shows fseventsd elevated, swap growing, and a copy with unchanged bytes; after the `exclude-cache` change the backup is `completed` and fseventsd drops by 38 points of mean CPU.

## Limitations

- `ps` CPU is a smoothed average, not instantaneous. Three samples are short; do not generalize.
- Agent counts miss any tool whose executable name is not on the fixed list.
- Without elevated privileges some values stay unknown unless the terminal has Full Disk Access.

## Troubleshooting

| Symptom | Fix |
|---|---|
| Many `unknown` fields | Grant the terminal Full Disk Access yourself, or accept unknown |
| Exit 2 naming a field | Re-collect; hand-edited snapshots with paths or extra fields are rejected |
| Exit 2 more than one variable | Collect both snapshots on the same machine and configuration |

## Regression check

Run `node --test tests/triage.test.mjs tests/collect.test.mjs tests/parse.test.mjs` from this skill's directory.
