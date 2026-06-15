import { readFileSync, writeFileSync, existsSync, mkdirSync, statSync, unlinkSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';

const CACHE_DIR  = join(tmpdir(), 'claude-statusinline');
const CACHE_FILE = join(CACHE_DIR, 'usage.json');
const CACHE_TTL      = 60;   // seconds — normal freshness window
const STALE_MAX_AGE  = 300;  // seconds — never serve data older than 5 min as fallback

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
  if (!existsSync(CACHE_FILE)) return null;
  try {
    const age = (Date.now() - statSync(CACHE_FILE).mtimeMs) / 1000;
    if (age > CACHE_TTL) return null;

    const data = JSON.parse(readFileSync(CACHE_FILE, 'utf8'));

    // Even if file is fresh, discard it if any reset window has already passed
    if (isExpiredData(data)) {
      deleteCache();
      return null;
    }

    return data;
  } catch {
    return null;
  }
}

export function writeCache(data) {
  try {
    if (!existsSync(CACHE_DIR)) mkdirSync(CACHE_DIR, { recursive: true });
    writeFileSync(CACHE_FILE, JSON.stringify(data));
  } catch {}
}

export function deleteCache() {
  try {
    if (existsSync(CACHE_FILE)) unlinkSync(CACHE_FILE);
  } catch {}
}

// Fallback when API is unreachable — only return data that is still valid
export function readStaleCache() {
  if (!existsSync(CACHE_FILE)) return null;
  try {
    const age = (Date.now() - statSync(CACHE_FILE).mtimeMs) / 1000;

    // Don't serve stale data older than 5 minutes
    if (age > STALE_MAX_AGE) return null;

    const data = JSON.parse(readFileSync(CACHE_FILE, 'utf8'));

    // Never return data whose reset window has already passed
    if (isExpiredData(data)) {
      deleteCache();
      return null;
    }

    return data;
  } catch {
    return null;
  }
}
