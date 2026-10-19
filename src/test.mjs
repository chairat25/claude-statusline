import test from 'node:test';
import assert from 'node:assert/strict';

import { shortenGroupName, normalizeQuota, worstFor, groupsFor } from './antigravity.mjs';
import { parseLanguageServers, parseListenPorts } from './antigravity-discovery.mjs';
import { findRateLimits, resolveResetIso, normalizeRateLimits, parseTranscript, windowOf } from './codex.mjs';
import { formatTimeUntil, formatDualReset, visibleLength, buildBar, padPct } from './format.mjs';
import { loadTheme, listThemes } from './themes.mjs';
import { runnerStep, renderRunner } from './runner.mjs';

// Captured verbatim from a live language server response.
const SAMPLE_RESPONSE = {
  response: {
    groups: [
      {
        displayName: 'Gemini Models',
        description: 'Models within this group: Gemini Flash, Gemini Pro',
        buckets: [
          {
            bucketId: 'gemini-weekly',
            displayName: 'Weekly Limit Remaining',
            window: 'weekly',
            remainingFraction: 0.7179332,
            resetTime: '2026-08-26T01:10:24Z',
          },
          {
            bucketId: 'gemini-5h',
            displayName: 'Five Hour Limit Remaining',
            window: '5h',
            remainingFraction: 1,
            resetTime: '2026-08-23T21:06:36Z',
          },
        ],
      },
      {
        displayName: 'Claude and GPT models',
        description: 'Models within this group: Claude Opus, Claude Sonnet, GPT-OSS',
        buckets: [
          {
            bucketId: '3p-weekly',
            displayName: 'Weekly Limit Remaining',
            window: 'weekly',
            remainingFraction: 1,
            resetTime: '2026-08-30T16:06:36Z',
          },
          {
            bucketId: '3p-5h',
            displayName: 'Five Hour Limit Remaining',
            window: '5h',
            remainingFraction: 1,
            resetTime: '2026-08-23T21:06:36Z',
          },
        ],
      },
    ],
  },
};

// ── shortenGroupName ──────────────────────────────────────────────────────

test('strips a trailing "Models" from a group name', () => {
  assert.equal(shortenGroupName('Gemini Models'), 'Gemini');
});

test('collapses "and" into a plus so the label stays narrow', () => {
  assert.equal(shortenGroupName('Claude and GPT models'), 'Claude+GPT');
});

test('returns an empty string for a missing group name', () => {
  assert.equal(shortenGroupName(undefined), '');
});

// ── normalizeQuota ────────────────────────────────────────────────────────

test('flattens every group/window pair into one entry each', () => {
  const entries = normalizeQuota(SAMPLE_RESPONSE);
  assert.equal(entries.length, 4);
});

test('converts remainingFraction into percentage used', () => {
  const entries = normalizeQuota(SAMPLE_RESPONSE);
  const geminiWeekly = entries.find(e => e.bucketId === 'gemini-weekly');
  assert.ok(Math.abs(geminiWeekly.usedPct - 28.20668) < 0.001);
});

test('reports a full bucket as zero percent used', () => {
  const entries = normalizeQuota(SAMPLE_RESPONSE);
  const geminiFive = entries.find(e => e.bucketId === 'gemini-5h');
  assert.equal(geminiFive.usedPct, 0);
});

test('carries the reset time through unchanged', () => {
  const entries = normalizeQuota(SAMPLE_RESPONSE);
  const thirdPartyWeekly = entries.find(e => e.bucketId === '3p-weekly');
  assert.equal(thirdPartyWeekly.resetIso, '2026-08-30T16:06:36Z');
});

test('accepts a response that is not wrapped in a response envelope', () => {
  const entries = normalizeQuota(SAMPLE_RESPONSE.response);
  assert.equal(entries.length, 4);
});

test('returns an empty array for an empty or malformed payload', () => {
  assert.deepEqual(normalizeQuota(null), []);
  assert.deepEqual(normalizeQuota({}), []);
  assert.deepEqual(normalizeQuota({ response: { groups: [] } }), []);
});

test('skips buckets with no usable remainingFraction', () => {
  const entries = normalizeQuota({
    response: {
      groups: [{
        displayName: 'Broken',
        buckets: [
          { bucketId: 'a', window: '5h' },
          { bucketId: 'b', window: '5h', remainingFraction: 'nope' },
          { bucketId: 'c', window: '5h', remainingFraction: 0.5 },
        ],
      }],
    },
  });
  assert.equal(entries.length, 1);
  assert.equal(entries[0].bucketId, 'c');
});

