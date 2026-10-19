import test from 'node:test';
import assert from 'node:assert/strict';

import { renderLine, dual } from './line.mjs';
import { resolveStyle, listStyles, DEFAULT_STYLE } from './styles.mjs';
import { loadTheme } from './themes.mjs';
import { visibleLength } from './format.mjs';

const T = loadTheme('default');
const strip = s => s.replace(/\x1b\[[0-9;]*m/g, '');
// Pills pad their reading with spaces; collapse them to compare the text.
const words = s => strip(s).replace(/\s+/g, ' ');
const isoIn = ms => new Date(Date.now() + ms).toISOString();

const SAMPLE = {
  model: 'Opus 5.5',
  effort: 'high',
  tokens: { current: 79_000, size: 1_000_000 },
  claude: {
    five: { pct: 52, resetIso: isoIn((4 * 60 + 13) * 60_000 + 5_000) },
    week: { pct: 14, resetIso: isoIn((23 * 60 + 43) * 60_000 + 5_000) },
    stale: false,
  },
  antigravity: [
    { group: 'Gemini', five: { pct: 0, resetIso: null }, week: { pct: 8, resetIso: null } },
    { group: 'Claude+GPT', five: { pct: 0, resetIso: null }, week: { pct: 0, resetIso: null } },
  ],
  codex: { five: { pct: 3, resetIso: null }, week: null },
};

const render = (name, data = SAMPLE) => renderLine(data, resolveStyle(name), T);

// ── style registry ─────────────────────────────────────────────────────────

test('defaults to the main style', () => {
  assert.equal(DEFAULT_STYLE, 'main');
  assert.equal(resolveStyle(undefined).name, 'main');
});

test('falls back to the main style for an unknown name', () => {
  assert.equal(resolveStyle('nope').name, 'main');
});

test('lists every single-line style plus the legacy table', () => {
  assert.deepEqual(listStyles(), ['main', 'minimal', 'compact', 'accent', 'tiny', 'table']);
});

// ── rendering ──────────────────────────────────────────────────────────────

test('main style shows every reading on one line', () => {
  const line = words(render('main'));
  assert.ok(!strip(render('main')).includes('\n'));
  for (const part of ['Opus 5.5', 'high', '79k/1.0m', '8%', 'Claude', '52/14%',
    '4h13m/23h43m', 'Antigravity', 'Gem 0/8%', 'C+GPT 0/0%', 'Codex', '3/—%']) {
    assert.ok(line.includes(part), `missing "${part}" in: ${line}`);
  }
});

test('main style separates segments with a rule and wraps readings in pills', () => {
  const raw = render('main');
  assert.ok(strip(raw).includes(' │ '));
  assert.ok(raw.includes(T.colors.pill), 'expected the pill background');
});

test('minimal style has neither rules nor pills', () => {
  const raw = render('minimal');
  assert.ok(!strip(raw).includes('│'));
  assert.ok(!raw.includes(T.colors.pill));
});

test('compact style is narrower than main and drops the Antigravity header', () => {
  const line = strip(render('compact'));
  assert.ok(!line.includes('Antigravity'));
  assert.ok(line.includes('Gem 0/8%'));
  assert.ok(visibleLength(render('compact')) < visibleLength(render('main')));
});

test('accent style highlights the Claude reading and marks the line edge', () => {
  const raw = render('accent');
  assert.ok(raw.includes(T.colors.accentBg));
  assert.ok(strip(raw).startsWith(T.icons.accentBar));
});

test('tiny style drops the segment icons', () => {
  const line = strip(render('tiny'));
  for (const icon of [T.icons.dot, T.icons.effort, T.icons.tokens, T.icons.claude, T.icons.codex]) {
    assert.ok(!line.includes(icon), `unexpected icon "${icon}" in: ${line}`);
  }
  assert.ok(line.includes('Claude 52/14%'));
});

test('tiny is the narrowest style', () => {
  const widths = ['main', 'minimal', 'compact', 'accent'].map(n => visibleLength(render(n)));
  assert.ok(visibleLength(render('tiny')) < Math.min(...widths));
});

test('leaves out providers that reported nothing', () => {
  const line = strip(render('main', { ...SAMPLE, antigravity: [], codex: null }));
  assert.ok(!line.includes('Antigravity'));
  assert.ok(!line.includes('Codex'));
});

test('leaves out the effort segment when no level is known', () => {
  const line = strip(render('tiny', { ...SAMPLE, effort: undefined }));
  assert.ok(line.startsWith('Opus 5.5 | 79k/1.0m'));
});

test('replaces the idle dot with the spinner frame while busy', () => {
  const line = strip(render('main', { ...SAMPLE, spinner: '⠙' }));
  assert.ok(line.startsWith('⠙ Opus 5.5'));
});

test('flags stale Claude readings', () => {
  const line = words(render('main', { ...SAMPLE, claude: { ...SAMPLE.claude, stale: true } }));
  assert.ok(line.includes(`52/14% ${T.staleIndicator}`));
});

// ── dual readings ──────────────────────────────────────────────────────────

test('dual shows a dash for a window that was not reported', () => {
  assert.equal(strip(dual(T, { pct: 12.4, resetIso: null }, null)), '12/—%');
});

test('dual zeroes a window whose reset already passed', () => {
  assert.equal(strip(dual(T, { pct: 70, resetIso: isoIn(-60_000) }, null)), '0/—%');
});

test('dual marks a rolled-over snapshot as stale', () => {
  const out = strip(dual(T, { pct: 70, resetIso: isoIn(-60_000) }, null, true));
  assert.equal(out, `0${T.staleIndicator}/—%`);
});

// ── colors ─────────────────────────────────────────────────────────────────

test('colors the effort level from cool to hot as thinking goes up', () => {
  for (const level of ['low', 'medium', 'high', 'xhigh', 'max']) {
    const raw = render('main', { ...SAMPLE, effort: level });
    assert.ok(raw.includes(`${T.colors.effort[level]}${level}`), `${level} not in its color`);
  }
});

test('gives the effort levels distinct colors', () => {
  const colors = ['low', 'medium', 'high', 'xhigh', 'max'].map(l => T.colors.effort[l]);
  assert.equal(new Set(colors).size, colors.length);
});

test('falls back to the label color for an unknown effort level', () => {
  const raw = render('main', { ...SAMPLE, effort: 'weird' });
  assert.ok(raw.includes(`${T.colors.label}weird`));
});

test('draws each provider icon in its own color', () => {
  const raw = render('main');
  assert.ok(raw.includes(`${T.colors.icons.claude}${T.icons.claude}`));
  assert.ok(raw.includes(`${T.colors.icons.antigravity}${T.icons.antigravity}`));
  assert.ok(raw.includes(`${T.colors.icons.Gem}${T.icons.agGroupIcons.Gem}`));
  assert.ok(raw.includes(`${T.colors.icons.codex}${T.icons.codex}`));
});

test('the plain theme renders without any color codes', () => {
  const plain = loadTheme('plain');
  const raw = renderLine({ ...SAMPLE, effort: 'max' }, resolveStyle('main'), plain);
  assert.ok(!/\x1b\[(?!0m)/.test(raw), 'unexpected color escape in plain theme');
});
