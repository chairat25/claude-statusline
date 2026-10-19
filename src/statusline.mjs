#!/usr/bin/env node
import { getOAuthToken } from './auth.mjs';
import { fetchUsage } from './api.mjs';
import { fetchAntigravityQuota, groupsFor, abbreviateGroupName } from './antigravity.mjs';
import { fetchCodexUsage, windowOf } from './codex.mjs';
import { buildBar, formatTokens, formatTimeUntil, padPct, ansi, visibleLength } from './format.mjs';
import { loadTheme } from './themes.mjs';
import { isBusy, getFrame } from './state.mjs';
import { renderRunner } from './runner.mjs';
import { renderLine, hasReset, severityColor } from './line.mjs';
import { resolveStyle, DEFAULT_STYLE } from './styles.mjs';

// Claude Code closes the statusline pipe as soon as it has what it needs —
// writing into it afterwards must not crash the process.
process.stdout.on('error', err => {
  if (err?.code === 'EPIPE') process.exit(0);
});

// Read Claude Code statusline stdin
const chunks = [];
for await (const chunk of process.stdin) chunks.push(chunk);
const raw = Buffer.concat(chunks).toString('utf8').trim();

let ctx = null;
try { ctx = raw ? JSON.parse(raw) : null; } catch {}

const themeName = process.env.CLAUDE_STATUSINLINE_THEME ?? 'default';
const T = loadTheme(themeName);
const R = ansi.reset;

// ── Style ──────────────────────────────────────────────────────────────────
// CLAUDE_STATUSINLINE_STYLE picks a layout from styles.mjs. The older
// CLAUDE_STATUSINLINE_DENSITY=full still selects the bar table it named.
const STYLE = resolveStyle(process.env.CLAUDE_STATUSINLINE_STYLE
  ?? (process.env.CLAUDE_STATUSINLINE_DENSITY === 'full' ? 'table' : DEFAULT_STYLE));
// Narrowest style, used when the chosen one does not fit the terminal.
const FALLBACK_STYLE = resolveStyle('tiny');

// The bar table below is the only layout that uses these.
const BAR_WIDTH = T.bar.width;
const SEP       = ` ${T.colors.sep}|${R} `;
const COL_SEP   = ` ${T.colors.sep}${T.icons.agSep ?? '│'}${R} `;
const GROUP_SEP = ` ${T.colors.sep}${T.icons.groupSep ?? '·'}${R} `;

// Only trim when the terminal width is actually known — guessing produces
// worse output than a line that wraps.
const COLUMNS = Number(process.env.COLUMNS) || 0;

// ── Animation state ────────────────────────────────────────────────────────
const busy = isBusy();
const anim = T.animation;
const petFrames = busy ? anim.pet.busy : anim.pet.idle;
const petSpeedMs = busy ? anim.busySpeedMs : anim.idleSpeedMs;
const spinner = busy ? getFrame(anim.spinner, anim.spinSpeedMs) : T.icons.model;
const petColor = T.colors.pet ?? T.colors.text;

// Off by default to keep the line plain — set CLAUDE_STATUSINLINE_PET to
// 'dino-emoji' or 'dino' to bring the pacing sprite back.
const PET_STYLE = process.env.CLAUDE_STATUSINLINE_PET ?? 'off';

function renderPet() {
  if (PET_STYLE === 'off') return '';

  const sprites = anim.runners?.[PET_STYLE];
  const body = sprites
    ? renderRunner(
        anim.runnerTrack,
        busy ? anim.runnerBusySpeedMs : anim.runnerIdleSpeedMs,
        sprites,
      )
    : getFrame(petFrames, petSpeedMs);

  return body ? `  ${petColor}${body}${R}` : '';
}

// ── Shared pieces ──────────────────────────────────────────────────────────

function bar(pct) {
  return buildBar(pct, BAR_WIDTH, T.bar.fill, T.bar.empty, severityColor(T, pct), T.colors.barEmpty);
}

function resetText(resetIso, didReset) {
  if (didReset) return `${SEP}${T.colors.barOk}↻ Reset${R}`;
  const until = resetIso ? formatTimeUntil(resetIso, 'verbose') : '';
  if (!until) return '';
  return `${SEP}${T.colors.dim}Resets in${R} ${T.colors.text}${until}${R}`;
}

