#!/usr/bin/env node
import { getOAuthToken } from './auth.mjs';
import { fetchUsage } from './api.mjs';
import { fetchAntigravityQuota, groupsFor, abbreviateGroupName } from './antigravity.mjs';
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
// Compact is the default: two rows instead of four, no row labels the icons
// already convey, a glyph and a tight duration in place of "Resets in", and
// narrower bars. `full` restores the roomier original layout.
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

function untilText(resetIso) {
  return resetIso ? formatTimeUntil(resetIso, TIME_STYLE) : '';
}

// "Resets in 4 hr 53 min" when roomy, "⟳ 4h53m" when compact. `padTo` pads the
// duration to a shared width, which the four-row layout needs to keep the
// columns after it aligned.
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

function renderModelPart(ctx) {
  const model = ctx?.model?.display_name ?? 'Claude';
  const size = ctx?.context_window?.context_window_size ?? 200000;
  const inp = ctx?.context_window?.current_usage?.input_tokens ?? 0;
  const cc  = ctx?.context_window?.current_usage?.cache_creation_input_tokens ?? 0;
  const cr  = ctx?.context_window?.current_usage?.cache_read_input_tokens ?? 0;
  const current = inp + cc + cr;
  const pct = size > 0 ? (current / size) * 100 : 0;

  return `${T.colors.dim}${spinner}${R} ${T.colors.text}${model}${R}${SEP}`
    + `${bar(pct)} ${T.colors.text}${padPct(pct)}%${R}${SEP}`
    + `${T.colors.text}${formatTokens(current)}/${formatTokens(size)}${R}`;
}

// One Claude rate-limit reading. `label` is dropped in compact — the icon
// already tells the 5h row from the weekly one.
function renderRatePart(iconKey, label, pct, resetIso, stale, withReset, padTo) {
  const didReset = hasReset(resetIso);
  const displayPct = didReset ? 0 : pct;

  const icon = T.icons[iconKey] ?? '';
  const staleStr = stale ? ` ${T.colors.dim}${T.staleIndicator}${R}` : '';
  const labelPart = COMPACT ? '' : `${T.colors.text}${label}${R}${SEP}`;
  const resetPart = withReset ? resetText(resetIso, didReset, padTo) : '';

  return `${T.colors.dim}${icon}${R} ${labelPart}${bar(displayPct)} ${T.colors.text}${padPct(displayPct)}%${R}${resetPart}${staleStr}`;
}

// ── Antigravity ───────────────────────────────────────────────────────────
// Antigravity groups every model into two pools (Gemini, Claude+GPT), each
// with a 5h and a weekly window — the same shape as the Claude readings.

function renderAgCell(entry, name, withReset, padTo) {
  const didReset = hasReset(entry.resetIso);
  const pct = didReset ? 0 : entry.usedPct;
  const resetPart = withReset ? resetText(entry.resetIso, didReset, padTo) : '';
  return `${T.colors.text}${name}${R} ${bar(pct)} ${T.colors.text}${padPct(pct)}%${R}${resetPart}`;
}

// The pool closest to running out — it will block work first, so it is what
// survives when the terminal is too narrow for both.
function worstOf(entries) {
  if (entries.length === 0) return null;
  return entries.reduce((worst, e) => (e.usedPct > worst.usedPct ? e : worst));
}

function renderAgWindow(windowLabel, entries, { abbreviate, withReset, padTo = 0, labelWidth = 0 }) {
  if (entries.length === 0) return '';
  const cells = entries.map((e, i) => renderAgCell(
    e,
    abbreviate ? abbreviateGroupName(e.group) : e.group,
    withReset,
    i < entries.length - 1 ? padTo : 0,
  ));
  return `${T.colors.text}${windowLabel.padEnd(labelWidth)}${R} ${cells.join(GROUP_SEP)}`;
}

// Walk candidate renderings from richest to plainest and take the first that
// fits. With no known width the first one always wins.
function firstThatFits(candidates) {
  for (const build of candidates) {
    const line = build();
    if (!COLUMNS || visibleLength(line) <= COLUMNS) return line;
  }
  return candidates[candidates.length - 1]();
}

// ── Data ───────────────────────────────────────────────────────────────────

const token = getOAuthToken();
const [{ data: usage, stale }, agEntries] = await Promise.all([
  fetchUsage(token),
  fetchAntigravityQuota(),
]);

const agFive   = groupsFor(agEntries, '5h');
const agWeekly = groupsFor(agEntries, 'weekly');
const agFiveLbl   = (COMPACT ? T.labels.agSessionShort : T.labels.agSession) ?? '5h';
const agWeeklyLbl = (COMPACT ? T.labels.agWeeklyShort  : T.labels.agWeekly)  ?? 'wk';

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

