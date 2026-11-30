/**
 * Local LAN IPv4 discovery and optional Cloudflare Quick Tunnel (`cloudflared`)
 * process manager with strict zombie-free lifecycle cleanup.
 *
 * Zero runtime dependencies — Node.js >=18 built-ins only.
 */

import os from "node:os";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { debugLog } from "./store.mjs";

const TRYCLOUDFLARE_RE = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/i;
const PREFERRED_IFACE_ORDER = ["en0", "wlan0", "eth0", "en1", "wlp", "enp"];

function isPrivateRfc1918(ip) {
  if (ip.startsWith("192.168.")) return true;
  if (ip.startsWith("10.")) return true;
  const parts = ip.split(".").map(Number);
  if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
  return false;
}

function ifaceScore(name, ip) {
  let score = 0;
  if (isPrivateRfc1918(ip)) score += 100;
  if (ip.startsWith("192.168.")) score += 20;
  else if (ip.startsWith("10.")) score += 10;
  const lower = String(name || "").toLowerCase();
  for (let i = 0; i < PREFERRED_IFACE_ORDER.length; i++) {
    if (lower.startsWith(PREFERRED_IFACE_ORDER[i])) {
      score += 50 - i * 5;
      break;
    }
  }
  if (/^(utun|tun|tap|bridge|docker|veth|lo|awdl|llw)/i.test(lower)) {
    score -= 80;
  }
  return score;
}

/**
 * Detects non-loopback IPv4 LAN addresses using `os.networkInterfaces()`.
 */
