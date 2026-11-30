#!/usr/bin/env node
// Antigravity Mobile — SessionStart lifecycle hook.
// Must always emit valid JSON to stdout and exit 0 on any failure.
import path from "node:path";
import { getDataDir, readJsonSafe, debugLog } from "../server/store.mjs";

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

async function probeLocalBridge(port) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 500);
  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/v1/health`, {
      method: "GET",
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function main() {
  let dataDir;
  try {
    dataDir = getDataDir();
    await readStdinJson();

    const runtime =
      readJsonSafe(path.join(dataDir, "bridge-runtime.json"), null) ||
      readJsonSafe(path.join(dataDir, "bridge-state.json"), null) ||
      {};
    const cfg = readJsonSafe(path.join(dataDir, "server-config.json"), {}) || {};
    const port = Number(process.env.AGM_PORT || runtime.port || cfg.port || 18765);

    const devicesDoc = readJsonSafe(path.join(dataDir, "devices.json"), null);
    const devicesCount = Array.isArray(devicesDoc)
      ? devicesDoc.length
      : Array.isArray(devicesDoc?.devices)
        ? devicesDoc.devices.length
        : 0;

    const health = await probeLocalBridge(port);
    if (health && health.ok && devicesCount > 0) {
      const sseClients = Number(health.sseClients ?? health.clients ?? 0);
      const summary = `Antigravity Mobile bridge active on :${port} (${devicesCount} paired device${devicesCount === 1 ? "" : "s"}, ${sseClients} live mobile client${sseClients === 1 ? "" : "s"}).`;
      process.stdout.write(
        JSON.stringify({
          injectSteps: [{ systemMessage: { systemMessage: summary } }],
        }) + "\n"
      );
      return;
    }

    process.stdout.write("{}\n");
  } catch (err) {
    if (dataDir) {
      debugLog(dataDir, "hook-session-start", err?.message || String(err));
    }
    process.stdout.write("{}\n");
  }
}

main().catch(() => {
  process.stdout.write("{}\n");
});