const hasRates = fivePct != null;
const hasAg    = agFive.length > 0 || agWeekly.length > 0;

// ── Layouts ────────────────────────────────────────────────────────────────

// Compact: everything Claude on one row, everything Antigravity on the next.
function renderCompact() {
  const petPart = `  ${petColor}${pet}${R}`;
  const model = renderModelPart(ctx);

  const claudeRow = withReset => {
    if (!hasRates) return `${model}${petPart}`;
    const five  = renderRatePart('session', T.labels.session, fivePct,  fiveReset,  rateStale, withReset, 0);
    const seven = renderRatePart('weekly',  T.labels.weekly,  sevenPct, sevenReset, rateStale, withReset, 0);
    return `${model}${SEP}${five}${SEP}${seven}${petPart}`;
  };

  const lines = [firstThatFits([
    () => claudeRow(true),
    () => claudeRow(false),
  ])];

  if (!hasAg) return lines;

  const icon = T.icons.antigravity ?? '▲';
  const agRow = (entriesFive, entriesWeekly, opts) => {
    const parts = [
      renderAgWindow(agFiveLbl,   entriesFive,   opts),
      renderAgWindow(agWeeklyLbl, entriesWeekly, opts),
    ].filter(Boolean);
    return `${T.colors.dim}${icon}${R} ${parts.join(AG_SEP)}`;
  };

  const worstFive   = worstOf(agFive);
  const worstWeekly = worstOf(agWeekly);
  const onlyWorst = list => (list.length > 0 ? [worstOf(list)] : []);

  lines.push(firstThatFits([
    () => agRow(agFive, agWeekly, { abbreviate: true, withReset: true }),
    () => agRow(agFive, agWeekly, { abbreviate: true, withReset: false }),
    () => agRow(onlyWorst(agFive), onlyWorst(agWeekly), { abbreviate: true, withReset: true }),
    () => agRow(onlyWorst(agFive), onlyWorst(agWeekly), { abbreviate: true, withReset: false }),
    () => '',
  ]));

  return lines.filter(Boolean);
}

// Full: the original four-row layout, with the Antigravity pools appended to
// the right of the matching Claude row.
function renderFull() {
  const lines = [`${renderModelPart(ctx)}  ${petColor}${pet}${R}`];
  if (!hasRates && !hasAg) return lines;

  // One shared width for every duration on screen keeps the columns after
  // them aligned across both rows.
  const untilWidth = [fiveReset, sevenReset, ...agEntries.map(e => e.resetIso)]
    .reduce((max, iso) => Math.max(max, untilText(iso).length), 0);
  const labelWidth = Math.max(
    agFive.length   > 0 ? agFiveLbl.length   : 0,
    agWeekly.length > 0 ? agWeeklyLbl.length : 0,
  );

  const icon = T.icons.antigravity ?? '▲';
  const agSegment = (entries, windowLabel, withReset) => {
    const body = renderAgWindow(windowLabel, entries, {
      abbreviate: false, withReset, padTo: untilWidth, labelWidth,
    });
    return body ? `${AG_SEP}${T.colors.dim}${icon}${R} ${body}` : '';
  };

  const row = (left, entries, windowLabel) => firstThatFits([
    () => left + agSegment(entries, windowLabel, true),
    () => left + agSegment(entries, windowLabel, false),
    () => left + agSegment(entries.length > 0 ? [worstOf(entries)] : [], windowLabel, true),
    () => left + agSegment(entries.length > 0 ? [worstOf(entries)] : [], windowLabel, false),
    () => left,
  ]);

  lines.push('');

  if (hasRates) {
    const five  = renderRatePart('session', T.labels.session, fivePct,  fiveReset,  rateStale, true, untilWidth);
    const seven = renderRatePart('weekly',  T.labels.weekly,  sevenPct, sevenReset, rateStale, true, untilWidth);
    lines.push(row(five,  agFive,   agFiveLbl));
    lines.push(row(seven, agWeekly, agWeeklyLbl));
  } else {
    // Antigravity on its own — drop the leading separator so it starts the row.
    for (const [label, entries] of [[agFiveLbl, agFive], [agWeeklyLbl, agWeekly]]) {
      if (entries.length === 0) continue;
      lines.push(agSegment(entries, label, true).slice(AG_SEP.length));
    }
  }

  return lines;
}

try {
  process.stdout.write((COMPACT ? renderCompact() : renderFull()).join('\n'));
} catch {}
