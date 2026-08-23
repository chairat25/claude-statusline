import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { homedir } from 'os';
import { ansi } from './format.mjs';

// Pet animation frames — shown in statusline while Claude generates
const PETS = {
  idle: ['(=^.^=)', '(=^.^=)', '(=^ .^=)', '(=^.^=)', '(=^.^=)ﾉ', '(=^.^=)'],
  busy: ['ฅ(=^.^=)', '(=^.^=)ฅ', 'ฅ(=^-^=)', '(=^-^=)ฅ', 'ฅ(=^o^=)', '(=^o^=)ฅ'],
};
const SPINNER = ['⠋','⠙','⠹','⠸','⠼','⠴','⠦','⠧','⠇','⠏'];

// A dinosaur pacing a short track. The ASCII pair mirrors, so the sprite
// visibly turns around at each end; the emoji cannot be flipped, so it just
// paces.
const RUNNERS = {
  dino: {
    right: ['~\\_(o>', '~/_(o>'],
    left:  ['<o)_/~', '<o)_\\~'],
  },
  'dino-emoji': {
    right: ['\u{1F996}'],
    left:  ['\u{1F996}'],
  },
};

const DEFAULT_ANIM = {
  pet:     PETS,
  spinner: SPINNER,
  runners: RUNNERS,
  runnerTrack:        6,   // cells the sprite paces across — shorter, so it turns often
  runnerIdleSpeedMs:  200, // ms per step while idle
  runnerBusySpeedMs:   80, // ms per step while Claude works
  idleSpeedMs:  1200,  // ms per idle frame (slow blink)
  busySpeedMs:   280,  // ms per busy frame (running cat)
  spinSpeedMs:   120,  // ms per spinner tick
};

const DEFAULT_ICONS = {
  model:       '✦',   // before model name
  session:     '⏱',  // before Current
  weekly:      '📅',  // before Weekly
  antigravity: '▲',   // before the Antigravity segment
  agSep:       '│',   // between the Claude and Antigravity segments
  resets:      '⟳',   // compact stand-in for "Resets in"
  groupSep:    '·',   // between two Antigravity model groups
  missing:     '—',   // a window a provider did not report
};

const DEFAULT_LABELS = {
  session:   'Current',
  weekly:    'Weekly ',
  agSession: '5h',
  agWeekly:  'Week',
  // Compact density drops the Claude labels entirely — the icons already
  // distinguish the rows — and shortens the Antigravity window labels.
  agSessionShort: '5h',
  agWeeklyShort:  'wk',
  // Column headers and row labels for the provider table.
  colClaude:      'CLAUDE',
  colAntigravity: 'ANTIGRAVITY',
  colCodex:       'CODEX',
  rowSession:     '5h',
  rowWeekly:      'wk',
};