test('clamps a remainingFraction outside 0..1 into a valid percentage', () => {
  const entries = normalizeQuota({
    response: {
      groups: [{
        displayName: 'Odd',
        buckets: [
          { bucketId: 'over', window: '5h', remainingFraction: 1.4 },
          { bucketId: 'under', window: 'weekly', remainingFraction: -0.3 },
        ],
      }],
    },
  });
  assert.equal(entries.find(e => e.bucketId === 'over').usedPct, 0);
  assert.equal(entries.find(e => e.bucketId === 'under').usedPct, 100);
});

// ── groupsFor ─────────────────────────────────────────────────────────────

test('returns every group in a window', () => {
  const entries = normalizeQuota(SAMPLE_RESPONSE);
  assert.deepEqual(groupsFor(entries, '5h').map(e => e.group), ['Gemini', 'Claude+GPT']);
});

test('lists groups in the same order for both windows so columns line up', () => {
  const entries = normalizeQuota(SAMPLE_RESPONSE);
  assert.deepEqual(
    groupsFor(entries, '5h').map(e => e.group),
    groupsFor(entries, 'weekly').map(e => e.group),
  );
});

test('returns an empty list for an unknown window', () => {
  assert.deepEqual(groupsFor(normalizeQuota(SAMPLE_RESPONSE), '30d'), []);
});

// ── worstFor ──────────────────────────────────────────────────────────────

test('picks the group closest to running out for a window', () => {
  const entries = normalizeQuota(SAMPLE_RESPONSE);
  const worst = worstFor(entries, 'weekly');
  assert.equal(worst.group, 'Gemini');
});

test('returns null when no bucket matches the window', () => {
  const entries = normalizeQuota(SAMPLE_RESPONSE);
  assert.equal(worstFor(entries, '30d'), null);
});

test('returns null for an empty entry list', () => {
  assert.equal(worstFor([], '5h'), null);
});

test('still returns an entry when every group is at zero usage', () => {
  const entries = normalizeQuota(SAMPLE_RESPONSE);
  const worst = worstFor(entries, '5h');
  assert.ok(worst);
  assert.equal(worst.usedPct, 0);
});

// ── Codex ─────────────────────────────────────────────────────────────────

// Shapes captured from two Codex versions: the newer one records an absolute
// unix reset, the older one a countdown from the record's own timestamp.
const CODEX_ABSOLUTE = {
  timestamp: '2025-11-25T17:10:52.808Z',
  type: 'event_msg',
  payload: {
    type: 'token_count',
    info: { model_context_window: 258400 },
    rate_limits: {
      primary:   { used_percent: 4.0, window_minutes: 300, resets_at: 1764106846 },
      secondary: { used_percent: 7.0, window_minutes: 10080, resets_at: 1764557991 },
      credits:   { has_credits: false, unlimited: false, balance: '0' },
    },
  },
};

const CODEX_RELATIVE = {
  timestamp: '2026-06-23T03:00:00.000Z',
  payload: {
    rate_limits: {
      primary:   { used_percent: 0.0, window_minutes: 299, resets_in_seconds: 17940 },
      secondary: { used_percent: 3.0, window_minutes: 10079, resets_in_seconds: 288955 },
    },
  },
};

test('finds rate limits however deeply they are nested', () => {
  assert.ok(findRateLimits(CODEX_ABSOLUTE));
  assert.equal(findRateLimits(CODEX_ABSOLUTE).primary.used_percent, 4.0);
});

test('returns null when a record carries no rate limits', () => {
  assert.equal(findRateLimits({ timestamp: 'x', payload: { type: 'message' } }), null);
  assert.equal(findRateLimits(null), null);
});

test('reads an absolute unix reset timestamp', () => {
  assert.equal(
    resolveResetIso({ resets_at: 1764106846 }, '2025-11-25T17:10:52.808Z'),
    new Date(1764106846 * 1000).toISOString(),
  );
});

test('turns a countdown into an absolute reset using the record timestamp', () => {
  assert.equal(
    resolveResetIso({ resets_in_seconds: 3600 }, '2026-06-23T03:00:00.000Z'),
    '2026-06-23T04:00:00.000Z',
  );
});

test('returns null when a bucket has no reset information at all', () => {
  assert.equal(resolveResetIso({ used_percent: 5 }, '2026-06-23T03:00:00.000Z'), null);
  assert.equal(resolveResetIso({ resets_in_seconds: 60 }, undefined), null);
});

