// ANSI color helpers — no external dependencies
const ESC = '\x1b[';
const R = `${ESC}0m`;

export const ansi = {
  reset: R,
  dim: `${ESC}2m`,
  bold: `${ESC}1m`,
  rgb: (r, g, b) => `${ESC}38;2;${r};${g};${b}m`,
};

export function buildBar(pct, width, fillChar = '▆', emptyChar = '▆', fillColor = '', emptyColor = '') {
  const clamped = Math.max(0, Math.min(100, Math.round(pct)));
  let filled = Math.round((clamped / 100) * width);
  if (clamped > 0 && filled === 0) filled = 1; // any usage shows at least one cell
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

export function formatTimeUntil(isoStr, verbose = false) {
  if (!isoStr) return '';
  try {
    const diff = new Date(isoStr) - Date.now();
    if (diff <= 0) return 'now';
    const h = Math.floor(diff / 3_600_000);
    const m = Math.floor((diff % 3_600_000) / 60_000);
    if (verbose) {
      if (h > 0) return `${h} hr ${m} min`;
      return `${m} min`;
    }
    if (h > 0) return `${h}h ${m}m`;
    return `${m}m`;
  } catch {
    return '';
  }
}

export function padPct(n) {
  return String(Math.round(n)).padStart(3, ' ');
}
