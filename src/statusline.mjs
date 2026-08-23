#!/usr/bin/env node
import { getOAuthToken } from './auth.mjs';
import { fetchUsage } from './api.mjs';
import { fetchAntigravityQuota, groupsFor, abbreviateGroupName } from './antigravity.mjs';
import { fetchCodexUsage, windowOf } from './codex.mjs';
import { buildBar, formatTokens, formatTimeUntil, padPct, ansi, visibleLength } from './format.mjs';
import { loadTheme } from './themes.mjs';
import { isBusy, getFrame } from './state.mjs';
import { renderRunner } from './runner.mjs';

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

// ── Density ────────────────────────────────────────────────────────────────
// One provider per column, one window per row. Compact narrows the bars,
// abbreviates the Antigravity pool names and drops their reset times; `full`
// spells everything out.
const COMPACT = process.env.CLAUDE_STATUSINLINE_DENSITY !== 'full';

const BAR_WIDTH  = COMPACT ? Math.min(T.bar.width, 6) : T.bar.width;
const TIME_STYLE = COMPACT ? 'tight' : 'verbose';
const SEP        = COMPACT ? '  ' : ` ${T.colors.sep}|${R} `;
// Inside a single reading — a bar and its percentage, a percentage and its
// reset time — compact uses one space so the eye groups them together.
const TIGHT      = COMPACT ? ' ' : SEP;
const COL_SEP    = ` ${T.colors.sep}${T.icons.agSep ?? '│'}${R} `;
const GROUP_SEP  = ` ${T.colors.sep}${T.icons.groupSep ?? '·'}${R} `;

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

// A pacing sprite by default. The emoji cannot be mirrored by a terminal, so
// it paces without turning; the `dino` ASCII sprite is the one that flips.
const PET_STYLE = process.env.CLAUDE_STATUSINLINE_PET ?? 'dino-emoji';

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

function barColorFor(pct) {
  if (pct >= T.critThreshold) return T.colors.barCrit;
  if (pct >= T.warnThreshold) return T.colors.barWarn;
  return T.colors.barOk;
}

function bar(pct) {
  return buildBar(pct, BAR_WIDTH, T.bar.fill, T.bar.empty, barColorFor(pct), T.colors.barEmpty);
}

function hasReset(resetIso) {
  return Boolean(resetIso) && new Date(resetIso).getTime() < Date.now();
}

// "Resets in 4 hr 53 min" when roomy, "⟳ 4h53m" when compact.
function resetText(resetIso, didReset) {
  if (didReset) {
    return COMPACT
      ? `${TIGHT}${T.colors.barOk}${T.icons.resets ?? '⟳'} now${R}`
      : `${TIGHT}${T.colors.barOk}↻ Reset${R}`;
  }
  const until = resetIso ? formatTimeUntil(resetIso, TIME_STYLE) : '';
  if (!until) return '';
  return COMPACT
    ? `${TIGHT}${T.colors.dim}${T.icons.resets ?? '⟳'}${R} ${T.colors.text}${until}${R}`
    : `${TIGHT}${T.colors.dim}Resets in${R} ${T.colors.text}${until}${R}`;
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

// Same table without a header row: each column names itself on the first row
// and indents past that name on the second. One line shorter, and the column
// headings still sit directly above what they label.
function renderTableInline(columns) {
  if (columns.length === 0) return [];

  const rowLabels = [T.labels.rowSession ?? '5h', T.labels.rowWeekly ?? 'wk'];
  const labelWidth = Math.max(...rowLabels.map(l => l.length));
  const missing = `${T.colors.dim}${T.icons.missing ?? '—'}${R}`;

  const cells = columns.map(col => {
    const gutter = ' '.repeat(col.header.length + 1);
    return [
      `${T.colors.dim}${col.header}${R} ${col.rows[0] || missing}`,
      `${gutter}${col.rows[1] || missing}`,
    ];
  });

  const widths = cells.map(([first, second]) =>
    Math.max(visibleLength(first), visibleLength(second)));

  return rowLabels.map((label, r) =>
    `${T.colors.dim}${label.padEnd(labelWidth)}${R} `
    + cells
      .map(([first, second], i) => {
        const cell = r === 0 ? first : second;
        return i === cells.length - 1 ? cell : pad(cell, widths[i]);
      })
      .join(COL_SEP));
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

  return `${T.colors.dim}${spinner}${R} ${T.colors.text}${model}${R}${SEP}`
    + `${bar(pct)} ${T.colors.text}${padPct(pct)}%${R}${SEP}`
    + `${T.colors.text}${formatTokens(current)}/${formatTokens(size)}${R}`
    + renderPet();
}

// ── Assemble ───────────────────────────────────────────────────────────────
// Walk candidate tables from richest to plainest and take the first that
// fits. With no known width the first one always wins.

const variants = COMPACT
  ? [
      { claudeReset: true,  agReset: false, codexReset: true,  abbreviate: true },
      { claudeReset: true,  agReset: false, codexReset: false, abbreviate: true },
      { claudeReset: false, agReset: false, codexReset: false, abbreviate: true },
      { claudeReset: false, agReset: false, codexReset: false, abbreviate: true, agWorstOnly: true },
    ]
  : [
      { claudeReset: true,  agReset: true,  codexReset: true,  abbreviate: false },
      { claudeReset: true,  agReset: false, codexReset: true,  abbreviate: false },
      { claudeReset: true,  agReset: false, codexReset: false, abbreviate: true },
      { claudeReset: false, agReset: false, codexReset: false, abbreviate: true },
      { claudeReset: false, agReset: false, codexReset: false, abbreviate: true, agWorstOnly: true },
    ];

// Compact drops the header row to save a line; full keeps it.
const layoutTable = COMPACT ? renderTableInline : renderTable;

let table = [];
for (const variant of variants) {
  table = layoutTable(buildColumns(variant));
  if (!COLUMNS || table.every(l => visibleLength(l) <= COLUMNS)) break;
}

try {
  process.stdout.write([renderModelLine(), ...table].join('\n'));
} catch {}
