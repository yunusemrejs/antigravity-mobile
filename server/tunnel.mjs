/**
 * Local LAN IPv4 discovery and optional Cloudflare Quick Tunnel (`cloudflared`)
 * process manager with HTTP/2 stability, DoH + HTTPS readiness verification,
 * crash auto-supervision, and strict zombie-free lifecycle cleanup.
 *
 * Zero runtime dependencies — Node.js >=18 built-ins only.
 */

import os from "node:os";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { debugLog } from "./store.mjs";

const TRYCLOUDFLARE_RE = /https:\/\/([a-z0-9-]+\.trycloudflare\.com)/i;
const REGISTERED_RE = /Registered tunnel connection/i;
const PREFERRED_IFACE_ORDER = ["en0", "wlan0", "eth0", "en1", "wlp", "enp"];
const MAX_RESTARTS_WINDOW_MS = 10 * 60 * 1000;
const MAX_RESTARTS_IN_WINDOW = 5;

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
 * Queries Cloudflare DoH so we verify DNS propagation WITHOUT poisoning
 * the local OS resolver (`mDNSResponder` / Android) with premature NXDOMAIN negative caches.
 */
async function waitForDnsAndHealth(tunnelUrl, hostname, { maxWaitMs = 16_000, isCancelled = () => false } = {}) {
  const deadline = Date.now() + maxWaitMs;
  let dohResolved = false;
  let dohFailures = 0;

  while (Date.now() < deadline && !isCancelled()) {
    try {
      const res = await fetch(
        `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(hostname)}&type=A`,
        {
          headers: { Accept: "application/dns-json" },
          signal: AbortSignal.timeout(3500),
        }
      );
      if (res.ok) {
        const doc = await res.json();
        if (doc?.Status === 0 && Array.isArray(doc?.Answer) && doc.Answer.length > 0) {
          dohResolved = true;
          break;
        }
      } else {
        dohFailures += 1;
      }
    } catch {
      dohFailures += 1;
      // If DoH itself is blocked (e.g. corporate firewall), wait briefly and fall back to direct HTTPS probe
      if (dohFailures >= 2) break;
    }
    await new Promise((r) => setTimeout(r, 900));
  }

  if (isCancelled()) return { ready: false, dohResolved };

  // Give local recursive DNS a brief beat after DoH reports A records, then confirm live HTTPS 200
  await new Promise((r) => setTimeout(r, dohResolved ? 700 : 2000));

  while (Date.now() < deadline && !isCancelled()) {
    try {
      const health = await fetch(`${tunnelUrl}/api/v1/health`, {
        method: "GET",
        signal: AbortSignal.timeout(4000),
      });
      if (health.ok) {
        return { ready: true, dohResolved };
      }
    } catch {
      // keep retrying until deadline
    }
    await new Promise((r) => setTimeout(r, 1100));
  }

  return { ready: false, dohResolved };
}

/**
 * Creates a managed `cloudflared tunnel --no-autoupdate --protocol http2 --edge-ip-version 4 --url http://127.0.0.1:<port>` controller.
 * - Uses HTTP/2 over TCP 443 by default (eliminates QUIC/UDP NAT eviction drops on mobile & home routers).
 * - Verifies edge registration + DoH DNS propagation + live HTTPS `/api/v1/health` before reporting ready.
 * - Auto-restarts with exponential backoff if `cloudflared` crashes unexpectedly.
 * - Automatically terminates the child process on `stop()` and process exit.
 */
