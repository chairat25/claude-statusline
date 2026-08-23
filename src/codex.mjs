import { readdirSync, openSync, readSync, fstatSync, closeSync, existsSync } from 'fs';
import { join } from 'path';
import { homedir } from 'os';
import { readJsonCache, writeJsonCache } from './cache.mjs';

// Codex has no local API. It does record the rate-limit snapshot the server
// returned into its session transcript, so the newest transcript carries the
// last known state. That state is only as fresh as the last Codex run — once
// a window's reset time has passed the reading is treated as reset.

const SESSIONS_DIR = join(homedir(), '.codex', 'sessions');
const CACHE_FILE   = 'codex-usage.json';
const CACHE_TTL    = 60;      // seconds
const TAIL_BYTES   = 256_000; // rate limits are recorded near the end of a run
const MAX_TRIES    = 3;       // per directory level, newest first

export function isEnabled() {
  return process.env.CLAUDE_STATUSINLINE_CODEX !== 'off';
}

// ── Pure helpers (unit tested) ────────────────────────────────────────────

// The rate_limits object has moved around between Codex versions, so find it
// wherever it sits rather than hard-coding a path.
export function findRateLimits(value, depth = 0) {
  if (depth > 6 || value === null || typeof value !== 'object') return null;
  if (value.rate_limits && typeof value.rate_limits === 'object') return value.rate_limits;
  for (const child of Object.values(value)) {
    const found = findRateLimits(child, depth + 1);
    if (found) return found;
  }
  return null;
}

// Older transcripts store a countdown from the moment of the record; newer
// ones store an absolute unix timestamp.
export function resolveResetIso(bucket, recordTimestamp) {
  if (typeof bucket?.resets_at === 'number') {
    return new Date(bucket.resets_at * 1000).toISOString();
  }
  if (typeof bucket?.resets_in_seconds === 'number' && recordTimestamp) {
    const base = new Date(recordTimestamp).getTime();
    if (!Number.isNaN(base)) {
      return new Date(base + bucket.resets_in_seconds * 1000).toISOString();
    }
  }
  return null;
}

// primary is the rolling 5h window, secondary the weekly one — the same two
// windows Claude and Antigravity report.
export function normalizeRateLimits(rateLimits, recordTimestamp) {
  const windows = [
    ['primary', '5h'],
    ['secondary', 'weekly'],
  ];

  const entries = [];
  for (const [key, window] of windows) {
    const bucket = rateLimits?.[key];
    const used = bucket?.used_percent;
    if (typeof used !== 'number' || !Number.isFinite(used)) continue;
    entries.push({
      window,
      usedPct: Math.max(0, Math.min(100, used)),
      resetIso: resolveResetIso(bucket, recordTimestamp),
    });
  }
  return entries;
}

// Scans a transcript backwards, keeping the newest reading for each window.
// A single record does not always carry both — some only report the 5h one —
// so the two windows are filled in independently.
export function parseTranscript(text) {
  const newest = new Map();
  const lines = text.split('\n');

  for (let i = lines.length - 1; i >= 0 && newest.size < 2; i--) {
    const line = lines[i].trim();
    if (!line.startsWith('{') || !line.includes('rate_limits')) continue;
    let record;
    try { record = JSON.parse(line); } catch { continue; }
    const rateLimits = findRateLimits(record);
    if (!rateLimits) continue;

    for (const entry of normalizeRateLimits(rateLimits, record.timestamp)) {
      if (!newest.has(entry.window)) newest.set(entry.window, entry);
    }
  }

  // Keep the canonical row order regardless of which was found first.
  return ['5h', 'weekly'].filter(w => newest.has(w)).map(w => newest.get(w));
}

// ── Filesystem ────────────────────────────────────────────────────────────

// sessions/YYYY/MM/DD/rollout-*.jsonl — walk newest-first rather than
// scanning the whole tree.
function newestTranscript(dir, depth = 0) {
  if (depth > 3) return null;
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return null;
  }

  const files = entries
    .filter(e => e.isFile() && e.name.endsWith('.jsonl'))
    .map(e => e.name)
    .sort()
    .reverse();
  if (files.length > 0) return join(dir, files[0]);

  const dirs = entries
    .filter(e => e.isDirectory())
    .map(e => e.name)
    .sort()
    .reverse()
    .slice(0, MAX_TRIES);

  for (const name of dirs) {
    const found = newestTranscript(join(dir, name), depth + 1);
    if (found) return found;
  }
  return null;
}

function readTail(path) {
  let fd;
  try {
    fd = openSync(path, 'r');
    const { size } = fstatSync(fd);
    const length = Math.min(size, TAIL_BYTES);
    const buf = Buffer.alloc(length);
    readSync(fd, buf, 0, length, size - length);
    return buf.toString('utf8');
  } catch {
    return '';
  } finally {
    if (fd !== undefined) {
      try { closeSync(fd); } catch {}
    }
  }
}

// ── Public API ────────────────────────────────────────────────────────────

// Returns [] when Codex is not installed or anything at all goes wrong.
export function fetchCodexUsage() {
  if (!isEnabled()) return [];

  try {
    const cached = readJsonCache(CACHE_FILE, CACHE_TTL);
    if (cached) return cached;

    if (!existsSync(SESSIONS_DIR)) return [];
    const path = newestTranscript(SESSIONS_DIR);
    if (!path) return [];

    const entries = parseTranscript(readTail(path));
    writeJsonCache(CACHE_FILE, entries);
    return entries;
  } catch {
    return [];
  }
}

export function windowOf(entries, window) {
  return entries.find(e => e.window === window) ?? null;
}