// One reading: a bar, its percentage, and optionally when it resets. A reset
// time that has already passed means the window rolled over, so the stored
// percentage no longer applies.
//
// `snapshot` marks a source that is not refetched — Codex only records its
// quota while it runs. Once such a window has rolled over there is nothing
// live behind the number, so it is flagged stale rather than counted down.
function reading(pct, resetIso, withReset, snapshot = false) {
  const didReset = hasReset(resetIso);
  const shown = didReset ? 0 : pct;
  const body = `${bar(shown)} ${T.colors.text}${padPct(shown)}%${R}`;

  if (didReset && snapshot) return `${body} ${T.colors.dim}${T.staleIndicator}${R}`;
  return body + (withReset ? resetText(resetIso, didReset) : '');
}

function pad(cell, width) {
  return cell + ' '.repeat(Math.max(0, width - visibleLength(cell)));
}

// ── Data ───────────────────────────────────────────────────────────────────

const token = getOAuthToken();
const [{ data: usage, stale }, agEntries] = await Promise.all([
  fetchUsage(token),
  fetchAntigravityQuota(),
]);
const codexEntries = fetchCodexUsage();

let claudeFive = null, claudeWeekly = null, rateStale = stale;

if (usage?.five_hour != null || usage?.seven_day != null) {
  claudeFive   = { pct: usage?.five_hour?.utilization ?? 0, resetIso: usage?.five_hour?.resets_at ?? null };
  claudeWeekly = { pct: usage?.seven_day?.utilization ?? 0, resetIso: usage?.seven_day?.resets_at ?? null };
} else if (ctx?.rate_limits) {
  claudeFive   = { pct: ctx.rate_limits?.five_hour?.used_percentage ?? 0, resetIso: null };
  claudeWeekly = { pct: ctx.rate_limits?.seven_day?.used_percentage ?? 0, resetIso: null };
  rateStale = true;
}

// ── Columns ────────────────────────────────────────────────────────────────
// Every column renders the same two rows: the rolling 5h window, then the
// weekly one. A column with nothing to show is left out entirely.

function claudeCell(entry, withReset) {
  if (!entry) return '';
  const staleStr = rateStale ? ` ${T.colors.dim}${T.staleIndicator}${R}` : '';
  return reading(entry.pct, entry.resetIso, withReset) + staleStr;
}

// The pool closest to running out will block work first, so it is the one
// that survives when there is no room for both.
function worstOf(entries) {
  return entries.reduce((worst, e) => (e.usedPct > worst.usedPct ? e : worst));
}

function antigravityCell(entries, withReset, abbreviate, worstOnly) {
  if (entries.length === 0) return '';
  const shown = worstOnly ? [worstOf(entries)] : entries;
  return shown
    .map(e => `${T.colors.text}${abbreviate ? abbreviateGroupName(e.group) : e.group}${R} `
      + reading(e.usedPct, e.resetIso, withReset))
    .join(GROUP_SEP);
}

function codexCell(entry, withReset) {
  if (!entry) return '';
  return reading(entry.usedPct, entry.resetIso, withReset, true);
}

function buildColumns({ claudeReset, agReset, codexReset, abbreviate, agWorstOnly }) {
  return [
    {
      header: T.labels.colClaude ?? 'CLAUDE',
      rows: [claudeCell(claudeFive, claudeReset), claudeCell(claudeWeekly, claudeReset)],
    },
    {
      header: T.labels.colAntigravity ?? 'ANTIGRAVITY',
      rows: [
        antigravityCell(groupsFor(agEntries, '5h'), agReset, abbreviate, agWorstOnly),
        antigravityCell(groupsFor(agEntries, 'weekly'), agReset, abbreviate, agWorstOnly),
      ],
    },
    {
      header: T.labels.colCodex ?? 'CODEX',
      rows: [
        codexCell(windowOf(codexEntries, '5h'), codexReset),
        codexCell(windowOf(codexEntries, 'weekly'), codexReset),
      ],
    },
  ].filter(col => col.rows.some(Boolean));
}

