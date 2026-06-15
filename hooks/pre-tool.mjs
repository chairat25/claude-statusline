#!/usr/bin/env node
// Claude Code PreToolUse hook — marks Claude as busy (generating)
import { writeFileSync } from 'fs';
import { join } from 'path';
import { homedir } from 'os';

try {
  writeFileSync(
    join(homedir(), '.claude', 'statusinline-state.json'),
    JSON.stringify({ busy: true, since: Date.now() })
  );
} catch {}

// Must consume stdin and exit 0 — never block Claude Code
process.stdin.resume();
process.stdin.on('end', () => process.exit(0));
