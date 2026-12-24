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

// ── Status scale (themes with `status`) ───────────────────────────────────
// Bar = one solid status color; text = neutral inks; state = icon + label.
const rgb = (c) => ansi.rgb(...c);
const S = T.status;
const INK  = S ? rgb(S.ink)  : T.colors.text;
const INK2 = S ? rgb(S.ink2) : T.colors.dim;
// Smooth fill color for a percentage, interpolated between S.blend anchors
function blendColor(pct) {
  const B = S.blend;
  if (!B) return null;
  const p = Math.max(0, Math.min(100, pct));
  for (let i = 1; i < B.length; i++) {
    const [p1, c1] = B[i], [p0, c0] = B[i - 1];
    if (p <= p1) {
      const t = p1 > p0 ? (p - p0) / (p1 - p0) : 0;
      return c0.map((v, k) => Math.round(v + (c1[k] - v) * t));
    }
  }
  return B[B.length - 1][1];
}
// Returns { bar, color, label, soft, tag }
function styled(_key, pct) {
  if (S) {
    const lv = [...S.levels].reverse().find((l) => pct >= l.min) ?? S.levels[0];
    const fill = blendColor(pct) ?? lv.rgb;
    return {
      fill,
      bar: buildBar(pct, T.bar.width, T.bar.fill, T.bar.empty, rgb(fill), rgb(S.track)),
      color: ansi.bold + INK,
      label: INK2,
      soft: INK,
      tag: ` ${rgb(fill)}${lv.icon}${R} ${INK2}${lv.label.padEnd(4)}${R}`,
    };
  }
  const barColor = pct >= T.critThreshold ? T.colors.barCrit
    : pct >= T.warnThreshold ? T.colors.barWarn
    : T.colors.barOk;
  return {
    bar: buildBar(pct, T.bar.width, T.bar.fill, T.bar.empty, barColor, T.colors.barEmpty),
    color: T.colors.text, label: T.colors.text, soft: T.colors.dim, tag: '',
  };
}

// ── Model name + reasoning effort (short form) ────────────────────────────
const EFFORT_SHORT = { low: 'L', medium: 'M', high: 'H', xhigh: 'XH', max: 'MAX' };
// Same green / yellow / red as the meters; high and above are all red
const [EFFORT_LOW, EFFORT_MED, EFFORT_HIGH] = S
  ? [S.levels[0], S.levels[1], S.levels[S.levels.length - 1]].map((l) => ansi.bold + rgb(l.rgb))
  : [T.colors.barOk, T.colors.barWarn, T.colors.barCrit];
const EFFORT_COLOR = { low: EFFORT_LOW, medium: EFFORT_MED, high: EFFORT_HIGH, xhigh: EFFORT_HIGH, max: EFFORT_HIGH };
// "Opus 5.6 · M" — the effort part is left out when Claude Code sends no level
function modelLabel(ctx) {
  const model = ctx?.model?.display_name ?? 'Claude';
  const level = ctx?.effort?.level;
  const effort = level ? ` ${INK2}·${R} ${EFFORT_COLOR[level] ?? INK}${EFFORT_SHORT[level] ?? level}${R}` : '';
  return `${INK2}${spinner}${R} ${S ? ansi.bold + INK : T.colors.text}${model}${R}${effort}`;
}

// ── Line 1: Context window + model + pet ──────────────────────────────────
function renderContextLine(ctx) {
  const size = ctx?.context_window?.context_window_size ?? 200000;
  const inp = ctx?.context_window?.current_usage?.input_tokens ?? 0;
  const cc  = ctx?.context_window?.current_usage?.cache_creation_input_tokens ?? 0;
  const cr  = ctx?.context_window?.current_usage?.cache_read_input_tokens ?? 0;
  const current = inp + cc + cr;
  const pct = size > 0 ? (current / size) * 100 : 0;

  const s = styled('ctx', pct);
  const pctStr = padPct(pct);
  const used = formatTokens(current);
  const total = formatTokens(size);

  const modelPart = modelLabel(ctx);
  const ctxPart   = `${s.bar} ${s.color}${pctStr}%${R}${s.tag}${SEP}${INK}${used}${R}${INK2}/${total}${R}`;
  const petPart   = `  ${petColor}${pet}${R}`;

  return `${modelPart}${SEP}${ctxPart}${petPart}`;
}

