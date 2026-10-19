// Layout presets for the statusline, picked with CLAUDE_STATUSINLINE_STYLE.
// Colors and glyphs come from the theme; a style only decides how the
// segments are spaced, separated and highlighted.
//
//   icons     — draw each segment's glyph
//   sep       — what goes between two segments
//   pills     — background behind readings: 'all', 'claude' or 'none'
//   agHeader  — spell out "Antigravity" before its pools
//   accent    — highlight the Claude reading and mark the line's left edge
//   table     — the older multi-row bar table instead of a single line

export const DEFAULT_STYLE = 'main';

const STYLES = {
  main: {
    description: 'Recommended — icons, rules and a pill behind every reading',
    icons: true, sep: ' │ ', pills: 'all', agHeader: true, accent: false,
  },
  minimal: {
    description: 'Most clean — icons and whitespace only',
    icons: true, sep: '   ', pills: 'none', agHeader: true, accent: false,
  },
  compact: {
    description: 'More info in less space — icons double as separators',
    icons: true, sep: ' ', pills: 'claude', agHeader: false, accent: false,
  },
  accent: {
    description: 'Active agent highlight — Claude reading on a colored band',
    icons: true, sep: ' │ ', pills: 'none', agHeader: true, accent: true,
  },
  tiny: {
    description: 'Ultra minimal — text only',
    icons: false, sep: ' | ', pills: 'none', agHeader: false, accent: false,
  },
  table: {
    description: 'Legacy — model line plus a bar table per provider',
    table: true,
  },
};

export function resolveStyle(name) {
  const key = Object.hasOwn(STYLES, name ?? '') ? name : DEFAULT_STYLE;
  return { name: key, ...STYLES[key] };
}

export function listStyles() {
  return Object.keys(STYLES);
}