test('maps primary to the 5h window and secondary to the weekly one', () => {
  const entries = normalizeRateLimits(CODEX_ABSOLUTE.payload.rate_limits, CODEX_ABSOLUTE.timestamp);
  assert.deepEqual(entries.map(e => e.window), ['5h', 'weekly']);
  assert.equal(entries[0].usedPct, 4);
  assert.equal(entries[1].usedPct, 7);
});

test('ignores the credits bucket, which has no percentage', () => {
  const entries = normalizeRateLimits(CODEX_ABSOLUTE.payload.rate_limits, CODEX_ABSOLUTE.timestamp);
  assert.equal(entries.length, 2);
});

test('reads the newest snapshot in a transcript', () => {
  const text = [
    JSON.stringify({ timestamp: 'x', payload: { rate_limits: { primary: { used_percent: 99, resets_at: 1 } } } }),
    JSON.stringify(CODEX_ABSOLUTE),
  ].join('\n');
  assert.equal(parseTranscript(text)[0].usedPct, 4);
});

test('fills each window from the newest record that reports it', () => {
  // Only the older record carries the weekly window.
  const text = [
    JSON.stringify(CODEX_RELATIVE),
    JSON.stringify({ timestamp: '2026-07-23T03:00:00.000Z', payload: { rate_limits: { primary: { used_percent: 32, resets_at: 1785000000 } } } }),
  ].join('\n');
  const entries = parseTranscript(text);
  assert.deepEqual(entries.map(e => e.window), ['5h', 'weekly']);
  assert.equal(entries[0].usedPct, 32);
  assert.equal(entries[1].usedPct, 3);
});

test('skips transcript lines that are not parseable json', () => {
  const text = ['not json at all rate_limits', '', JSON.stringify(CODEX_ABSOLUTE)].join('\n');
  assert.equal(parseTranscript(text).length, 2);
});

test('returns an empty list for a transcript with no snapshots', () => {
  assert.deepEqual(parseTranscript(''), []);
  assert.deepEqual(parseTranscript('{"timestamp":"x","payload":{"type":"message"}}'), []);
});

test('looks a window up by name', () => {
  const entries = parseTranscript(JSON.stringify(CODEX_ABSOLUTE));
  assert.equal(windowOf(entries, 'weekly').usedPct, 7);
  assert.equal(windowOf(entries, '30d'), null);
});

// ── formatTimeUntil ───────────────────────────────────────────────────────

function isoIn(ms) {
  return new Date(Date.now() + ms).toISOString();
}

test('reports minutes when under an hour away', () => {
  assert.equal(formatTimeUntil(isoIn(9 * 60_000 + 5_000), true), '9 min');
});

test('reports hours and minutes when under a day away', () => {
  assert.equal(formatTimeUntil(isoIn((5 * 60 + 9) * 60_000 + 5_000), true), '5 hr 9 min');
});

test('reports days and hours for a multi-day weekly reset', () => {
  assert.equal(formatTimeUntil(isoIn((2 * 24 + 9) * 3_600_000 + 5_000), true), '2 d 9 hr');
});

test('uses compact units when not verbose', () => {
  assert.equal(formatTimeUntil(isoIn((2 * 24 + 9) * 3_600_000 + 5_000), false), '2d 9h');
});

test('drops the inner space in tight style', () => {
  assert.equal(formatTimeUntil(isoIn((2 * 24 + 9) * 3_600_000 + 5_000), 'tight'), '2d9h');
  assert.equal(formatTimeUntil(isoIn((4 * 60 + 53) * 60_000 + 5_000), 'tight'), '4h53m');
});

test('keeps the minutes-only form identical across styles', () => {
  const iso = isoIn(9 * 60_000 + 5_000);
  assert.equal(formatTimeUntil(iso, 'tight'), '9m');
  assert.equal(formatTimeUntil(iso, 'short'), '9m');
});

test('still honours the old boolean signature', () => {
  const iso = isoIn((4 * 60 + 53) * 60_000 + 5_000);
  assert.equal(formatTimeUntil(iso, true), '4 hr 53 min');
  assert.equal(formatTimeUntil(iso, false), '4h 53m');
});

test('reports a past reset time as now', () => {
  assert.equal(formatTimeUntil(isoIn(-60_000), true), 'now');
});

test('returns an empty string for a missing timestamp', () => {
  assert.equal(formatTimeUntil(null, true), '');
});

test('pairs the session and weekly resets as one tight reading', () => {
  const five = isoIn((2 * 60 + 15) * 60_000 + 5_000);
  const week = isoIn((4 * 24 + 3) * 3_600_000 + 5_000);
  assert.equal(formatDualReset(five, week), '2h15m/4d3h');
});

