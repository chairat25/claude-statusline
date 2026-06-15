#!/usr/bin/env pwsh
# Claude Usage CLI — PowerShell launcher
# Copy or symlink this file to a directory on your PATH (e.g. $env:USERPROFILE\bin\)
# Then run: claude-usage, claude-usage --compact, claude-usage themes, etc.

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$entry = Join-Path $scriptDir "src\cli.mjs"
& node $entry @args