const themes = {
  default: {
    name: 'default',
    // Thin rules rather than blocks — they carry the same information at a
    // fraction of the visual weight.
    bar: { width: 10, fill: '━', empty: '─' },
    colors: {
      text: ansi.rgb(220, 220, 220),
      dim: ansi.dim,
      sep: ansi.dim,
      barOk: ansi.rgb(221, 129, 97),
      barEmpty: ansi.rgb(80, 60, 50),
      barWarn: ansi.rgb(240, 180, 60),
      barCrit: ansi.rgb(220, 60, 60),
      pet: ansi.rgb(255, 200, 100),
    },
    labels: DEFAULT_LABELS,
    icons: DEFAULT_ICONS,
    animation: DEFAULT_ANIM,
    staleIndicator: '~',
    warnThreshold: 80,
    critThreshold: 95,
  },
  minimal: {
    name: 'minimal',
    bar: { width: 8, fill: '█', empty: '░' },
    colors: {
      text: ansi.rgb(200, 200, 200),
      dim: ansi.dim,
      sep: ansi.dim,
      barOk: ansi.rgb(100, 180, 100),
      barEmpty: ansi.rgb(60, 60, 60),
      barWarn: ansi.rgb(220, 180, 0),
      barCrit: ansi.rgb(200, 60, 60),
    },
    labels: { session: '5h', weekly: '7d' },
    icons: { model: '◆', session: '⏱', weekly: '◈' },
    animation: DEFAULT_ANIM,
    staleIndicator: '~',
    warnThreshold: 80,
    critThreshold: 95,
  },
  catppuccin: {
    name: 'catppuccin',
    bar: { width: 10, fill: '█', empty: '░' },
    colors: {
      text: ansi.rgb(205, 214, 244),
      dim: ansi.rgb(108, 112, 134),
      sep: ansi.rgb(108, 112, 134),
      barOk: ansi.rgb(137, 180, 250),
      barEmpty: ansi.rgb(49, 50, 68),
      barWarn: ansi.rgb(249, 226, 175),
      barCrit: ansi.rgb(243, 139, 168),
      pet: ansi.rgb(245, 194, 231),
    },
    labels: { session: 'Current', weekly: 'Weekly ' },
    icons: { model: '✦', session: '⏱', weekly: '🗓' },
    animation: DEFAULT_ANIM,
    staleIndicator: '~',
    warnThreshold: 80,
    critThreshold: 95,
  },
  tokyonight: {
    name: 'tokyonight',
    bar: { width: 10, fill: '█', empty: '░' },
    colors: {
      text: ansi.rgb(169, 177, 214),
      dim: ansi.rgb(86, 95, 137),
      sep: ansi.rgb(86, 95, 137),
      barOk: ansi.rgb(122, 162, 247),
      barEmpty: ansi.rgb(36, 40, 59),
      barWarn: ansi.rgb(224, 175, 104),
      barCrit: ansi.rgb(247, 118, 142),
      pet: ansi.rgb(187, 154, 247),
    },
    labels: { session: 'Current', weekly: 'Weekly ' },
    icons: { model: '⚡', session: '⏱', weekly: '📅' },
    animation: {
      ...DEFAULT_ANIM,
      pet: {
        idle: ['(^•ω•^)', '(^•ω•^)', '(^-ω-^)', '(^•ω•^)ﾉ'],
        busy: ['ฅ(^•ω•^)', '(^•ω•^)ฅ', 'ฅ(^-ω-^)', '(^-ω-^)ฅ', 'ฅ(^oωo^)', '(^oωo^)ฅ'],
      },
    },
    staleIndicator: '~',
    warnThreshold: 80,
    critThreshold: 95,
  },
  plain: {
    name: 'plain',
    bar: { width: 10, fill: '#', empty: '-' },
    colors: {
      text: '', dim: '', sep: '',
      barOk: '', barEmpty: '', barWarn: '', barCrit: '', pet: '',
    },
    labels: { session: '5h', weekly: '7d', agSession: '5h', agWeekly: 'wk' },
    icons: { model: '*', session: '~', weekly: '#', antigravity: '^', agSep: '|', resets: '>', groupSep: '+', missing: '-' },
    animation: DEFAULT_ANIM,
    staleIndicator: '~',
    warnThreshold: 80,
    critThreshold: 95,
  },
};

export function loadTheme(name) {
  // Try custom theme file first
  const customPath = join(homedir(), '.claude', 'statusinline-theme.json');
  if (existsSync(customPath)) {
    try {
      const custom = JSON.parse(readFileSync(customPath, 'utf8'));
      if (!name || custom.name === name) {
        return mergeTheme(themes.default, custom);
      }
    } catch {}
  }

  // Built-in themes only override part of the default, so merge rather than
  // return them directly — otherwise a theme is missing any newly added key.
  const theme = themes[name];
  if (!theme) return themes.default;
  return theme === themes.default ? theme : mergeTheme(themes.default, theme);
}

export function listThemes() {
  return Object.keys(themes);
}

function mergeTheme(base, override) {
  return {
    ...base,
    ...override,
    colors: { ...base.colors, ...(override.colors ?? {}) },
    bar: { ...base.bar, ...(override.bar ?? {}) },
    labels: { ...base.labels, ...(override.labels ?? {}) },
    icons: { ...base.icons, ...(override.icons ?? {}) },
    animation: { ...base.animation, ...(override.animation ?? {}) },
  };
}