test('marks a missing side of the reset pair with a dash', () => {
  assert.equal(formatDualReset(null, isoIn(3 * 3_600_000 + 5_000)), '—/3h0m');
});

test('returns nothing when neither window has a reset time', () => {
  assert.equal(formatDualReset(null, undefined), '');
});

// ── discovery parsing ─────────────────────────────────────────────────────

const PS_SAMPLE = [
  '  802 /Applications/Antigravity IDE.app/Contents/Resources/app/extensions/antigravity/bin/language_server_macos_arm --csrf_token 96d24614-c30e --extension_server_port 49161',
  ' 1418 /Applications/Antigravity IDE.app/Contents/Resources/app/extensions/antigravity/bin/language_server_macos_arm --enable_lsp --csrf_token a5f96d25-61d9 --workspace_id file_x',
  '54739 /Applications/Antigravity.app/Contents/Resources/bin/language_server --standalone --csrf_token bbbb-cccc',
  '  999 /usr/bin/some_other_process --csrf_token should-be-ignored',
  ' 1234 /Applications/Antigravity IDE.app/.../language_server_macos_arm --no-token-here',
].join('\n');

test('finds only language servers that expose a csrf token', () => {
  const found = parseLanguageServers(PS_SAMPLE);
  assert.deepEqual(found.map(f => f.pid), ['802', '1418', '54739']);
});

test('extracts the csrf token for each language server', () => {
  const found = parseLanguageServers(PS_SAMPLE);
  assert.equal(found.find(f => f.pid === '1418').csrf, 'a5f96d25-61d9');
});

test('flags the standalone language server', () => {
  const found = parseLanguageServers(PS_SAMPLE);
  assert.equal(found.find(f => f.pid === '54739').standalone, true);
  assert.equal(found.find(f => f.pid === '802').standalone, false);
});

test('orders language servers deterministically by pid', () => {
  const found = parseLanguageServers(PS_SAMPLE);
  assert.deepEqual(found.map(f => Number(f.pid)), [802, 1418, 54739]);
});

test('returns an empty list when nothing matches', () => {
  assert.deepEqual(parseLanguageServers(''), []);
  assert.deepEqual(parseLanguageServers('1 /usr/bin/node index.js'), []);
});

const LSOF_SAMPLE = [
  'COMMAND   PID USER   FD   TYPE             DEVICE SIZE/OFF NODE NAME',
  'language_ 802 pond    7u  IPv4 0x56f6aacb0e75e4c6      0t0  TCP 127.0.0.1:49205 (LISTEN)',
  'language_ 802 pond    8u  IPv4 0xd0fd6b88337d7ba6      0t0  TCP 127.0.0.1:49206 (LISTEN)',
  'language_ 802 pond    9u  IPv4 0xd0fd6b88337d7ba7      0t0  TCP 127.0.0.1:49205 (LISTEN)',
].join('\n');

test('extracts distinct loopback listening ports', () => {
  assert.deepEqual(parseListenPorts(LSOF_SAMPLE), [49205, 49206]);
});

test('returns an empty list when there are no listening sockets', () => {
  assert.deepEqual(parseListenPorts(''), []);
});

// ── rendering helpers ─────────────────────────────────────────────────────

test('measures printable width ignoring ansi colour codes', () => {
  const coloured = '\x1b[2m▲\x1b[0m Gemini';
  assert.equal(visibleLength(coloured), 8);
});

test('builds a bar of the requested width at any percentage', () => {
  for (const pct of [0, 28.2, 50, 99.6, 100]) {
    assert.equal(visibleLength(buildBar(pct, 10, '#', '-')), 10);
  }
});

test('clamps out-of-range percentages when building a bar', () => {
  assert.equal(buildBar(-20, 4, '#', '-'), '----');
  assert.equal(buildBar(140, 4, '#', '-'), '####');
});

test('pads percentages to a fixed width so columns line up', () => {
  assert.equal(padPct(0), '  0');
  assert.equal(padPct(28.2), ' 28');
  assert.equal(padPct(100), '100');
});

// ── runner ────────────────────────────────────────────────────────────────

const SPRITES = { right: ['R1', 'R2'], left: ['L1', 'L2'] };

test('walks the track out and back within one cycle', () => {
  const positions = [];
  for (let i = 0; i < 14; i++) positions.push(runnerStep(8, 100, i * 100).pos);
  assert.deepEqual(positions, [0, 1, 2, 3, 4, 5, 6, 7, 6, 5, 4, 3, 2, 1]);
});

test('repeats the same lap on the next cycle', () => {
  assert.deepEqual(runnerStep(8, 100, 0), runnerStep(8, 100, 14 * 100));
});

