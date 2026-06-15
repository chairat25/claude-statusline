#!/usr/bin/env node
/**
 * claude-usage  —  standalone terminal dashboard
 * Works in Windows Terminal, CMD, PowerShell, any ANSI terminal
 *
 * Usage:
 *   node src/cli.mjs                         # full dashboard
 *   node src/cli.mjs --compact               # one-line summary
 *   node src/cli.mjs --json                  # raw JSON output
 *   node src/cli.mjs --watch                 # live dashboard (auto-refresh every 30s)
 *   node src/cli.mjs --watch --interval 60   # custom interval in seconds
 *   node src/cli.mjs --theme minimal
 *   node src/cli.mjs themes                  # list available themes
 *   node src/cli.mjs daemon start|stop|status
 */

import { getOAuthToken } from './auth.mjs';
import { fetchUsage } from './api.mjs';
import { buildBar, formatResetTime, formatTimeUntil, ansi } from './format.mjs';
import { loadTheme, listThemes } from './themes.mjs';
import { spawn } from 'child_process';
import { readFileSync as fRead, existsSync as fExists, unlinkSync as fUnlink } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join as pathJoin } from 'path';
import { homedir } from 'os';

const args = process.argv.slice(2);
const cmd  = args.find(a => !a.startsWith('-')) ?? 'status';
const compact      = args.includes('--compact') || args.includes('-c');
const json         = args.includes('--json');
const forceNoColor = args.includes('--no-color') || process.env.NO_COLOR != null;
const noColor      = forceNoColor;
const watch        = args.includes('--watch') || args.includes('-w');
const watchIntervalSec = (() => {
  const i = args.indexOf('--interval');
  if (i !== -1) { const n = parseInt(args[i + 1]); if (!isNaN(n) && n > 0) return n; }
  return 30;
})();

const themeArg = (() => {
  const i = args.indexOf('--theme');
  return i !== -1 ? args[i + 1] : (process.env.CLAUDE_STATUSINLINE_THEME ?? 'default');
})();

const R = noColor ? '' : ansi.reset;
const T = loadTheme(themeArg);

if (noColor) {
  for (const k of Object.keys(T.colors)) T.colors[k] = '';
}

if (process.platform === 'win32' && !noColor) {
  try { process.stdout._handle?.setBlocking?.(true); } catch {}
}

function col(c, text) { return `${c}${text}${R}`; }

// ── Main dispatch ──────────────────────────────────────────────────────────
async function main() {

  if (cmd === 'themes') {
    console.log(col(T.colors.text, 'Available themes:'));
    for (const t of listThemes()) {
      console.log(`  ${col(T.colors.barOk, '•')} ${t}`);
    }
    return;
  }

  if (cmd === 'daemon') {
    await handleDaemon();
    return;
  }

  const token = getOAuthToken();
  const { data: usage, stale } = await fetchUsage(token);

  if (json) {
    console.log(JSON.stringify(usage ?? {}, null, 2));
    return;
  }

  if (compact) {
    if (!usage) {
      process.stdout.write(col(T.colors.dim, 'usage: unavailable'));
      return;
    }
    const fivePct  = Math.round(usage.five_hour?.utilization ?? 0);
    const sevenPct = Math.round(usage.seven_day?.utilization ?? 0);
    const staleStr = stale ? col(T.colors.dim, '~') : '';
    const fiveColor  = fivePct  >= T.critThreshold ? T.colors.barCrit : fivePct  >= T.warnThreshold ? T.colors.barWarn : T.colors.barOk;
    const sevenColor = sevenPct >= T.critThreshold ? T.colors.barCrit : sevenPct >= T.warnThreshold ? T.colors.barWarn : T.colors.barOk;
    const fiveUntil  = formatTimeUntil(usage.five_hour?.resets_at  ?? null);
    const sevenUntil = formatTimeUntil(usage.seven_day?.resets_at ?? null);
    const fiveReset  = fiveUntil  ? ` ↻${fiveUntil}`  : '';
    const sevenReset = sevenUntil ? ` ↻${sevenUntil}` : '';
    process.stdout.write(
      `5h:${col(fiveColor, fivePct + '%')}${col(T.colors.dim, fiveReset)}  7d:${col(sevenColor, sevenPct + '%')}${col(T.colors.dim, sevenReset)}${staleStr}`
    );
    return;
  }

  renderDashboard(usage, stale, token);
}

// ── Dashboard rendering ────────────────────────────────────────────────────
const W    = 52;
const boxH = noColor ? '' : T.colors.dim;

function out(s) { process.stdout.write(s + '\n'); }

