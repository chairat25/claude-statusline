// ANSI color helpers — no external dependencies
const ESC = '\x1b[';
const R = `${ESC}0m`;

export const ansi = {
  reset: R,
  dim: `${ESC}2m`,
  bold: `${ESC}1m`,
  rgb: (r, g, b) => `${ESC}38;2;${r};${g};${b}m`,
  bg: (r, g, b) => `${ESC}48;2;${r};${g};${b}m`,
};

export function buildBar(pct, width, fillChar = '▆', emptyChar = '▆', fillColor = '', emptyColor = '') {
  const clamped = Math.max(0, Math.min(100, Math.round(pct)));
  const filled = Math.round((clamped / 100) * width);
  const empty = width - filled;
  const reset = (fillColor || emptyColor) ? R : '';
  return `${fillColor}${fillChar.repeat(filled)}${emptyColor}${emptyChar.repeat(empty)}${reset}`;
}

export function formatTokens(n) {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}m`;
  if (n >= 1_000) return `${Math.round(n / 1000)}k`;
  return String(n);
}

export function formatResetTime(isoStr, style = 'time') {
  if (!isoStr || isoStr === 'null') return '';
  try {
    const d = new Date(isoStr);
    if (isNaN(d)) return '';
    if (style === 'time') {
      return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
    }
    // datetime
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
      + ', '
      + d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
  } catch {
    return '';
  }
}

// style: 'verbose' → "4 hr 53 min", 'short' → "4h 53m", 'tight' → "4h53m"
// Booleans are still accepted for callers written against the old signature.
export function formatTimeUntil(isoStr, style = 'short') {
  if (!isoStr) return '';
  const mode = style === true ? 'verbose' : style === false ? 'short' : style;
  try {
    const diff = new Date(isoStr) - Date.now();
    if (diff <= 0) return 'now';
    const totalHours = Math.floor(diff / 3_600_000);
    const d = Math.floor(totalHours / 24);
    const h = totalHours % 24;
    const m = Math.floor((diff % 3_600_000) / 60_000);
    if (mode === 'verbose') {
      if (d > 0) return `${d} d ${h} hr`;
      if (totalHours > 0) return `${totalHours} hr ${m} min`;
      return `${m} min`;
    }
    const gap = mode === 'tight' ? '' : ' ';
    if (d > 0) return `${d}d${gap}${h}h`;
    if (totalHours > 0) return `${totalHours}h${gap}${m}m`;
    return `${m}m`;
  } catch {
    return '';
  }
}

// "2h15m/4d3h" — when the session and weekly windows reset, in the same
// order as the "5h%/wk%" reading they sit beside.
export function formatDualReset(fiveIso, weekIso) {
  if (!fiveIso && !weekIso) return '';
  const side = iso => formatTimeUntil(iso, 'tight') || '—';
  return `${side(fiveIso)}/${side(weekIso)}`;
}

export function padPct(n) {
  return String(Math.round(n)).padStart(3, ' ');
}

// Printable width of a rendered line, ignoring ANSI escape sequences.
export function visibleLength(str) {
  // eslint-disable-next-line no-control-regex
  return str.replace(/\x1b\[[0-9;]*m/g, '').length;
}