function renderTable(columns) {
  if (columns.length === 0) return [];

  const rowLabels = [T.labels.rowSession ?? '5h', T.labels.rowWeekly ?? 'wk'];
  const labelWidth = Math.max(...rowLabels.map(l => l.length));
  const widths = columns.map(col =>
    Math.max(visibleLength(col.header), ...col.rows.map(visibleLength)));

  // Trailing padding on the last column would only add invisible whitespace.
  const line = cells => {
    const padded = cells.map((cell, i) =>
      (i === cells.length - 1 ? cell : pad(cell, widths[i])));
    return padded.join(COL_SEP);
  };

  const header = ' '.repeat(labelWidth) + ' '
    + line(columns.map(col => `${T.colors.dim}${col.header}${R}`));

  // A column can have data for one window but not the other — Codex only
  // records the window that was reported. Mark the hole rather than leave a
  // ragged gap.
  const missing = `${T.colors.dim}${T.icons.missing ?? '—'}${R}`;
  const rows = rowLabels.map((label, r) =>
    `${T.colors.dim}${label.padEnd(labelWidth)}${R} `
    + line(columns.map(col => col.rows[r] || missing)));

  return [header, ...rows];
}

// ── Model line ─────────────────────────────────────────────────────────────

function renderModelLine() {
  const model = ctx?.model?.display_name ?? 'Claude';
  const size = ctx?.context_window?.context_window_size ?? 200000;
  const inp = ctx?.context_window?.current_usage?.input_tokens ?? 0;
  const cc  = ctx?.context_window?.current_usage?.cache_creation_input_tokens ?? 0;
  const cr  = ctx?.context_window?.current_usage?.cache_read_input_tokens ?? 0;
  const current = inp + cc + cr;
  const pct = size > 0 ? (current / size) * 100 : 0;

  const effort = ctx?.effort?.level;
  const effortStr = effort ? ` ${T.colors.dim}·${R} ${T.colors.text}${effort}${R}` : '';

  return `${T.colors.dim}${spinner}${R} ${T.colors.text}${model}${R}${effortStr}${SEP}`
    + `${bar(pct)} ${T.colors.text}${padPct(pct)}%${R}${SEP}`
    + `${T.colors.text}${formatTokens(current)}/${formatTokens(size)}${R}`
    + renderPet();
}

// ── Single line ────────────────────────────────────────────────────────────

function asReading(entry) {
  return entry ? { pct: entry.usedPct, resetIso: entry.resetIso } : null;
}

function antigravityGroups() {
  const five = groupsFor(agEntries, '5h');
  const week = groupsFor(agEntries, 'weekly');
  const names = [...new Set([...five, ...week].map(e => e.group))];
  return names.map(group => ({
    group,
    five: asReading(five.find(e => e.group === group)),
    week: asReading(week.find(e => e.group === group)),
  }));
}

function lineData() {
  const usage = ctx?.context_window?.current_usage;
  return {
    model: ctx?.model?.display_name ?? 'Claude',
    effort: ctx?.effort?.level,
    spinner: busy ? spinner : undefined,
    tokens: {
      current: (usage?.input_tokens ?? 0) + (usage?.cache_creation_input_tokens ?? 0)
        + (usage?.cache_read_input_tokens ?? 0),
      size: ctx?.context_window?.context_window_size ?? 200000,
    },
    claude: { five: claudeFive, week: claudeWeekly, stale: rateStale },
    antigravity: antigravityGroups(),
    codex: {
      five: asReading(windowOf(codexEntries, '5h')),
      week: asReading(windowOf(codexEntries, 'weekly')),
    },
  };
}

// Only fall back when the terminal width is actually known.
function renderSingleLine() {
  const data = lineData();
  const line = renderLine(data, STYLE, T) + renderPet();
  if (!COLUMNS || visibleLength(line) <= COLUMNS) return [line];
  return [renderLine(data, FALLBACK_STYLE, T) + renderPet()];
}

// ── Bar table ──────────────────────────────────────────────────────────────
// Walks the table variants from most detail to least and takes the first
// one that fits — with no known width the first one wins.

function renderBarTable() {
  const variants = [
    { claudeReset: true,  agReset: true,  codexReset: true,  abbreviate: false },
    { claudeReset: true,  agReset: false, codexReset: true,  abbreviate: false },
    { claudeReset: true,  agReset: false, codexReset: false, abbreviate: true },
    { claudeReset: false, agReset: false, codexReset: false, abbreviate: true },
    { claudeReset: false, agReset: false, codexReset: false, abbreviate: true, agWorstOnly: true },
  ];

  let table = [];
  for (const variant of variants) {
    table = renderTable(buildColumns(variant));
    if (!COLUMNS || table.every(l => visibleLength(l) <= COLUMNS)) break;
  }
  return [renderModelLine(), ...table];
}

try {
  process.stdout.write((STYLE.table ? renderBarTable() : renderSingleLine()).join('\n'));
} catch {}