export function detectLanIps() {
  const ifaces = os.networkInterfaces();
  const candidates = [];

  for (const [name, addrs] of Object.entries(ifaces)) {
    if (!Array.isArray(addrs)) continue;
    for (const addr of addrs) {
      const family = typeof addr.family === "string" ? addr.family : String(addr.family);
      if (family !== "IPv4" && family !== "4") continue;
      if (addr.internal) continue;
      if (!addr.address || addr.address.startsWith("169.254.")) continue;
      candidates.push({
        name,
        address: addr.address,
        cidr: addr.cidr || null,
        netmask: addr.netmask || null,
        private: isPrivateRfc1918(addr.address),
        score: ifaceScore(name, addr.address),
      });
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  const interfaces = candidates.map(({ score: _score, ...rest }) => rest);
  return {
    primaryIp: interfaces[0]?.address || null,
    interfaces,
  };
}

function isExecutable(filePath) {
  try {
    fs.accessSync(filePath, fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

/**
 * Locates `cloudflared` without spawning a shell.
 */
export function findCloudflaredBinary() {
  const explicit = process.env.CLOUDFLARED_BIN;
  if (explicit && isExecutable(explicit)) return explicit;

  const searchDirs = [
    "/opt/homebrew/bin",
    "/usr/local/bin",
    "/usr/bin",
    ...(process.env.PATH || "").split(path.delimiter).filter(Boolean),
  ];

  const seen = new Set();
  for (const dir of searchDirs) {
    if (seen.has(dir)) continue;
    seen.add(dir);
    const candidate = path.join(dir, process.platform === "win32" ? "cloudflared.exe" : "cloudflared");
    if (isExecutable(candidate)) return candidate;
  }
  return null;
}

/**
 * Creates a managed `cloudflared tunnel --url http://127.0.0.1:<port>` controller.
 * Automatically terminates the child process on `stop()` and process exit.
 */
export function createTunnelManager({ port, dataDir, onStatusChange } = {}) {
  let child = null;
  let tunnelUrl = null;
  let startedAt = null;
  let lastError = null;
  let stopping = false;
  let startPromise = null;

  const emitStatus = () => {
    if (typeof onStatusChange === "function") {
      try {
        onStatusChange(getStatus());
      } catch {
        // ignore listener error
      }
    }
  };

  function getStatus() {
    const binaryPath = findCloudflaredBinary();
    return {
      available: Boolean(binaryPath),
      binaryPath,
      running: Boolean(child && !child.killed && child.exitCode === null),
      url: tunnelUrl,
      pid: child?.pid || null,
      startedAt,
      lastError,
    };
  }

  function killChildSync() {
    if (!child) return;
    try {
      if (child.exitCode === null && !child.killed) {
        child.kill("SIGTERM");
      }
    } catch {
      // ignore
    }
    child = null;
    tunnelUrl = null;
  }

  const onProcessExit = () => killChildSync();
  process.once("exit", onProcessExit);

  async function stop() {
    stopping = true;
    const proc = child;
    child = null;
    tunnelUrl = null;
    startedAt = null;
    startPromise = null;

    if (!proc || proc.exitCode !== null) {
      emitStatus();
      return { ok: true, stopped: true };
    }

    await new Promise((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        clearTimeout(killTimer);
        resolve();
      };
      proc.once("exit", done);
      proc.once("close", done);
      const killTimer = setTimeout(() => {
        try {
          if (proc.exitCode === null) proc.kill("SIGKILL");
        } catch {
          // ignore
        }
        done();
      }, 2000);
      killTimer.unref?.();
      try {
        proc.kill("SIGTERM");
      } catch {
        done();
      }
    });

    debugLog(dataDir, "tunnel", "Stopped cloudflared tunnel");
    emitStatus();
    return { ok: true, stopped: true };
  }

  async function start({ targetPort = port, timeoutMs = 20000 } = {}) {
    if (child && child.exitCode === null && tunnelUrl) {
      return { ok: true, url: tunnelUrl, pid: child.pid, reused: true };
    }
    if (startPromise) return startPromise;

    const binaryPath = findCloudflaredBinary();
    if (!binaryPath) {
      lastError = "cloudflared is not installed. Install via `brew install cloudflared` or use Wi-Fi LAN / Tailscale.";
      emitStatus();
      return { ok: false, error: lastError };
    }

    const numericPort = Number(targetPort);
    if (!Number.isInteger(numericPort) || numericPort < 1 || numericPort > 65535) {
      lastError = `Invalid local bridge port: ${targetPort}`;
      emitStatus();
      return { ok: false, error: lastError };
    }

    stopping = false;
    lastError = null;
    tunnelUrl = null;

    startPromise = new Promise((resolve) => {
      const localTarget = `http://127.0.0.1:${numericPort}`;
      const args = ["tunnel", "--no-autoupdate", "--url", localTarget];
      const proc = spawn(binaryPath, args, {
        stdio: ["ignore", "pipe", "pipe"],
        shell: false,
        windowsHide: true,
      });
      child = proc;
      startedAt = new Date().toISOString();

      let settled = false;
      const finish = (result) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        startPromise = null;
        emitStatus();
        resolve(result);
      };

      const onOutput = (chunk) => {
        const text = chunk.toString("utf8");
        const match = TRYCLOUDFLARE_RE.exec(text);
        if (match && !tunnelUrl) {
          tunnelUrl = match[0];
          debugLog(dataDir, "tunnel", `Cloudflare tunnel ready: ${tunnelUrl}`);
          finish({ ok: true, url: tunnelUrl, pid: proc.pid });
        }
      };

      proc.stdout?.on("data", onOutput);
      proc.stderr?.on("data", onOutput);

      proc.once("error", (err) => {
        lastError = `Failed to start cloudflared: ${err.message}`;
        child = null;
        tunnelUrl = null;
        debugLog(dataDir, "tunnel", lastError);
        finish({ ok: false, error: lastError });
      });

      proc.once("exit", (code, signal) => {
        const wasSettled = settled;
        child = null;
        tunnelUrl = null;
        startedAt = null;
        if (!stopping) {
          lastError = `cloudflared exited unexpectedly (code=${code}, signal=${signal})`;
          debugLog(dataDir, "tunnel", lastError);
        }
        if (!wasSettled) {
          finish({ ok: false, error: lastError || "cloudflared exited before producing a URL" });
        } else {
          emitStatus();
        }
      });

      const timer = setTimeout(async () => {
        lastError = `Timed out waiting for cloudflared tunnel URL after ${timeoutMs}ms`;
        debugLog(dataDir, "tunnel", lastError);
        await stop();
        finish({ ok: false, error: lastError });
      }, timeoutMs);
      timer.unref?.();
    });

    return startPromise;
  }

  return {
    start,
    stop,
    getStatus,
    destroy() {
      process.removeListener("exit", onProcessExit);
      return stop();
    },
  };
}