test('turns around once it reaches the far end', () => {
  assert.equal(runnerStep(8, 100, 7 * 100).goingRight, true);
  assert.equal(runnerStep(8, 100, 8 * 100).goingRight, false);
});

test('visits each endpoint once per lap so the turn does not stutter', () => {
  const atEnd = [];
  for (let i = 0; i < 14; i++) if (runnerStep(8, 100, i * 100).pos === 7) atEnd.push(i);
  assert.deepEqual(atEnd, [7]);
});

test('stays put on a single-cell track', () => {
  assert.deepEqual(runnerStep(1, 100, 12345), { pos: 0, goingRight: true, step: 0 });
});

test('renders a constant printable width at every step', () => {
  const widths = new Set();
  for (let i = 0; i < 14; i++) widths.add(renderRunner(8, 100, SPRITES, i * 100).length);
  assert.equal(widths.size, 1);
});

test('renders the facing that matches the direction of travel', () => {
  assert.match(renderRunner(8, 100, SPRITES, 2 * 100), /R/);
  assert.match(renderRunner(8, 100, SPRITES, 9 * 100), /L/);
});

test('cycles the sprite frames as it moves', () => {
  assert.notEqual(
    renderRunner(8, 100, SPRITES, 0).trim(),
    renderRunner(8, 100, SPRITES, 100).trim(),
  );
});

test('renders nothing when the sprite set is empty or missing', () => {
  assert.equal(renderRunner(8, 100, { right: [], left: [] }, 0), '');
  assert.equal(renderRunner(8, 100, undefined, 0), '');
});

test('every built-in theme ships the dinosaur sprite sets', () => {
  for (const name of listThemes()) {
    const { animation } = loadTheme(name);
    assert.ok(animation.runners?.dino?.right?.length, `${name} is missing the dino sprites`);
    assert.ok(animation.runners?.dino?.left?.length, `${name} is missing the dino sprites`);
  }
});

// Reversing the characters is not enough — the ones that point somewhere have
// to be swapped for their opposite too.
function mirror(sprite) {
  const opposite = { '<': '>', '>': '<', '/': '\\', '\\': '/', '(': ')', ')': '(' };
  return [...sprite].reverse().map(c => opposite[c] ?? c).join('');
}

test('the ascii dinosaur mirrors so the turn is visible', () => {
  const { dino } = loadTheme('default').animation.runners;
  assert.equal(dino.right.length, dino.left.length);
  dino.right.forEach((sprite, i) => {
    assert.equal(mirror(sprite), dino.left[i], `frame ${i} should be a mirror image`);
  });
});

// ── themes ────────────────────────────────────────────────────────────────

test('every built-in theme exposes the antigravity icon and labels', () => {
  for (const name of listThemes()) {
    const theme = loadTheme(name);
    assert.ok(theme.icons.antigravity, `${name} is missing icons.antigravity`);
    assert.ok(theme.labels.agSession, `${name} is missing labels.agSession`);
    assert.ok(theme.labels.agWeekly, `${name} is missing labels.agWeekly`);
  }
});

test('every built-in theme exposes the compact density glyphs and labels', () => {
  for (const name of listThemes()) {
    const theme = loadTheme(name);
    assert.ok(theme.icons.agSep, `${name} is missing icons.agSep`);
    assert.ok(theme.icons.resets, `${name} is missing icons.resets`);
    assert.ok(theme.icons.groupSep, `${name} is missing icons.groupSep`);
    assert.ok(theme.labels.agSessionShort, `${name} is missing labels.agSessionShort`);
    assert.ok(theme.labels.agWeeklyShort, `${name} is missing labels.agWeeklyShort`);
  }
});

test('a built-in theme keeps its own overrides after merging', () => {
  const minimal = loadTheme('minimal');
  assert.equal(minimal.labels.session, '5h');
  assert.equal(minimal.bar.fill, '█');
});

test('the plain theme keeps its empty colours rather than inheriting defaults', () => {
  const plain = loadTheme('plain');
  assert.equal(plain.colors.text, '');
  assert.equal(plain.colors.barOk, '');
});

test('an unknown theme name falls back to the default theme', () => {
  assert.equal(loadTheme('does-not-exist').name, 'default');
});

test('the plain theme stays ascii-only, including the new antigravity glyphs', () => {
  const plain = loadTheme('plain');
  const glyphs = [...Object.values(plain.icons), plain.bar.fill, plain.bar.empty].join('');
  assert.match(glyphs, /^[\x20-\x7e]*$/);
});
