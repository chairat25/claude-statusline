#!/usr/bin/env node
import { getOAuthToken } from './auth.mjs';
import { fetchUsage } from './api.mjs';
import { fetchAntigravityQuota, worstFor } from './antigravity.mjs';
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

// "Resets in 4 hr 53 min" when roomy, "⟳4h53m" when compact.
function resetText(resetIso, didReset) {
  if (didReset) {
    return COMPACT
      ? `${TIGHT}${T.colors.barOk}${T.icons.resets ?? '⟳'}now${R}`
      : `${TIGHT}${T.colors.barOk}↻ Reset${R}`;
  }
  const until = resetIso ? formatTimeUntil(resetIso, TIME_STYLE) : '';
  if (!until) return '';
  return COMPACT
    ? `${TIGHT}${T.colors.dim}${T.icons.resets ?? '⟳'}${R}${T.colors.text}${until}${R}`
    : `${TIGHT}${T.colors.dim}Resets in${R} ${T.colors.text}${until}${R}`;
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
function renderRateLine(iconKey, label, pct, resetIso, stale) {
  // If resets_at has already passed, we know the window reset — override to 0%
  // This ensures correct display even if cache hasn't been cleared yet
  const didReset = Boolean(resetIso) && new Date(resetIso).getTime() < Date.now();
  const displayPct = didReset ? 0 : pct;

  const icon = T.icons[iconKey] ?? '';
  const staleStr = stale ? ` ${T.colors.dim}${T.staleIndicator}${R}` : '';
  // The icons already tell the two rows apart, so compact drops the words.
  const labelPart = COMPACT ? '' : `${T.colors.text}${label}${R}${SEP}`;

  return `${T.colors.dim}${icon}${R} ${labelPart}${bar(displayPct)} ${T.colors.text}${padPct(displayPct)}%${R}${resetText(resetIso, didReset)}${staleStr}`;
}

// ── Right-hand segment: Antigravity quota ─────────────────────────────────
// Antigravity groups every model into two pools (Gemini, Claude+GPT), each
// with a 5h and a weekly window — the same shape as the Claude rows on the
// left. Only the pool closest to running out is shown; it is the one that
// will block work first.
function renderAntigravitySegment(entry, windowLabel, widths, withReset) {
  if (!entry) return '';

  const didReset = Boolean(entry.resetIso) && new Date(entry.resetIso).getTime() < Date.now();
  const pct = didReset ? 0 : entry.usedPct;

  const icon = T.icons.antigravity ?? '▲';
  // Window first, then group — both padded so the two rows form clean columns
  // whichever group happens to be the worst in each window.
  const label = `${windowLabel.padEnd(widths.window)} ${entry.group.padEnd(widths.group)}`;
  const untilPart = withReset ? resetText(entry.resetIso, didReset) : '';

  return `${AG_SEP}${T.colors.dim}${icon}${R} ${T.colors.text}${label}${R}${TIGHT}${bar(pct)} ${T.colors.text}${padPct(pct)}%${R}${untilPart}`;
}

// Drops the reset text before letting a line wrap, but only when the terminal
// width is known.
function joinWithinWidth(left, entry, windowLabel, widths) {
  const full = left + renderAntigravitySegment(entry, windowLabel, widths, true);
  if (!COLUMNS || visibleLength(full) <= COLUMNS) return full;

  const compact = left + renderAntigravitySegment(entry, windowLabel, widths, false);
  if (visibleLength(compact) <= COLUMNS) return compact;

  return left;
}

// ── Main ───────────────────────────────────────────────────────────────────
const line1 = renderContextLine(ctx);

const token = getOAuthToken();
const [{ data: usage, stale }, agEntries] = await Promise.all([
  fetchUsage(token),
  fetchAntigravityQuota(),
]);

const agFive      = worstFor(agEntries, '5h');
const agWeekly    = worstFor(agEntries, 'weekly');
const agFiveLbl   = (COMPACT ? T.labels.agSessionShort : T.labels.agSession) ?? '5h';
const agWeeklyLbl = (COMPACT ? T.labels.agWeeklyShort  : T.labels.agWeekly)  ?? 'wk';
const agWidths = {
  group:  Math.max(agFive?.group.length ?? 0, agWeekly?.group.length ?? 0),
  window: Math.max(agFive ? agFiveLbl.length : 0, agWeekly ? agWeeklyLbl.length : 0),
};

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

if (fivePct != null) {
  const five  = renderRateLine('session', T.labels.session, fivePct,  fiveReset,  rateStale);
  const seven = renderRateLine('weekly',  T.labels.weekly,  sevenPct, sevenReset, rateStale);
  if (!COMPACT) lines.push('');
  lines.push(joinWithinWidth(five,  agFive,   agFiveLbl,   agWidths));
  lines.push(joinWithinWidth(seven, agWeekly, agWeeklyLbl, agWidths));
} else if (agFive || agWeekly) {
  // Antigravity data on its own is still worth showing when Claude's is not
  // available — drop the leading separator so the segment starts the line.
  if (!COMPACT) lines.push('');
  if (agFive)   lines.push(renderAntigravitySegment(agFive,   agFiveLbl,   agWidths, true).slice(AG_SEP.length));
  if (agWeekly) lines.push(renderAntigravitySegment(agWeekly, agWeeklyLbl, agWidths, true).slice(AG_SEP.length));
}

try {
  process.stdout.write(lines.join('\n'));
} catch {}
