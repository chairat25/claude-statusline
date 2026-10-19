// Single-line statusline renderer. Pure: takes already-collected readings,
// a style from styles.mjs and a theme, and returns one ANSI string.
//
// A reading is { pct, resetIso } or null when the window was not reported.
import { ansi, formatTokens, formatDualReset } from './format.mjs';
import { abbreviateGroupName } from './antigravity.mjs';

const R = ansi.reset;

export function hasReset(resetIso) {
  return Boolean(resetIso) && new Date(resetIso).getTime() < Date.now();
}

export function severityColor(T, pct) {
  if (pct >= T.critThreshold) return T.colors.barCrit;
  if (pct >= T.warnThreshold) return T.colors.barWarn;
  return T.colors.barOk;
}

// Same thresholds, in the brighter single-line palette when the theme has one.
function pctColor(T, pct) {
  if (pct >= T.critThreshold) return T.colors.pctCrit ?? T.colors.barCrit;
  if (pct >= T.warnThreshold) return T.colors.pctWarn ?? T.colors.barWarn;
  return T.colors.pctOk ?? T.colors.barOk;
}

function iconColor(T, key) {
  return T.colors.icons?.[key] ?? T.colors.dim;
}

// A bare percentage colored by threshold. A reset time that has already
// passed means the window rolled over, so the stored number no longer
// applies. `snapshot` marks a source that is not refetched (Codex) — once it
// rolls over there is nothing live behind the number, so it is flagged stale.
function pctColored(T, reading, snapshot) {
  if (!reading) return `${T.colors.dim}${T.icons.missing ?? '—'}${R}`;
  const didReset = hasReset(reading.resetIso);
  const shown = didReset ? 0 : Math.round(reading.pct ?? 0);
  const stale = didReset && snapshot ? `${T.colors.dim}${T.staleIndicator}${R}` : '';
  return `${pctColor(T, shown)}${shown}${R}${stale}`;
}

// "5h%/wk%" — the session and weekly reading for one pool, side by side.
export function dual(T, five, week, snapshot = false) {
  const mark = T.colors.text;
  return `${pctColored(T, five, snapshot)}${mark}/${R}`
    + `${pctColored(T, week, snapshot)}${mark}%${R}`;
}

// Every inner reset would also clear the background, so re-apply it after each.
function pill(content, bg) {
  if (!bg) return content;
  return `${bg} ${content.replaceAll(R, R + bg)} ${R}`;
}

function label(T, text, color = T.colors.label ?? T.colors.text) {
  return `${color}${text}${R}`;
}

function withIcon(T, style, icon, body, color = T.colors.dim) {
  return style.icons && icon ? `${color}${icon}${R} ${body}` : body;
}

function readingBg(T, style, isClaude) {
  if (style.pills === 'all' || (style.pills === 'claude' && isClaude)) return T.colors.pill;
  return '';
}

// ── Segments ───────────────────────────────────────────────────────────────

function modelSegment(T, style, data) {
  const icon = data.spinner ?? T.icons.dot;
  const color = data.spinner ? T.colors.dim : (T.colors.live ?? T.colors.barOk);
  return withIcon(T, style, icon, label(T, data.model), color);
}

function effortSegment(T, style, effort) {
  if (!effort) return '';
  const color = T.colors.effort?.[effort];
  return withIcon(T, style, T.icons.effort, label(T, effort, color), color);
}

function contextSegments(T, style, { current, size }) {
  const pct = size > 0 ? (current / size) * 100 : 0;
  return [
    withIcon(T, style, T.icons.tokens, label(T, `${formatTokens(current)}/${formatTokens(size)}`),
      iconColor(T, 'tokens')),
    withIcon(T, style, T.icons.context, `${pctColor(T, pct)}${Math.round(pct)}%${R}`,
      iconColor(T, 'context')),
  ];
}

function claudeSegment(T, style, claude) {
  if (!claude || (!claude.five && !claude.week)) return '';
  const stale = claude.stale ? ` ${T.colors.dim}${T.staleIndicator}${R}` : '';
  const reading = pill(dual(T, claude.five, claude.week), readingBg(T, style, true));
  const segment = withIcon(T, style, T.icons.claude, `${label(T, 'Claude')} ${reading}${stale}`,
    iconColor(T, 'claude'));
  return style.accent ? pill(segment, T.colors.accentBg) : segment;
}

// When the session and weekly windows reset. Text-only styles still keep the
// small reset glyph — a bare "4h13m/23h43m" reads like another ratio.
function resetSegment(T, style, claude) {
  const resets = formatDualReset(claude?.five?.resetIso, claude?.week?.resetIso);
  if (!resets) return '';
  const icon = style.icons ? T.icons.time : T.icons.resets;
  return `${iconColor(T, 'time')}${icon}${R} ${label(T, resets)}`;
}

function antigravitySegment(T, style, groups) {
  if (!groups?.length) return '';
  const pools = groups.map(g => {
    const name = abbreviateGroupName(g.group);
    const icon = T.icons.agGroupIcons?.[name] ?? T.icons.agGroup;
    const reading = pill(dual(T, g.five, g.week), readingBg(T, style, false));
    return withIcon(T, style, icon, `${label(T, name)} ${reading}`, iconColor(T, name));
  }).join(` ${T.colors.dim}${T.icons.groupSep ?? '·'}${R} `);
  if (!style.agHeader) return pools;
  const header = withIcon(T, style, T.icons.antigravity, label(T, 'Antigravity'), iconColor(T, 'antigravity'));
  return `${header}  ${pools}`;
}

function codexSegment(T, style, codex) {
  if (!codex || (!codex.five && !codex.week)) return '';
  const reading = pill(dual(T, codex.five, codex.week, true), readingBg(T, style, false));
  return withIcon(T, style, T.icons.codex, `${label(T, 'Codex')} ${reading}`, iconColor(T, 'codex'));
}

// ── Line ───────────────────────────────────────────────────────────────────

export function renderLine(data, style, T) {
  const segments = [
    modelSegment(T, style, data),
    effortSegment(T, style, data.effort),
    ...contextSegments(T, style, data.tokens),
    claudeSegment(T, style, data.claude),
    resetSegment(T, style, data.claude),
    antigravitySegment(T, style, data.antigravity),
    codexSegment(T, style, data.codex),
  ].filter(Boolean);

  const edge = style.accent ? `${T.colors.live ?? ''}${T.icons.accentBar}${R} ` : '';
  return edge + segments.join(`${T.colors.sep}${style.sep}${R}`);
}
