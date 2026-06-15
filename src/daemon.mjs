#!/usr/bin/env node
/**
 * Background polling daemon — keeps usage cache fresh every 30s
 *
 * Managed via CLI:
 *   claude-usage daemon start   — start in background
 *   claude-usage daemon stop    — stop
 *   claude-usage daemon status  — check if running
 *
 * Or run directly (stays in foreground, useful for debugging):
 *   node src/daemon.mjs
 */

import { getOAuthToken } from './auth.mjs';
import { fetchUsage } from './api.mjs';
import { writeFileSync, existsSync, unlinkSync } from 'fs';
import { join } from 'path';
import { homedir } from 'os';

const PID_FILE = join(homedir(), '.claude', 'statusinline-daemon.pid');
const POLL_MS  = 30_000; // 30 seconds

try { writeFileSync(PID_FILE, String(process.pid), 'utf8'); } catch {}

async function poll() {
  try {
    const token = getOAuthToken();
    await fetchUsage(token);
  } catch {}
}

function cleanup() {
  try { if (existsSync(PID_FILE)) unlinkSync(PID_FILE); } catch {}
}

process.on('SIGTERM', () => { cleanup(); process.exit(0); });
process.on('SIGINT',  () => { cleanup(); process.exit(0); });
process.on('exit', cleanup);

await poll(); // poll immediately on start
setInterval(poll, POLL_MS);
