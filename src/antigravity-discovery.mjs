import { execFileSync } from 'child_process';
import { existsSync, readFileSync } from 'fs';

// The Antigravity language server is launched by the IDE with an ephemeral port
// and a per-launch CSRF token. Both change every time the app restarts, so the
// endpoint has to be rediscovered rather than configured.

const PS_TIMEOUT   = 1500;  // ms — `ps` over the full process table
const LSOF_TIMEOUT = 1500;  // ms — `lsof` can block on a wedged socket

const CERT_PATHS = [
  '/Applications/Antigravity IDE.app/Contents/Resources/app/extensions/antigravity/dist/languageServer/cert.pem',
  '/Applications/Antigravity IDE.app/Contents/Resources/app/extensions/antigravity/out/languageServer/cert.pem',
  '/Applications/Antigravity.app/Contents/Resources/app/extensions/antigravity/dist/languageServer/cert.pem',
];

export function findLanguageServerCert() {
  const path = CERT_PATHS.find(p => existsSync(p));
  if (!path) return null;
  try {
    return readFileSync(path);
  } catch {
    return null;
  }
}

// Exported for tests — parses `ps -axo pid=,command=` output.
export function parseLanguageServers(psOutput) {
  const found = [];
  for (const line of psOutput.split('\n')) {
    if (!line.includes('language_server')) continue;
    const csrf = line.match(/--csrf_token\s+(\S+)/);
    if (!csrf) continue;
    const pid = line.trim().split(/\s+/)[0];
    if (!/^\d+$/.test(pid)) continue;
    found.push({ pid, csrf: csrf[1], standalone: line.includes('--standalone') });
  }
  // Deterministic order so repeated renders probe the same server first.
  return found.sort((a, b) => Number(a.pid) - Number(b.pid));
}

// Exported for tests — parses `lsof -nP -iTCP -sTCP:LISTEN` output.
export function parseListenPorts(lsofOutput) {
  const ports = [...lsofOutput.matchAll(/127\.0\.0\.1:(\d+)/g)].map(m => Number(m[1]));
  return [...new Set(ports)];
}

export function listLanguageServers() {
  try {
    const out = execFileSync('ps', ['-axo', 'pid=,command='], {
      encoding: 'utf8',
      timeout: PS_TIMEOUT,
      maxBuffer: 1 << 26,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return parseLanguageServers(out);
  } catch {
    return [];
  }
}

export function listenPortsOf(pid) {
  try {
    const out = execFileSync('lsof', ['-nP', '-iTCP', '-sTCP:LISTEN', '-a', '-p', String(pid)], {
      encoding: 'utf8',
      timeout: LSOF_TIMEOUT,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return parseListenPorts(out);
  } catch {
    // lsof exits non-zero when the process has no listening sockets
    return [];
  }
}
