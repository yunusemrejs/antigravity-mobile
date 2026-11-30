#!/usr/bin/env node
// Antigravity Mobile — Stop lifecycle hook.
// Posts a lightweight turn-complete / error alert to the local bridge (800ms timeout, fail-soft).
// Must ALWAYS print valid JSON ({}) to stdout and exit 0 on any failure.
import path from "node:path";
import { getDataDir, readJsonSafe, debugLog } from "../server/store.mjs";
import { getInternalSecret } from "../server/auth-pairing.mjs";

async function readStdinJson() {
  if (process.stdin.isTTY) return {};
  try {
    const chunks = [];
    for await (const chunk of process.stdin) {
      chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
    }
    const raw = Buffer.concat(chunks).toString("utf8").trim();
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

async function main() {
  let dataDir;
  try {
    dataDir = getDataDir();
    const input = await readStdinJson();
    const conversationId =
      typeof input.conversationId === "string"
        ? input.conversationId
        : typeof input.conversation_id === "string"
          ? input.conversation_id
          : null;
    const hasError = Boolean(input.error);
    const errMsg =
      typeof input.error === "string"
        ? input.error
        : typeof input.error?.message === "string"
          ? input.error.message
          : "";

    const runtime =
      readJsonSafe(path.join(dataDir, "bridge-runtime.json"), null) ||
      readJsonSafe(path.join(dataDir, "bridge-state.json"), null) ||
      {};
    const cfg = readJsonSafe(path.join(dataDir, "server-config.json"), {}) || {};
    const port = Number(process.env.AGM_PORT || runtime.port || cfg.port || 18765);
    const secret = getInternalSecret(dataDir);

    const payload = {
      title: hasError ? "Antigravity Turn Error" : "Antigravity Turn Complete",
      body: hasError
        ? (errMsg || "A turn finished with an error.").slice(0, 240)
        : conversationId
          ? `Turn finished in session ${conversationId.slice(0, 8)}...`
          : "Antigravity finished its current turn.",
      severity: hasError ? "error" : "success",
      conversationId,
      source: "hook:stop",
    };

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 800);
    try {
      await fetch(`http://127.0.0.1:${port}/api/v1/internal/notify`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-agm-internal-secret": secret,
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
    } catch {
      // Fail-soft: bridge may not be running
    } finally {
      clearTimeout(timer);
    }
  } catch (err) {
    if (dataDir) {
      debugLog(dataDir, "hook-stop", err?.message || String(err));
    }
  } finally {
    process.stdout.write("{}\n");
  }
}

main().catch(() => {
  process.stdout.write("{}\n");
});
