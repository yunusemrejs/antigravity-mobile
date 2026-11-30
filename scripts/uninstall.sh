#!/usr/bin/env bash
set -euo pipefail

TARGET_DIR="${AGM_PLUGIN_TARGET_DIR:-${HOME}/.gemini/config/plugins/antigravity-mobile}"

if [ ! -e "$TARGET_DIR" ] && [ ! -L "$TARGET_DIR" ]; then
  echo "antigravity-mobile plugin is not installed at $TARGET_DIR."
  exit 0
fi

if [ "${1:-}" != "--yes" ]; then
  echo "This will remove $TARGET_DIR (your paired device state in ~/.antigravity-mobile is preserved)."
  echo "Re-run with --yes to confirm."
  exit 1
fi

rm -rf "$TARGET_DIR"
echo "Removed $TARGET_DIR."

if [ -n "${ANTIGRAVITY_CSRF_TOKEN:-}" ]; then
  LS_ADDR="${ANTIGRAVITY_LS_ADDRESS:-localhost:5387}"
  curl -sf -H "Content-Type: application/json" \
    -H "x-codeium-csrf-token: ${ANTIGRAVITY_CSRF_TOKEN}" \
    -d '{"serverName":"antigravity-mobile_mobile"}' \
    "http://${LS_ADDR}/exa.language_server_pb.LanguageServerService/RefreshMcpServers" >/dev/null 2>&1 || true
fi
