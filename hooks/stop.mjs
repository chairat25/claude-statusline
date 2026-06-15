#!/usr/bin/env node
// Claude Code Stop hook — marks Claude as idle (done generating)
import { writeFileSync } from 'fs';
import { join } from 'path';
import { homedir } from 'os';

try {
  writeFileSync(
    join(homedir(), '.claude', 'statusinline-state.json'),
    JSON.stringify({ busy: false, since: Date.now() })
  );
} catch {}

process.stdin.resume();
process.stdin.on('end', () => process.exit(0));
