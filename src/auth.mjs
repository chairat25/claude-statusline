import { readFileSync, existsSync } from 'fs';
import { join } from 'path';
import { homedir, platform } from 'os';
import { execSync } from 'child_process';

export function getOAuthToken() {
  if (process.env.CLAUDE_CODE_OAUTH_TOKEN) {
    return process.env.CLAUDE_CODE_OAUTH_TOKEN;
  }

  // macOS Keychain — Claude Code stores creds here on Mac
  if (platform() === 'darwin') {
    try {
      const blob = execSync(
        'security find-generic-password -s "Claude Code-credentials" -w 2>/dev/null',
        { encoding: 'utf8', timeout: 2000 }
      ).trim();
      if (blob) {
        const token = JSON.parse(blob)?.claudeAiOauth?.accessToken;
        if (token && token !== 'null') return token;
      }
    } catch {}
  }

  // File-based credentials — works on Windows / Linux / macOS fallback
  const credsPath = join(homedir(), '.claude', '.credentials.json');
  if (!existsSync(credsPath)) return null;

  try {
    const raw = readFileSync(credsPath, 'utf8').replace(/^﻿/, ''); // strip BOM
    return JSON.parse(raw)?.claudeAiOauth?.accessToken ?? null;
  } catch {
    return null;
  }
}
