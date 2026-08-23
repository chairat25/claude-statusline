import { readFileSync, writeFileSync, existsSync, mkdirSync, statSync, unlinkSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';

const CACHE_DIR  = join(tmpdir(), 'claude-statusinline');
const CACHE_FILE = 'usage.json';
const CACHE_TTL      = 60;   // seconds — normal freshness window
const STALE_MAX_AGE  = 300;  // seconds — never serve data older than 5 min as fallback

// ── Generic file-backed JSON cache ────────────────────────────────────────
// `isExpired` lets each caller reject data that is stale for its own reasons
// (a reset window that has already passed, an endpoint that no longer exists)
// independently of how recently the file was written.

function cachePath(name) {
  return join(CACHE_DIR, name);
}

export function readJsonCache(name, ttlSeconds, isExpired = () => false) {
  const file = cachePath(name);
  if (!existsSync(file)) return null;
  try {
    const age = (Date.now() - statSync(file).mtimeMs) / 1000;
    if (age > ttlSeconds) return null;

    const data = JSON.parse(readFileSync(file, 'utf8'));
    if (isExpired(data)) {
      deleteJsonCache(name);
      return null;
    }
    return data;
  } catch {
    return null;
  }
}

export function writeJsonCache(name, data) {
  try {
    if (!existsSync(CACHE_DIR)) mkdirSync(CACHE_DIR, { recursive: true });
    writeFileSync(cachePath(name), JSON.stringify(data));
  } catch {}
}

export function deleteJsonCache(name) {
  try {
    const file = cachePath(name);
    if (existsSync(file)) unlinkSync(file);
  } catch {}
}

// ── Claude usage cache ────────────────────────────────────────────────────

// Returns true if any reset window in data has already passed
// → data is definitely invalid regardless of how recently we cached it
function isExpiredData(data) {
  const fiveHourReset = data?.five_hour?.resets_at;
  const sevenDayReset = data?.seven_day?.resets_at;
  const now = Date.now();
  if (fiveHourReset && new Date(fiveHourReset).getTime() < now) return true;
  if (sevenDayReset && new Date(sevenDayReset).getTime() < now) return true;
  return false;
}

export function readCache() {
  return readJsonCache(CACHE_FILE, CACHE_TTL, isExpiredData);
}

export function writeCache(data) {
  writeJsonCache(CACHE_FILE, data);
}

export function deleteCache() {
  deleteJsonCache(CACHE_FILE);
}

// Fallback when API is unreachable — only return data that is still valid
export function readStaleCache() {
  return readJsonCache(CACHE_FILE, STALE_MAX_AGE, isExpiredData);
}