function boxLine(content = '') {
  const inner   = ` ${content}`;
  const stripped = inner.replace(/\x1b\[[0-9;]*m/g, '');
  const fill    = Math.max(0, W - stripped.length);
  out(`${boxH}║${R}${inner}${' '.repeat(fill)}${boxH}║${R}`);
}

function divider() {
  out(`${boxH}╠${'═'.repeat(W + 1)}╣${R}`);
}

function renderBar(pct, label, resetIso, resetStyle, stale) {
  // If resets_at has already passed, override to 0% — we know the window reset
  const didReset  = resetIso && new Date(resetIso).getTime() < Date.now();
  const displayPct = didReset ? 0 : pct;

  const barColor  = displayPct >= T.critThreshold ? T.colors.barCrit : displayPct >= T.warnThreshold ? T.colors.barWarn : T.colors.barOk;
  const fillChar  = noColor ? '█' : T.bar.fill;
  const emptyChar = noColor ? '░' : T.bar.empty;
  const bar       = buildBar(displayPct, T.bar.width, fillChar, emptyChar, barColor, T.colors.barEmpty);
  const pctStr    = String(Math.round(displayPct)).padStart(3, ' ') + '%';
  const staleStr  = stale ? col(T.colors.dim, ' ~') : '';

  let untilPart;
  if (didReset) {
    untilPart = `  ${col(T.colors.barOk, '↻ Reset')}`;
  } else {
    const untilStr = resetIso ? formatTimeUntil(resetIso, true) : '';
    untilPart = untilStr ? `  ${col(T.colors.dim, 'Resets in')} ${col(T.colors.text, untilStr)}` : '';
  }

  boxLine(`${col(T.colors.text, label)} ${bar} ${col(T.colors.text, pctStr)}${untilPart}${staleStr}`);

  if (!didReset && resetIso) {
    const resetStr = formatResetTime(resetIso, resetStyle);
    if (resetStr) {
      const indent = ' '.repeat(label.length + 1);
      boxLine(`${col(T.colors.dim, `${indent}at ${resetStr}`)}`);
    }
  }
}

function renderDashboard(usage, stale, token) {
  out(`${boxH}╔${'═'.repeat(W + 1)}╗${R}`);
  boxLine(col(T.colors.text, 'Claude Code  Usage Tracker'));
  divider();

  if (!usage && !token) {
    boxLine(col(T.colors.barCrit, 'Not logged in — run Claude Code first'));
    boxLine(col(T.colors.dim,     'or set CLAUDE_CODE_OAUTH_TOKEN env var'));
  } else if (!usage) {
    boxLine(col(T.colors.barWarn, 'Usage data unavailable (API unreachable)'));
  } else {
    const fivePct    = usage.five_hour?.utilization ?? 0;
    const fiveReset  = usage.five_hour?.resets_at   ?? null;
    const sevenPct   = usage.seven_day?.utilization ?? 0;
    const sevenReset = usage.seven_day?.resets_at   ?? null;

    boxLine(col(T.colors.text, 'RATE LIMITS'));
    boxLine();
    renderBar(fivePct,  `${T.icons?.session ?? '⏱'} ${T.labels.session}`, fiveReset,  'time',     stale);
    boxLine();
    renderBar(sevenPct, `${T.icons?.weekly  ?? '📅'} ${T.labels.weekly}`,  sevenReset, 'datetime', stale);
    boxLine();

    if (sevenPct >= T.critThreshold) {
      divider();
      boxLine(col(T.colors.barCrit, '  CRITICAL: Weekly limit almost reached!'));
    } else if (fivePct >= T.critThreshold) {
      divider();
      boxLine(col(T.colors.barCrit, '  Current session limit almost reached!'));
    } else if (sevenPct >= T.warnThreshold || fivePct >= T.warnThreshold) {
      divider();
      boxLine(col(T.colors.barWarn, '  Warning: Approaching rate limit'));
    }
  }

  out(`${boxH}╚${'═'.repeat(W + 1)}╝${R}`);
}

// ── Daemon management ──────────────────────────────────────────────────────
async function handleDaemon() {
  const PID_FILE   = pathJoin(homedir(), '.claude', 'statusinline-daemon.pid');
  const DAEMON_SCR = pathJoin(dirname(fileURLToPath(import.meta.url)), 'daemon.mjs');
  const action     = args.filter(a => !a.startsWith('-') && a !== 'daemon')[0] ?? 'status';

  function isAlive(pid) {
    try { process.kill(pid, 0); return true; } catch { return false; }
  }
  function readPid() {
    if (!fExists(PID_FILE)) return null;
    try { const n = parseInt(fRead(PID_FILE, 'utf8').trim()); return isNaN(n) ? null : n; } catch { return null; }
  }

  if (action === 'start') {
    const existing = readPid();
    if (existing && isAlive(existing)) {
      console.log(col(T.colors.barWarn, `Daemon already running (PID ${existing})`));
      return;
    }
    const child = spawn(process.execPath, [DAEMON_SCR], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    });
    child.unref();
    console.log(col(T.colors.barOk, `Daemon started (PID ${child.pid}) — polling every 30s`));

  } else if (action === 'stop') {
    const pid = readPid();
    if (!pid || !isAlive(pid)) {
      console.log(col(T.colors.dim, 'Daemon is not running'));
      try { if (fExists(PID_FILE)) fUnlink(PID_FILE); } catch {}
      return;
    }
    try {
      process.kill(pid, 'SIGTERM');
      console.log(col(T.colors.barOk, `Daemon stopped (PID ${pid})`));
    } catch {
      console.log(col(T.colors.barCrit, `Could not stop daemon (PID ${pid})`));
    }

  } else { // status
    const pid = readPid();
    if (!pid) {
      console.log(col(T.colors.dim, 'Daemon: not running'));
    } else if (isAlive(pid)) {
      console.log(col(T.colors.barOk, `Daemon: running (PID ${pid}) — polling every 30s`));
    } else {
      console.log(col(T.colors.dim, 'Daemon: not running (stale PID file)'));
      try { fUnlink(PID_FILE); } catch {}
    }
  }
}

// ── Entry point ────────────────────────────────────────────────────────────
if (watch && !json && cmd !== 'themes' && cmd !== 'daemon') {
  const refresh = async () => {
    process.stdout.write('\x1b[2J\x1b[H'); // clear screen + cursor home
    await main();
    process.stdout.write(col(T.colors.dim,
      `  Updated: ${new Date().toLocaleTimeString()}  •  Every ${watchIntervalSec}s  •  Ctrl+C to stop\n`));
  };
  await refresh();
  setInterval(refresh, watchIntervalSec * 1000);
  process.stdin.resume(); // keep event loop alive
  process.on('SIGINT', () => { process.stdout.write('\n'); process.exit(0); });
} else {
  await main();
}
