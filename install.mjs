#!/usr/bin/env node
/**
 * claude-statusinline installer
 * Works on macOS, Linux, and Windows
 *
 * Run:
 *   node install.mjs          — auto-install
 *   node install.mjs --remove — remove hooks & statusline from settings
 */

import { readFileSync, writeFileSync, existsSync, chmodSync } from 'fs';
import { join, dirname } from 'path';
import { homedir, platform } from 'os';
import { fileURLToPath } from 'url';
import { execSync } from 'child_process';

const IS_WIN  = platform() === 'win32';
const IS_MAC  = platform() === 'darwin';
const REMOVE  = process.argv.includes('--remove');

const PROJ = dirname(fileURLToPath(import.meta.url));
const CLAUDE_DIR    = join(homedir(), '.claude');
const SETTINGS_FILE = join(CLAUDE_DIR, 'settings.json');

const statuslineScript = join(PROJ, 'src', 'statusline.mjs');
const preToolScript    = join(PROJ, 'hooks', 'pre-tool.mjs');
const stopScript       = join(PROJ, 'hooks', 'stop.mjs');

// ── Helpers ────────────────────────────────────────────────────────────────
const ok   = (msg) => console.log(`  ✓  ${msg}`);
const info = (msg) => console.log(`  •  ${msg}`);
const warn = (msg) => console.log(`  ⚠  ${msg}`);
const err  = (msg) => console.error(`  ✗  ${msg}`);

function escCmd(p) {
  // JSON-safe path: on Windows escape backslashes, on Unix use as-is
  return IS_WIN ? p.replace(/\\/g, '\\\\') : p;
}

function readSettings() {
  if (!existsSync(SETTINGS_FILE)) return {};
  try {
    return JSON.parse(readFileSync(SETTINGS_FILE, 'utf8').replace(/^﻿/, ''));
  } catch {
    warn('Could not parse settings.json — starting fresh for our keys');
    return {};
  }
}

function writeSettings(s) {
  writeFileSync(SETTINGS_FILE, JSON.stringify(s, null, 2) + '\n', 'utf8');
}

// ── Node version check ─────────────────────────────────────────────────────
const major = parseInt(process.versions.node.split('.')[0], 10);
if (major < 18) {
  err(`Node.js 18+ required. You have ${process.version}`);
  err('Install from: https://nodejs.org');
  process.exit(1);
}
ok(`Node.js ${process.version}`);

// ── Remove mode ────────────────────────────────────────────────────────────
if (REMOVE) {
  console.log('\nclaude-statusinline  — removing...\n');
  const s = readSettings();
  delete s.statusLine;
  if (s.hooks) {
    delete s.hooks.PreToolUse;
    delete s.hooks.Stop;
    if (Object.keys(s.hooks).length === 0) delete s.hooks;
  }
  writeSettings(s);
  ok('Removed from ~/.claude/settings.json');
  console.log('\n  Restart Claude Code to apply.\n');
  process.exit(0);
}

// ── Install ────────────────────────────────────────────────────────────────
console.log('\nclaude-statusinline  — installing...\n');
info(`Platform : ${IS_WIN ? 'Windows' : IS_MAC ? 'macOS' : 'Linux'}`);
info(`Project  : ${PROJ}`);
console.log();

// 1. Update ~/.claude/settings.json
const settings = readSettings();

settings.statusLine = {
  type: 'command',
  command: `node "${escCmd(statuslineScript)}"`,
};

settings.hooks = settings.hooks ?? {};
settings.hooks.PreToolUse = [
  { matcher: '', hooks: [{ type: 'command', command: `node "${escCmd(preToolScript)}"` }] },
];
settings.hooks.Stop = [
  { matcher: '', hooks: [{ type: 'command', command: `node "${escCmd(stopScript)}"` }] },
];

writeSettings(settings);
ok('~/.claude/settings.json updated');

// 2. Create executable launcher
if (IS_WIN) {
  // claude-usage.cmd already exists in project root
  ok('Launcher: claude-usage.cmd');
  console.log();
  console.log('  To use  claude-usage  from any CMD/PowerShell window,');
  console.log('  add this folder to your PATH:');
  console.log();
  console.log(`    ${PROJ}`);
  console.log();
  console.log('  Or run from the project folder:');
  console.log('    .\\claude-usage.cmd');
  console.log('    .\\claude-usage.ps1');
} else {
  // macOS / Linux: create executable wrapper
  const launcherPath = join(PROJ, 'claude-usage');
  const script = [
    '#!/bin/sh',
    `exec node "${join(PROJ, 'src', 'cli.mjs')}" "$@"`,
    '',
  ].join('\n');
  writeFileSync(launcherPath, script, 'utf8');
  chmodSync(launcherPath, 0o755);
  ok(`Launcher: ${launcherPath}`);

  // Try symlinking to /usr/local/bin for global access
  const linkPath = '/usr/local/bin/claude-usage';
  let linked = false;
  try {
    if (existsSync(linkPath)) execSync(`rm -f "${linkPath}"`, { stdio: 'ignore' });
    execSync(`ln -sf "${launcherPath}" "${linkPath}"`, { stdio: 'ignore' });
    ok(`Symlinked → ${linkPath}  (claude-usage available globally)`);
    linked = true;
  } catch {
    // /usr/local/bin might need sudo
  }

  if (!linked) {
    // Try ~/bin as fallback (no sudo needed)
    const userBin = join(homedir(), 'bin');
    const userLink = join(userBin, 'claude-usage');
    try {
      if (!existsSync(userBin)) execSync(`mkdir -p "${userBin}"`, { stdio: 'ignore' });
      if (existsSync(userLink)) execSync(`rm -f "${userLink}"`, { stdio: 'ignore' });
      execSync(`ln -sf "${launcherPath}" "${userLink}"`, { stdio: 'ignore' });
      ok(`Symlinked → ${userLink}`);
      info('Make sure ~/bin is in your PATH. Add to ~/.zshrc or ~/.bashrc:');
      info('  export PATH="$HOME/bin:$PATH"');
      linked = true;
    } catch {}
  }

  if (!linked) {
    console.log();
    warn('Could not auto-link to PATH. To install globally, run:');
    console.log(`    sudo ln -sf "${launcherPath}" /usr/local/bin/claude-usage`);
  }
}

// 3. Done
console.log();
console.log('━'.repeat(50));
ok('Installation complete!');
console.log('━'.repeat(50));
console.log();
console.log('  Available commands:');
console.log('    claude-usage               full dashboard');
console.log('    claude-usage --compact     one-line summary');
console.log('    claude-usage --theme NAME  change theme');
console.log('    claude-usage themes        list themes');
console.log('    claude-usage --json        raw JSON output');
console.log();
console.log('  Available themes:');
console.log('    default  minimal  catppuccin  tokyonight  plain');
console.log();
console.log('  Statusline theme (set env var in shell profile):');
console.log('    export CLAUDE_STATUSINLINE_THEME=catppuccin');
console.log();
console.log('  ⟳  Restart Claude Code for the statusline to take effect.');
console.log();
