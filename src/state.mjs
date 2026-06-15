import { readFileSync, writeFileSync, existsSync } from 'fs';
import { join } from 'path';
import { homedir } from 'os';

const STATE_FILE = join(homedir(), '.claude', 'statusinline-state.json');
const BUSY_TIMEOUT_MS = 30_000; // auto-expire after 30s if Stop hook didn't fire

export function isBusy() {
  if (!existsSync(STATE_FILE)) return false;
  try {
    const { busy, since } = JSON.parse(readFileSync(STATE_FILE, 'utf8').replace(/^﻿/, ''));
    if (!busy) return false;
    if (Date.now() - since > BUSY_TIMEOUT_MS) return false;
    return true;
  } catch {
    return false;
  }
}

export function setBusy(busy) {
  try {
    writeFileSync(STATE_FILE, JSON.stringify({ busy, since: Date.now() }));
  } catch {}
}

// Animation frame picker — cycles based on wall clock
// speed: ms per frame (lower = faster)
export function getFrame(frames, speedMs) {
  return frames[Math.floor(Date.now() / speedMs) % frames.length];
}