export function createTunnelManager({ port, dataDir, onStatusChange } = {}) {
  let child = null;
  let tunnelUrl = null;
  let tunnelHost = null;
  let startedAt = null;
  let lastError = null;
  let stopping = false;
  let desiredRunning = false;
  let registered = false;
  let ready = false;
  let lastTargetPort = port;
  let startPromise = null;
  let restartTimer = null;
  let restartTimestamps = [];
  let recentLogs = [];

  const protocol = String(process.env.AGM_TUNNEL_PROTOCOL || "http2").trim().toLowerCase() === "quic"
    ? "quic"
    : "http2";

  const emitStatus = () => {
    if (typeof onStatusChange === "function") {
      try {
        onStatusChange(getStatus());
      } catch {
        // ignore listener error
      }
    }
  };

  function recordLog(text) {
    for (const line of String(text || "").split(/\r?\n/)) {
      const clean = line.trim();
      if (!clean) continue;
      recentLogs.push(clean.slice(0, 260));
      if (recentLogs.length > 12) recentLogs.shift();
    }
  }

  function getStatus() {
    const binaryPath = findCloudflaredBinary();
    const running = Boolean(child && !child.killed && child.exitCode === null);
    return {
      available: Boolean(binaryPath),
      binaryPath,
      running,
      registered: running && registered,
      ready: running && ready,
      protocol,
      url: running ? tunnelUrl : null,
      pid: running ? child?.pid || null : null,
      startedAt: running ? startedAt : null,
      restarts: restartTimestamps.length,
      lastError,
    };
  }

  function clearRestartTimer() {
    if (restartTimer) {
      clearTimeout(restartTimer);
      restartTimer = null;
    }
  }

  function killChildSync() {
    clearRestartTimer();
    desiredRunning = false;
    stopping = true;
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
    tunnelHost = null;
    registered = false;
    ready = false;
  }

  const onProcessExit = () => killChildSync();
  process.once("exit", onProcessExit);

  async function stop() {
    desiredRunning = false;
    stopping = true;
    clearRestartTimer();
    const proc = child;
    child = null;
    tunnelUrl = null;
    tunnelHost = null;
    startedAt = null;
    registered = false;
    ready = false;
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

  function scheduleAutoRestart() {
    if (!desiredRunning || stopping) return;
    const now = Date.now();
    restartTimestamps = restartTimestamps.filter((ts) => now - ts < MAX_RESTARTS_WINDOW_MS);
    if (restartTimestamps.length >= MAX_RESTARTS_IN_WINDOW) {
      lastError = `cloudflared exited repeatedly (${MAX_RESTARTS_IN_WINDOW} times in 10m); auto-restart paused. Click Start Tunnel to retry.`;
      debugLog(dataDir, "tunnel", lastError);
      desiredRunning = false;
      emitStatus();
      return;
    }
    restartTimestamps.push(now);
    const delayMs = Math.min(15_000, 2000 * Math.pow(2, restartTimestamps.length - 1));
    debugLog(dataDir, "tunnel", `Scheduling cloudflared auto-restart in ${delayMs}ms (attempt ${restartTimestamps.length})`);
    clearRestartTimer();
    restartTimer = setTimeout(() => {
      restartTimer = null;
      if (!desiredRunning || stopping) return;
      start({ targetPort: lastTargetPort }).catch(() => undefined);
    }, delayMs);
    restartTimer.unref?.();
  }

  async function start({ targetPort = port, timeoutMs = 35_000, skipReadinessProbe = false } = {}) {
    if (child && child.exitCode === null && tunnelUrl) {
      return { ok: true, url: tunnelUrl, pid: child.pid, reused: true, ready, protocol };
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

    clearRestartTimer();
    lastTargetPort = numericPort;
    desiredRunning = true;
    stopping = false;
    lastError = null;
    tunnelUrl = null;
    tunnelHost = null;
    registered = false;
    ready = false;
    recentLogs = [];

    startPromise = new Promise((resolve) => {
      const localTarget = `http://127.0.0.1:${numericPort}`;
      const args = [
        "tunnel",
        "--no-autoupdate",
        "--protocol",
        protocol,
        "--edge-ip-version",
        "4",
        "--url",
        localTarget,
      ];
      const proc = spawn(binaryPath, args, {
        stdio: ["ignore", "pipe", "pipe"],
        shell: false,
        windowsHide: true,
      });
      child = proc;
      startedAt = new Date().toISOString();

      let settled = false;
      let readinessStarted = false;
      let regGraceTimer = null;

      const finish = (result) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (regGraceTimer) clearTimeout(regGraceTimer);
        startPromise = null;
        emitStatus();
        resolve(result);
      };

      const beginReadinessCheck = async () => {
        if (readinessStarted || settled || !tunnelUrl || !tunnelHost) return;
        readinessStarted = true;
        if (skipReadinessProbe) {
          ready = true;
          debugLog(dataDir, "tunnel", `Cloudflare tunnel ready (${protocol}): ${tunnelUrl}`);
          finish({ ok: true, url: tunnelUrl, pid: proc.pid, ready: true, protocol });
          return;
        }
        const remainingMs = Math.max(5000, timeoutMs - 8000);
        const probe = await waitForDnsAndHealth(tunnelUrl, tunnelHost, {
          maxWaitMs: Math.min(18_000, remainingMs),
          isCancelled: () => settled || stopping || child !== proc,
        });
        if (settled || stopping || child !== proc) return;
        ready = probe.ready;
        debugLog(
          dataDir,
          "tunnel",
          `Cloudflare tunnel live (${protocol}, doh=${probe.dohResolved}, https200=${probe.ready}): ${tunnelUrl}`
        );
        finish({ ok: true, url: tunnelUrl, pid: proc.pid, ready: probe.ready, protocol });
      };

      const onOutput = (chunk) => {
        const text = chunk.toString("utf8");
        recordLog(text);
        const match = TRYCLOUDFLARE_RE.exec(text);
        if (match && !tunnelUrl) {
          tunnelUrl = match[0];
          tunnelHost = match[1];
          debugLog(dataDir, "tunnel", `Cloudflare tunnel URL assigned (${protocol}): ${tunnelUrl}`);
          emitStatus();
          // Fallback if a custom/mock cloudflared prints URL without `Registered tunnel connection`
          regGraceTimer = setTimeout(() => {
            if (!settled && tunnelUrl && !readinessStarted) {
              beginReadinessCheck();
            }
          }, 3500);
          regGraceTimer.unref?.();
        }
        if (REGISTERED_RE.test(text)) {
          registered = true;
          if (tunnelUrl) {
            beginReadinessCheck();
          }
        }
      };

      proc.stdout?.on("data", onOutput);
      proc.stderr?.on("data", onOutput);

      proc.once("error", (err) => {
        lastError = `Failed to start cloudflared: ${err.message}`;
        if (child === proc) {
          child = null;
          tunnelUrl = null;
          tunnelHost = null;
          registered = false;
          ready = false;
        }
        debugLog(dataDir, "tunnel", lastError);
        finish({ ok: false, error: lastError });
      });

      proc.once("exit", (code, signal) => {
        const wasSettled = settled;
        const wasActive = child === proc;
        if (wasActive) {
          child = null;
          tunnelUrl = null;
          tunnelHost = null;
          startedAt = null;
          registered = false;
          ready = false;
        }
        if (!stopping) {
          const errTail = recentLogs.filter((l) => /\bERR\b|\berror\b|\bfailed\b/i.test(l)).slice(-2).join(" | ");
          lastError = `cloudflared exited unexpectedly (code=${code}, signal=${signal})${errTail ? `: ${errTail}` : ""}`;
          debugLog(dataDir, "tunnel", lastError);
        }
        if (!wasSettled) {
          finish({ ok: false, error: lastError || "cloudflared exited before producing a URL" });
        } else {
          emitStatus();
          if (wasActive && desiredRunning && !stopping) {
            scheduleAutoRestart();
          }
        }
      });

      const timer = setTimeout(async () => {
        lastError = `Timed out waiting for cloudflared tunnel readiness after ${timeoutMs}ms`;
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