// ── Lines 2-3: Rate limits (5h + 7d) ──────────────────────────────────────
function renderRateLine(iconKey, label, pct, resetIso, stale) {
  // If resets_at has already passed, we know the window reset — override to 0%
  // This ensures correct display even if cache hasn't been cleared yet
  const didReset = resetIso && new Date(resetIso).getTime() < Date.now();
  const displayPct = didReset ? 0 : pct;

  const s = styled(iconKey, displayPct);
  const icon = T.icons[iconKey] ?? '';
  const bar  = s.bar;
  const pctStr = padPct(displayPct);
  const staleStr = stale ? ` ${T.colors.dim}${T.staleIndicator}${R}` : '';

  let untilPart;
  if (didReset) {
    untilPart = `${SEP}${T.colors.barOk}↻ Reset${R}`;
  } else {
    const untilStr = resetIso ? formatTimeUntil(resetIso, true) : '';
    untilPart = untilStr
      ? `${SEP}${INK2}Resets in${R} ${s.soft}${untilStr}${R}`
      : '';
  }

  return `${icon} ${s.label}${label}${R}${SEP}${bar} ${s.color}${pctStr}%${R}${s.tag}${untilPart}${staleStr}`;
}

// ── Single-line layout (default) ──────────────────────────────────────────
// ⠋ Opus 5.5 │ ctx ▆▆▆▆▆▆ 9% ✓ 91k/1.0m │ 5h ▆▆▆▆▆▆ 12% ✓ ↻1h24m │ 7d … │ (=^.^=)
const INLINE_BAR = 6;
function compactUntil(iso) {
  const diff = new Date(iso) - Date.now();
  if (!(diff > 0)) return 'now';
  const m = Math.floor(diff / 60_000);
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60;
  if (d > 0) return `${d}d${h}h`;
  if (h > 0) return `${h}h${String(mm).padStart(2, '0')}m`;
  return `${mm}m`;
}
// One meter segment: label, bar, %, state icon (+ word only when not ok), extra
function segment(key, label, pct, extra) {
  const s = styled(key, pct);
  let tag = '';
  if (S) {
    const lv = [...S.levels].reverse().find((l) => pct >= l.min) ?? S.levels[0];
    tag = ` ${rgb(s.fill)}${lv.icon}${R}` + (lv === S.levels[0] ? '' : ` ${ansi.bold}${rgb(s.fill)}${lv.label}${R}`);
  }
  return `${INK2}${label}${R} ${s.bar} ${s.color}${Math.round(pct)}%${R}${tag}${extra ? ` ${extra}` : ''}`;
}
function renderInline(ctx, usage, stale) {
  const size = ctx?.context_window?.context_window_size ?? 200000;
  const cu = ctx?.context_window?.current_usage ?? {};
  const current = (cu.input_tokens ?? 0) + (cu.cache_creation_input_tokens ?? 0) + (cu.cache_read_input_tokens ?? 0);
  const ctxPct = size > 0 ? (current / size) * 100 : 0;

  const parts = [
    modelLabel(ctx),
    segment('ctx', 'ctx', ctxPct, `${INK}${formatTokens(current)}${R}${INK2}/${formatTokens(size)}${R}`),
  ];

  const rate = (key, label, win, ctxWin) => {
    let pct = win?.utilization ?? ctxWin?.used_percentage;
    if (pct == null) return;
    const reset = win?.resets_at ?? null;
    const didReset = reset && new Date(reset).getTime() < Date.now();
    if (didReset) pct = 0;
    const extra = didReset ? `${INK2}↻ reset${R}`
      : reset ? `${INK2}↻${R} ${INK}${compactUntil(reset)}${R}` : '';
    const st = stale ? `${INK2}${T.staleIndicator}${R}` : '';
    parts.push(segment(key, label, pct, extra + st));
  };
  rate('session', '5h', usage?.five_hour, ctx?.rate_limits?.five_hour);
  rate('weekly',  '7d', usage?.seven_day, ctx?.rate_limits?.seven_day);

  return parts.join(SEP);
}

// ── Main ───────────────────────────────────────────────────────────────────
const token = getOAuthToken();
const { data: usage, stale } = await fetchUsage(token);

if ((process.env.CLAUDE_STATUSINLINE_LAYOUT ?? 'inline') !== 'multi') {
  T.bar = { ...T.bar, width: INLINE_BAR };
  process.stdout.write(renderInline(ctx, usage, stale));
  process.exit(0);
}

const line1 = renderContextLine(ctx);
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
