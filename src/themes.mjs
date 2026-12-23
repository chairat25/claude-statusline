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

const DEFAULT_ANIM = {
  pet:     PETS,
  spinner: SPINNER,
  idleSpeedMs:  1200,  // ms per idle frame (slow blink)
  busySpeedMs:   280,  // ms per busy frame (running cat)
  spinSpeedMs:   120,  // ms per spinner tick
};

const DEFAULT_ICONS = {
  model:   '✦',   // before model name
  session: '⏱',  // before Current
  weekly:  '📅',  // before Weekly
};

const themes = {
  default: {
    name: 'default',
    bar: { width: 10, fill: '▆', empty: '▆' },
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
    labels: { session: 'Current', weekly: 'Weekly ' },
    // Status scale (dataviz skill, dark-surface palette — all >= 3:1 on dark).
    // One solid color per bar, chosen by state; never a rainbow gradient.
    // Color never stands alone: each state also carries an icon + label.
    status: {
      levels: [
        { min: 0,  rgb: [10, 172, 35],  icon: '✓', label: 'ok'   }, // good     #0aac23
        { min: 50, rgb: [251, 179, 21], icon: '▲', label: 'warn' }, // warning  #fbb315
        { min: 75, rgb: [241, 138, 89], icon: '▲', label: 'high' }, // serious  #f18a59
        { min: 90, rgb: [220, 60, 61],  icon: '✖', label: 'crit' }, // critical #dc3c3d
      ],
      // Fill color blends smoothly between these anchors as usage rises
      // (still one solid color per bar). Green holds until 25% so "safe" stays green.
      blend: [
        [0,   [10, 172, 35]],
        [25,  [10, 172, 35]],
        [50,  [251, 179, 21]],
        [75,  [241, 138, 89]],
        [90,  [220, 60, 61]],
        [100, [220, 60, 61]],
      ],
      track: [56, 56, 56],       // neutral gray #383838 — unfilled cells
      ink:   [239, 239, 239],    // primary ink   #efefef — values
      ink2:  [156, 156, 156],    // secondary ink #9c9c9c — labels, chrome
    },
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
    labels: { session: '5h', weekly: '7d' },
    icons: { model: '*', session: '~', weekly: '#' },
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

  return themes[name] ?? themes.default;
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
