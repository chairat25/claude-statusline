#!/usr/bin/env node
import { getOAuthToken } from './auth.mjs';
import { fetchUsage } from './api.mjs';
import { fetchAntigravityQuota, groupsFor, worstFor } from './antigravity.mjs';
import { buildBar, formatTokens, formatTimeUntil, padPct, ansi, visibleLength } from './format.mjs';
import { loadTheme } from './themes.mjs';
import { isBusy, getFrame } from './state.mjs';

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
// Compact is the default: it drops the row labels the icons already convey,
// shortens the reset text to a glyph plus a tight duration, and narrows the
// bars. `full` restores the roomier original layout.
const COMPACT = process.env.CLAUDE_STATUSINLINE_DENSITY !== 'full';

const BAR_WIDTH  = COMPACT ? Math.min(T.bar.width, 6) : T.bar.width;
const TIME_STYLE = COMPACT ? 'tight' : 'verbose';
const SEP        = COMPACT ? '  ' : ` ${T.colors.sep}|${R} `;
// Inside a single reading — a bar and its percentage, a percentage and its
// reset time — compact uses one space so the eye groups them together.
const TIGHT      = COMPACT ? ' ' : SEP;
const AG_SEP     = COMPACT
  ? ` ${T.colors.sep}${T.icons.agSep ?? '│'}${R} `
  : `  ${T.colors.sep}${T.icons.agSep ?? '│'}${R}  `;
const GROUP_SEP  = ` ${T.colors.sep}${T.icons.groupSep ?? '·'}${R} `;

// Only trim when the terminal width is actually known — guessing produces
// worse output than a line that wraps.
const COLUMNS = Number(process.env.COLUMNS) || 0;

// ── Animation state ────────────────────────────────────────────────────────
const busy = isBusy();
const anim = T.animation;
const petFrames = busy ? anim.pet.busy : anim.pet.idle;
const petSpeedMs = busy ? anim.busySpeedMs : anim.idleSpeedMs;
const pet = getFrame(petFrames, petSpeedMs);
const spinner = busy ? getFrame(anim.spinner, anim.spinSpeedMs) : T.icons.model;
const petColor = T.colors.pet ?? T.colors.text;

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

function untilText(resetIso) {
  return resetIso ? formatTimeUntil(resetIso, TIME_STYLE) : '';
}

// "Resets in 4 hr 53 min" when roomy, "⟳ 4h53m" when compact. Durations are
// padded to a shared width so every column downstream of them lines up.
function resetText(resetIso, didReset, padTo = 0) {
  if (didReset) {
    return COMPACT
      ? `${TIGHT}${T.colors.barOk}${T.icons.resets ?? '⟳'} now${R}${' '.repeat(Math.max(0, padTo - 3))}`
      : `${TIGHT}${T.colors.barOk}↻ Reset${R}`;
  }
  const until = untilText(resetIso);
  if (!until) return '';
  const padded = until.padEnd(padTo);
  return COMPACT
    ? `${TIGHT}${T.colors.dim}${T.icons.resets ?? '⟳'}${R} ${T.colors.text}${padded}${R}`
    : `${TIGHT}${T.colors.dim}Resets in${R} ${T.colors.text}${padded}${R}`;
}

// ── Line 1: Context window + model + pet ──────────────────────────────────
function renderContextLine(ctx) {
  const model = ctx?.model?.display_name ?? 'Claude';
  const size = ctx?.context_window?.context_window_size ?? 200000;
  const inp = ctx?.context_window?.current_usage?.input_tokens ?? 0;
  const cc  = ctx?.context_window?.current_usage?.cache_creation_input_tokens ?? 0;
  const cr  = ctx?.context_window?.current_usage?.cache_read_input_tokens ?? 0;
  const current = inp + cc + cr;
  const pct = size > 0 ? (current / size) * 100 : 0;

  const used = formatTokens(current);
  const total = formatTokens(size);

  const modelPart = `${T.colors.dim}${spinner}${R} ${T.colors.text}${model}${R}`;
  const ctxPart   = `${bar(pct)} ${T.colors.text}${padPct(pct)}%${R}${SEP}${T.colors.text}${used}/${total}${R}`;
  const petPart   = `  ${petColor}${pet}${R}`;

  return `${modelPart}${SEP}${ctxPart}${petPart}`;
}

// ── Lines 2-3: Rate limits (5h + 7d) ──────────────────────────────────────
function renderRateLine(iconKey, label, pct, resetIso, stale, padTo) {
  // If resets_at has already passed, we know the window reset — override to 0%
  // This ensures correct display even if cache hasn't been cleared yet
  const didReset = hasReset(resetIso);
  const displayPct = didReset ? 0 : pct;

  const icon = T.icons[iconKey] ?? '';
  const staleStr = stale ? ` ${T.colors.dim}${T.staleIndicator}${R}` : '';
  // The icons already tell the two rows apart, so compact drops the words.
  const labelPart = COMPACT ? '' : `${T.colors.text}${label}${R}${SEP}`;

  return `${T.colors.dim}${icon}${R} ${labelPart}${bar(displayPct)} ${T.colors.text}${padPct(displayPct)}%${R}${resetText(resetIso, didReset, padTo)}${staleStr}`;
}

