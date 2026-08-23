import https from 'https';
import { readJsonCache, writeJsonCache, deleteJsonCache } from './cache.mjs';
import { findLanguageServerCert, listLanguageServers, listenPortsOf } from './antigravity-discovery.mjs';

// Antigravity exposes the same quota summary its own UI renders through the
// local language server's Connect RPC endpoint. There is no file to read and
// no public API — the language server has to be running.

const RPC_PATH = '/exa.language_server_pb.LanguageServerService/RetrieveUserQuotaSummary';
const CSRF_HEADER = 'x-codeium-csrf-token';

const REQUEST_TIMEOUT = 2000;  // ms — a statusline render must never block
const QUOTA_CACHE     = 'antigravity-quota.json';
const ENDPOINT_CACHE  = 'antigravity-endpoint.json';
const QUOTA_TTL       = 60;    // seconds
const ENDPOINT_TTL    = 900;   // seconds — survives across renders, not restarts

const TLS_ERRORS = new Set([
  'DEPTH_ZERO_SELF_SIGNED_CERT',
  'ERR_TLS_CERT_ALTNAME_INVALID',
  'SELF_SIGNED_CERT_IN_CHAIN',
  'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
]);

export function isEnabled() {
  return process.env.CLAUDE_STATUSINLINE_ANTIGRAVITY !== 'off';
}

// ── Pure helpers (unit tested) ────────────────────────────────────────────

// "Gemini Models" → "Gemini", "Claude and GPT models" → "Claude+GPT"
export function shortenGroupName(displayName) {
  if (!displayName) return '';
  return displayName
    .replace(/\s+models?$/i, '')
    .replace(/\s+and\s+/gi, '+')
    .trim();
}

// "Gemini" → "Gem", "Claude+GPT" → "C+GPT". Used when both groups and both
// windows share a single row and the full names no longer fit.
export function abbreviateGroupName(name) {
  if (!name) return '';
  const parts = name.split('+');
  if (parts.length > 1) {
    return parts.map(p => (p.length > 3 ? p[0] : p)).join('+');
  }
  return name.slice(0, 3);
}

// Flattens the RPC response into one entry per (group, window) pair.
// `remainingFraction` counts down from 1, so used% is its complement.
export function normalizeQuota(raw) {
  const groups = raw?.response?.groups ?? raw?.groups ?? [];
  const entries = [];

  for (const group of groups) {
    const label = shortenGroupName(group?.displayName);
    for (const bucket of group?.buckets ?? []) {
      const remaining = bucket?.remainingFraction;
      if (typeof remaining !== 'number' || !Number.isFinite(remaining)) continue;
      entries.push({
        group: label,
        window: bucket?.window ?? '',
        bucketId: bucket?.bucketId ?? '',
        usedPct: Math.max(0, Math.min(100, (1 - remaining) * 100)),
        resetIso: bucket?.resetTime ?? null,
      });
    }
  }

  return entries;
}

// Every group in a window, in the order the API returned them. Both windows
// list their groups in the same order, so the two rendered rows line up
// column-for-column without any extra padding.
export function groupsFor(entries, window) {
  return entries.filter(e => e.window === window);
}

// The group closest to running out — it is the one that will block work
// first, so it is what survives when the terminal is too narrow for all of
// them.
export function worstFor(entries, window) {
  const inWindow = groupsFor(entries, window);
  if (inWindow.length === 0) return null;
  return inWindow.reduce((worst, e) => (e.usedPct > worst.usedPct ? e : worst));
}

// Any bucket whose reset time has passed means the whole snapshot is stale.
function hasExpiredBucket(entries) {
  const now = Date.now();
  return entries.some(e => e.resetIso && new Date(e.resetIso).getTime() < now);
}

// ── Transport ─────────────────────────────────────────────────────────────

function post(port, csrf, ca, strict) {
  return new Promise(resolve => {
    const payload = Buffer.from('{"forceRefresh":false}');
    const req = https.request({
      host: '127.0.0.1',
      port,
      path: RPC_PATH,
      method: 'POST',
      ca,
      rejectUnauthorized: strict,
      timeout: REQUEST_TIMEOUT,
      headers: {
        'content-type': 'application/json',
        'connect-protocol-version': '1',
        [CSRF_HEADER]: csrf,
        'content-length': payload.length,
      },
    }, res => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => {
        if (res.statusCode !== 200) return resolve({ error: `http_${res.statusCode}` });
        try {
          resolve({ data: JSON.parse(Buffer.concat(chunks).toString('utf8')) });
        } catch {
          resolve({ error: 'bad_json' });
        }
      });
    });
    req.on('error', e => resolve({ error: e.code || 'request_failed' }));
    req.on('timeout', () => { req.destroy(); resolve({ error: 'timeout' }); });
    req.end(payload);
  });
}

// The language server presents a bundled self-signed certificate. Verify
// against it when we can, and fall back to an unverified localhost connection
// only when that specific handshake fails.
async function callQuotaRpc(port, csrf, ca) {
  const strict = await post(port, csrf, ca, Boolean(ca));
  if (strict.data || !TLS_ERRORS.has(strict.error)) return strict;
  return post(port, csrf, ca, false);
}

// ── Endpoint discovery ────────────────────────────────────────────────────

async function discoverEndpoint(ca) {
  for (const server of listLanguageServers()) {
    for (const port of listenPortsOf(server.pid)) {
      const result = await callQuotaRpc(port, server.csrf, ca);
      if (result.data) return { endpoint: { port, csrf: server.csrf }, data: result.data };
    }
  }
  return null;
}

async function fetchRaw(ca) {
  // A known-good endpoint skips the ps/lsof scan, which is the expensive part.
  const cached = readJsonCache(ENDPOINT_CACHE, ENDPOINT_TTL);
  if (cached?.port && cached?.csrf) {
    const result = await callQuotaRpc(cached.port, cached.csrf, ca);
    if (result.data) return result.data;
    deleteJsonCache(ENDPOINT_CACHE);
  }

  const discovered = await discoverEndpoint(ca);
  if (!discovered) return null;

  writeJsonCache(ENDPOINT_CACHE, discovered.endpoint);
  return discovered.data;
}

// ── Public API ────────────────────────────────────────────────────────────

// Returns [] when Antigravity is not running or anything at all goes wrong.
// The statusline renders nothing in that case rather than showing an error.
export async function fetchAntigravityQuota() {
  if (!isEnabled()) return [];

  try {
    const cached = readJsonCache(QUOTA_CACHE, QUOTA_TTL, hasExpiredBucket);
    if (cached) return cached;

    const raw = await fetchRaw(findLanguageServerCert());
    if (!raw) return [];

    const entries = normalizeQuota(raw);
    if (entries.length > 0) writeJsonCache(QUOTA_CACHE, entries);
    return entries;
  } catch {
    return [];
  }
}
