#!/usr/bin/env node
import { getOAuthToken } from './auth.mjs';
import { fetchUsage } from './api.mjs';
import { buildBar, formatTokens, formatResetTime, formatTimeUntil, padPct, ansi } from './format.mjs';
import { loadTheme } from './themes.mjs';
import { isBusy, getFrame } from './state.mjs';

// Read Claude Code statusline stdin
const chunks = [];
for await (const chunk of process.stdin) chunks.push(chunk);
const raw = Buffer.concat(chunks).toString('utf8').trim();

let ctx = null;
try { ctx = raw ? JSON.parse(raw) : null; } catch {}

const themeName = process.env.CLAUDE_STATUSINLINE_THEME ?? 'default';
const T = loadTheme(themeName);
const R = ansi.reset;
const SEP = ` ${T.colors.sep}|${R} `;

// ── Animation state ────────────────────────────────────────────────────────
const busy = isBusy();
const anim = T.animation;
const petFrames = busy ? anim.pet.busy : anim.pet.idle;
const petSpeedMs = busy ? anim.busySpeedMs : anim.idleSpeedMs;
const pet = getFrame(petFrames, petSpeedMs);
const spinner = busy ? getFrame(anim.spinner, anim.spinSpeedMs) : T.icons.model;
const petColor = T.colors.pet ?? T.colors.text;

// ── Line 1: Context window + model + pet ──────────────────────────────────
function renderContextLine(ctx) {
  const model = ctx?.model?.display_name ?? 'Claude';
  const size = ctx?.context_window?.context_window_size ?? 200000;
  const inp = ctx?.context_window?.current_usage?.input_tokens ?? 0;
  const cc  = ctx?.context_window?.current_usage?.cache_creation_input_tokens ?? 0;
  const cr  = ctx?.context_window?.current_usage?.cache_read_input_tokens ?? 0;
  const current = inp + cc + cr;
  const pct = size > 0 ? (current / size) * 100 : 0;

  const barColor = pct >= T.critThreshold ? T.colors.barCrit
    : pct >= T.warnThreshold ? T.colors.barWarn
    : T.colors.barOk;

  const bar  = buildBar(pct, T.bar.width, T.bar.fill, T.bar.empty, barColor, T.colors.barEmpty);
  const pctStr = padPct(pct);
  const used = formatTokens(current);
  const total = formatTokens(size);

  const modelPart = `${T.colors.dim}${spinner}${R} ${T.colors.text}${model}${R}`;
  const ctxPart   = `${bar} ${T.colors.text}${pctStr}%${R}${SEP}${T.colors.text}${used}/${total}${R}`;
  const petPart   = `  ${petColor}${pet}${R}`;

  return `${modelPart}${SEP}${ctxPart}${petPart}`;
}

// ── Lines 2-3: Rate limits (5h + 7d) ──────────────────────────────────────
function renderRateLine(iconKey, label, pct, resetIso, stale) {
  // If resets_at has already passed, we know the window reset — override to 0%
  // This ensures correct display even if cache hasn't been cleared yet
  const didReset = resetIso && new Date(resetIso).getTime() < Date.now();
  const displayPct = didReset ? 0 : pct;

  const barColor = displayPct >= T.critThreshold ? T.colors.barCrit
    : displayPct >= T.warnThreshold ? T.colors.barWarn
    : T.colors.barOk;

  const icon = T.icons[iconKey] ?? '';
  const bar  = buildBar(displayPct, T.bar.width, T.bar.fill, T.bar.empty, barColor, T.colors.barEmpty);
  const pctStr = padPct(displayPct);
  const staleStr = stale ? ` ${T.colors.dim}${T.staleIndicator}${R}` : '';

  let untilPart;
  if (didReset) {
    untilPart = `${SEP}${T.colors.barOk}↻ Reset${R}`;
  } else {
    const untilStr = resetIso ? formatTimeUntil(resetIso, true) : '';
    untilPart = untilStr
      ? `${SEP}${T.colors.dim}Resets in${R} ${T.colors.text}${untilStr}${R}`
      : '';
  }

  return `${T.colors.dim}${icon}${R} ${T.colors.text}${label}${R}${SEP}${bar} ${T.colors.text}${pctStr}%${R}${untilPart}${staleStr}`;
}

// ── Main ───────────────────────────────────────────────────────────────────
const line1 = renderContextLine(ctx);

const token = getOAuthToken();
const { data: usage, stale } = await fetchUsage(token);

const lines = [line1];

if (usage?.five_hour != null || usage?.seven_day != null) {
  const fivePct   = usage?.five_hour?.utilization ?? 0;
  const fiveReset = usage?.five_hour?.resets_at   ?? null;
  const sevenPct  = usage?.seven_day?.utilization ?? 0;
  const sevenReset = usage?.seven_day?.resets_at  ?? null;

  lines.push('');
  lines.push(renderRateLine('session', T.labels.session, fivePct,  fiveReset,  stale));
  lines.push(renderRateLine('weekly',  T.labels.weekly,  sevenPct, sevenReset, stale));
} else if (ctx?.rate_limits) {
  const fivePct  = ctx.rate_limits?.five_hour?.used_percentage ?? 0;
  const sevenPct = ctx.rate_limits?.seven_day?.used_percentage ?? 0;
  lines.push('');
  lines.push(renderRateLine('session', T.labels.session, fivePct,  null, true));
  lines.push(renderRateLine('weekly',  T.labels.weekly,  sevenPct, null, true));
}

process.stdout.write(lines.join('\n'));