// ── Right-hand segment: Antigravity quota ─────────────────────────────────
// Antigravity groups every model into two pools (Gemini, Claude+GPT), each
// with a 5h and a weekly window — the same shape as the Claude rows on the
// left. Both pools are shown; the narrower the terminal, the more the row
// gives up, ending with just the pool closest to running out.
function renderAgCell(entry, withReset, padTo) {
  const didReset = hasReset(entry.resetIso);
  const pct = didReset ? 0 : entry.usedPct;
  const resetPart = withReset ? resetText(entry.resetIso, didReset, padTo) : '';
  return `${T.colors.text}${entry.group}${R} ${bar(pct)} ${T.colors.text}${padPct(pct)}%${R}${resetPart}`;
}

function renderAgRow(windowLabel, entries, windowWidth, withReset, padTo) {
  if (entries.length === 0) return '';
  const icon = T.icons.antigravity ?? '▲';
  // The trailing cell needs no padding — nothing follows it to line up with.
  const cells = entries.map((e, i) =>
    renderAgCell(e, withReset, i < entries.length - 1 ? padTo : 0));
  return `${AG_SEP}${T.colors.dim}${icon}${R} ${T.colors.text}${windowLabel.padEnd(windowWidth)}${R} ${cells.join(GROUP_SEP)}`;
}

// Give up detail one step at a time rather than letting the line wrap, but
// only when the terminal width is actually known.
function joinWithinWidth(left, windowLabel, all, windowWidth, padTo) {
  const worst = all.length > 0 ? all.reduce((w, e) => (e.usedPct > w.usedPct ? e : w)) : null;
  const attempts = [
    () => renderAgRow(windowLabel, all, windowWidth, true, padTo),
    () => renderAgRow(windowLabel, all, windowWidth, false, padTo),
    () => (worst ? renderAgRow(windowLabel, [worst], windowWidth, true, 0) : ''),
    () => (worst ? renderAgRow(windowLabel, [worst], windowWidth, false, 0) : ''),
    () => '',
  ];

  for (const build of attempts) {
    const line = left + build();
    if (!COLUMNS || visibleLength(line) <= COLUMNS) return line;
  }
  return left;
}

// ── Main ───────────────────────────────────────────────────────────────────
const line1 = renderContextLine(ctx);

const token = getOAuthToken();
const [{ data: usage, stale }, agEntries] = await Promise.all([
  fetchUsage(token),
  fetchAntigravityQuota(),
]);

const agFive      = groupsFor(agEntries, '5h');
const agWeekly    = groupsFor(agEntries, 'weekly');
const agFiveLbl   = (COMPACT ? T.labels.agSessionShort : T.labels.agSession) ?? '5h';
const agWeeklyLbl = (COMPACT ? T.labels.agWeeklyShort  : T.labels.agWeekly)  ?? 'wk';
const agWindowWidth = Math.max(
  agFive.length   > 0 ? agFiveLbl.length   : 0,
  agWeekly.length > 0 ? agWeeklyLbl.length : 0,
);

const lines = [line1];

let fivePct = null, fiveReset = null, sevenPct = null, sevenReset = null, rateStale = stale;

if (usage?.five_hour != null || usage?.seven_day != null) {
  fivePct    = usage?.five_hour?.utilization ?? 0;
  fiveReset  = usage?.five_hour?.resets_at   ?? null;
  sevenPct   = usage?.seven_day?.utilization ?? 0;
  sevenReset = usage?.seven_day?.resets_at   ?? null;
} else if (ctx?.rate_limits) {
  fivePct  = ctx.rate_limits?.five_hour?.used_percentage ?? 0;
  sevenPct = ctx.rate_limits?.seven_day?.used_percentage ?? 0;
  rateStale = true;
}

// One shared width for every duration on screen, so the columns after them
// stay aligned across both rows.
const untilWidth = [fiveReset, sevenReset, ...agEntries.map(e => e.resetIso)]
  .reduce((max, iso) => Math.max(max, untilText(iso).length), 0);

if (fivePct != null) {
  const five  = renderRateLine('session', T.labels.session, fivePct,  fiveReset,  rateStale, untilWidth);
  const seven = renderRateLine('weekly',  T.labels.weekly,  sevenPct, sevenReset, rateStale, untilWidth);
  if (!COMPACT) lines.push('');
  lines.push(joinWithinWidth(five,  agFiveLbl,   agFive,   agWindowWidth, untilWidth));
  lines.push(joinWithinWidth(seven, agWeeklyLbl, agWeekly, agWindowWidth, untilWidth));
} else if (agFive.length > 0 || agWeekly.length > 0) {
  // Antigravity data on its own is still worth showing when Claude's is not
  // available — drop the leading separator so the segment starts the line.
  if (!COMPACT) lines.push('');
  for (const [label, entries] of [[agFiveLbl, agFive], [agWeeklyLbl, agWeekly]]) {
    if (entries.length === 0) continue;
    lines.push(renderAgRow(label, entries, agWindowWidth, true, untilWidth).slice(AG_SEP.length));
  }
}

try {
  process.stdout.write(lines.join('\n'));
} catch {}
