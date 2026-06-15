import { readCache, writeCache, readStaleCache } from './cache.mjs';

const USAGE_URL = 'https://api.anthropic.com/api/oauth/usage';
const FETCH_TIMEOUT = 3000;

export async function fetchUsage(token) {
  const cached = readCache();
  if (cached) return { data: cached, stale: false };

  if (!token) return { data: readStaleCache(), stale: true };

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT);

    const res = await fetch(USAGE_URL, {
      signal: controller.signal,
      headers: {
        'Accept': 'application/json',
        'Authorization': `Bearer ${token}`,
        'anthropic-beta': 'oauth-2025-04-20',
        'User-Agent': 'claude-statusinline/1.0',
      },
    });

    clearTimeout(timer);

    if (!res.ok) return { data: readStaleCache(), stale: true };

    const data = await res.json();
    if (data?.five_hour) {
      writeCache(data);
      return { data, stale: false };
    }

    return { data: readStaleCache(), stale: true };
  } catch {
    return { data: readStaleCache(), stale: true };
  }
}
