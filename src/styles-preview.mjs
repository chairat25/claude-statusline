#!/usr/bin/env node
// Prints every single-line style with sample readings, so a style can be
// picked before setting CLAUDE_STATUSINLINE_STYLE.
//   node src/styles-preview.mjs        (or: npm run styles)
import { renderLine } from './line.mjs';
import { resolveStyle, listStyles, DEFAULT_STYLE } from './styles.mjs';
import { loadTheme } from './themes.mjs';
import { ansi } from './format.mjs';

const T = loadTheme(process.env.CLAUDE_STATUSINLINE_THEME ?? 'default');
const isoIn = minutes => new Date(Date.now() + minutes * 60_000 + 5_000).toISOString();

const SAMPLE = {
  model: 'Opus 5.5',
  effort: 'high',
  tokens: { current: 79_000, size: 1_000_000 },
  claude: {
    five: { pct: 52, resetIso: isoIn(4 * 60 + 13) },
    week: { pct: 14, resetIso: isoIn(23 * 60 + 43) },
    stale: false,
  },
  antigravity: [
    { group: 'Gemini', five: { pct: 0, resetIso: null }, week: { pct: 8, resetIso: null } },
    { group: 'Claude+GPT', five: { pct: 0, resetIso: null }, week: { pct: 0, resetIso: null } },
  ],
  codex: { five: { pct: 3, resetIso: null }, week: null },
};

for (const name of listStyles()) {
  const style = resolveStyle(name);
  const tag = name === DEFAULT_STYLE ? ' (default)' : '';
  console.log(`${ansi.bold}${name}${ansi.reset}${tag} — ${style.description}`);
  console.log(style.table ? '  (multi-row; see README)' : renderLine(SAMPLE, style, T));
  console.log('');
}
