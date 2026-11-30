#!/usr/bin/env bash
set -euo pipefail

# Antigravity Mobile — Local & 1-Line Remote Installer
# Local usage:
#   ./scripts/install.sh [--copy|--link]
# Remote 1-line usage:
#   curl -fsSL https://raw.githubusercontent.com/yunusemrejs/antigravity-mobile/main/scripts/install.sh | bash

REPO_URL="${AGM_REPO_URL:-https://github.com/yunusemrejs/antigravity-mobile.git}"
REPO_BRANCH="${AGM_BRANCH:-main}"
TARGET_DIR="${AGM_PLUGIN_TARGET_DIR:-${HOME}/.gemini/config/plugins/antigravity-mobile}"
CLI_BIN_DIR="${AGM_BIN_DIR:-${HOME}/.local/bin}"
MODE="${1:---copy}"

TMP_CLONE_DIR=""
cleanup() {
  if [ -n "$TMP_CLONE_DIR" ] && [ -d "$TMP_CLONE_DIR" ]; then
    rm -rf "$TMP_CLONE_DIR"
  fi
}
trap cleanup EXIT

# Detect whether we are running inside a local checkout or piped via curl | bash
SRC_DIR=""
SCRIPT_PATH="${BASH_SOURCE[0]:-}"
if [ -n "$SCRIPT_PATH" ] && [ -f "$SCRIPT_PATH" ]; then
  CANDIDATE_DIR="$(cd "$(dirname "$SCRIPT_PATH")/.." 2>/dev/null && pwd || true)"
  if [ -n "$CANDIDATE_DIR" ] && [ -f "$CANDIDATE_DIR/plugin.json" ]; then
    SRC_DIR="$CANDIDATE_DIR"
  fi
fi

if [ -z "$SRC_DIR" ]; then
  if [ "$MODE" = "--link" ]; then
    echo "Error: --link mode requires a local repository checkout." >&2
    exit 1
  fi
  if ! command -v git >/dev/null 2>&1; then
    echo "Error: git is required for remote installation. Alternatively run: npx -y antigravity-mobile install" >&2
    exit 1
  fi
  TMP_CLONE_DIR="$(mktemp -d "${TMPDIR:-/tmp}/antigravity-mobile-install.XXXXXX")"
  echo "Downloading antigravity-mobile (${REPO_BRANCH}) from ${REPO_URL}..."
  git clone --depth 1 --branch "$REPO_BRANCH" --quiet "$REPO_URL" "$TMP_CLONE_DIR/repo"
  SRC_DIR="$TMP_CLONE_DIR/repo"
fi

if [ ! -f "$SRC_DIR/plugin.json" ]; then
  echo "Error: plugin.json not found in $SRC_DIR" >&2
  exit 1
fi

if [ ! -f "$SRC_DIR/ui/hub.html" ]; then
  echo "Building Antigravity Mobile Control Hub MCP App UI..."
  (cd "$SRC_DIR" && npm run build:ui)
fi

mkdir -p "$(dirname "$TARGET_DIR")"

if [ "$MODE" = "--link" ]; then
  rm -rf "$TARGET_DIR"
  ln -s "$SRC_DIR" "$TARGET_DIR"
  echo "Symlinked $TARGET_DIR -> $SRC_DIR"
else
  rm -rf "$TARGET_DIR"
  mkdir -p "$TARGET_DIR"
  for item in plugin.json mcp_config.json hooks.json README.md LICENSE THIRD_PARTY_NOTICES.md assets bin hooks rules server skills agents ui mobile-web; do
    if [ -e "$SRC_DIR/$item" ]; then
      cp -R "$SRC_DIR/$item" "$TARGET_DIR/$item"
    fi
  done
  if [ -f "$TARGET_DIR/bin/agm-node" ]; then
    chmod +x "$TARGET_DIR/bin/agm-node"
  fi
  if [ -f "$TARGET_DIR/bin/cli.mjs" ]; then
    chmod +x "$TARGET_DIR/bin/cli.mjs"
  fi
  echo "Installed antigravity-mobile plugin to $TARGET_DIR (runtime-only, zero node_modules)."
fi

# Link CLI binary into ~/.local/bin if writable
CLI_LINKED=""
if [ -f "$TARGET_DIR/bin/cli.mjs" ]; then
  if mkdir -p "$CLI_BIN_DIR" 2>/dev/null && [ -w "$CLI_BIN_DIR" ]; then
    ln -sf "$TARGET_DIR/bin/cli.mjs" "$CLI_BIN_DIR/antigravity-mobile"
    CLI_LINKED="$CLI_BIN_DIR/antigravity-mobile"
    echo "Linked CLI -> $CLI_LINKED"
  fi
fi

# Trigger live Antigravity MCP refresh when running inside an Antigravity session
if [ -n "${ANTIGRAVITY_CSRF_TOKEN:-}" ]; then
  LS_ADDR="${ANTIGRAVITY_LS_ADDRESS:-localhost:5387}"
  curl -sf -H "Content-Type: application/json" \
    -H "x-codeium-csrf-token: ${ANTIGRAVITY_CSRF_TOKEN}" \
    -d '{"serverName":"antigravity-mobile_mobile"}' \
    "http://${LS_ADDR}/exa.language_server_pb.LanguageServerService/RefreshMcpServers" >/dev/null 2>&1 || true
  echo "Triggered Antigravity MCP server refresh (antigravity-mobile_mobile)."
fi

echo ""
echo "Ready! Open 'Mobile Control' in Antigravity or pair from your terminal with:"
if [ -n "$CLI_LINKED" ]; then
  echo "  antigravity-mobile pair --lan"
else
  echo "  npx -y antigravity-mobile pair --lan"
fi
