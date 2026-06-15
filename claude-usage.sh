#!/bin/sh
# claude-usage — macOS / Linux launcher
# Usage: ./claude-usage [--compact] [--theme NAME] [themes] [--json]
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
exec node "$SCRIPT_DIR/src/cli.mjs" "$@"
