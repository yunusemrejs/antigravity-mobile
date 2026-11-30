#!/usr/bin/env node
/**
 * Antigravity Mobile — Production Zero-Dependency HTTP + SSE Bridge Server.
 *
 * Serves:
 * - Static PWA files from ../mobile-web/ (strict path-traversal containment)
 * - Authenticated REST API (/api/v1/*)
 * - Real-time Server-Sent Events stream (GET /api/v1/stream)
 * - Loopback-only internal notification ingress (POST /api/v1/internal/notify)
 *
 * Can be imported as a module (`startBridgeServer(opts)`) or executed directly:
 *   node server/bridge-http.mjs --port=18765 --lan [--tunnel] [--data-dir=...]
 *
 * Zero runtime dependencies — Node.js >=18 built-ins only.
 */

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import {
  getDataDir,
  assertSafeId,
  assertInsideDir,
  writeJsonAtomic,
  getServerConfig,
  appendAlert,
  getAlerts,
  debugLog,
} from "./store.mjs";
import {
  MAX_PAIRED_DEVICES,
  getMaxPairedDevices,
  getServerFingerprint,
  getInternalSecret,
  verifyInternalSecret,
  createPairingSession,
  exchangePairingCode,
  verifyDeviceToken,
  listDevices,
  revokeDevice,
} from "./auth-pairing.mjs";
import { encodeQrMatrix, renderQrSvg, renderQrAscii } from "./qr-svg.mjs";
import { createAntigravityClient } from "./antigravity-client.mjs";
import { detectLanIps, createTunnelManager } from "./tunnel.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_MOBILE_WEB_DIR = path.resolve(__dirname, "../mobile-web");
const DEFAULT_PORT = 18765;
const MAX_BODY_BYTES = 128 * 1024;
const SSE_HEARTBEAT_MS = 15_000;
const SSE_POLL_MS = 3_000;
const SERVICE_VERSION = "1.0.1";
export const PROMPT_RATE_LIMIT_MAX = 20;
export const PROMPT_RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
export const READ_CACHE_TTL_MS = 3_000;
export const READ_CACHE_STALE_MS = 15_000;
const GZIP_MIN_BYTES = 1024;
const COMPRESSIBLE_EXTS = new Set([
  ".html",
  ".js",
  ".mjs",
  ".css",
  ".json",
  ".webmanifest",
  ".svg",
  ".txt",
]);

function acceptsGzip(req) {
  return /\bgzip\b/i.test(String(req.headers["accept-encoding"] || ""));
}

function normalizeTag(tag) {
  return String(tag || "").trim().replace(/^W\//i, "");
}

function etagMatches(req, etag) {
  const inm = req.headers["if-none-match"];
  if (!inm || !etag) return false;
  const target = normalizeTag(etag);
  for (const part of String(inm).split(",")) {
    const t = part.trim();
    if (t === "*" || normalizeTag(t) === target) return true;
  }
  return false;
}

function makeJsonArtifact(payload) {
  const rawBuf = Buffer.from(JSON.stringify(payload), "utf8");
  const etag = `W/"${crypto.createHash("sha256").update(rawBuf).digest("hex").slice(0, 16)}"`;
  const gzBuf = rawBuf.length > GZIP_MIN_BYTES ? zlib.gzipSync(rawBuf, { level: 6 }) : null;
  return { payload, rawBuf, gzBuf, etag };
}

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
};

function isLoopbackIp(remoteAddress) {
  const ip = String(remoteAddress || "").trim();
  return ip === "127.0.0.1" || ip === "::1" || ip === "::ffff:127.0.0.1";
}

function getClientIp(req) {
  const remote = req.socket?.remoteAddress || "unknown";
  // Only trust X-Forwarded-For / CF-Connecting-IP when request arrived through local cloudflared loopback
  if (isLoopbackIp(remote)) {
    const cfIp = req.headers["cf-connecting-ip"];
    if (typeof cfIp === "string" && cfIp.trim()) return cfIp.trim();
    const xff = req.headers["x-forwarded-for"];
    if (typeof xff === "string" && xff.trim()) return xff.split(",")[0].trim();
  }
  return remote;
}

function readJsonBody(req, maxBytes = MAX_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let aborted = false;

    req.on("data", (chunk) => {
      if (aborted) return;
      size += chunk.length;
      if (size > maxBytes) {
        aborted = true;
        const err = new Error(`Request body exceeds ${maxBytes} bytes`);
        err.statusCode = 413;
        reject(err);
        req.resume();
        return;
      }
      chunks.push(chunk);
    });

    req.on("end", () => {
      if (aborted) return;
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      const raw = Buffer.concat(chunks).toString("utf8").trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          const err = new Error("JSON body must be an object");
          err.statusCode = 400;
          reject(err);
          return;
        }
        resolve(parsed);
      } catch {
        const err = new Error("Malformed JSON request body");
        err.statusCode = 400;
        reject(err);
      }
    });

    req.on("error", (err) => {
      if (!aborted) reject(err);
    });
  });
}

function hasUnsafePathSegments(rawPathname) {
  let decoded = rawPathname;
  try {
    decoded = decodeURIComponent(rawPathname);
  } catch {
    return true;
  }
  if (
    rawPathname.includes("\0") ||
    decoded.includes("\0") ||
    rawPathname.includes("\\") ||
    decoded.includes("\\") ||
    /(^|\/)\.\.(\/|$)/.test(rawPathname) ||
    /(^|\/)\.\.(\/|$)/.test(decoded) ||
    /%2e%2e/i.test(rawPathname)
  ) {
    return true;
  }
  return false;
}

/**
 * Starts the Antigravity Mobile HTTP + SSE Bridge Server.
 */
export async function startBridgeServer(options = {}) {
  const dataDir = getDataDir(options.dataDir);
  const cfg = getServerConfig(dataDir);
  const hostName = options.hostName || cfg.hostName || os.hostname().replace(/\.local$/i, "");
  const fingerprint = getServerFingerprint(dataDir);
  const internalSecret = getInternalSecret(dataDir);
  const mobileWebDir = path.resolve(options.mobileWebDir || DEFAULT_MOBILE_WEB_DIR);
  const lanEnabled = Boolean(options.lan);
  const bindHost = options.host || (lanEnabled ? "0.0.0.0" : "127.0.0.1");
  const requestedPort =
    options.port !== undefined && options.port !== null
      ? Number(options.port)
      : process.env.AGM_PORT
        ? Number(process.env.AGM_PORT)
        : DEFAULT_PORT;

  const client =
    options.client ||
    createAntigravityClient({
      dataDir,
      lsAddress: options.lsAddress,
      csrfToken: options.csrfToken,
      appDataDir: options.appDataDir,
      workspacePath: options.workspacePath,
    });

  const startedAtMs = Date.now();
  const maxPairedDevices = getMaxPairedDevices(options.maxPairedDevices);
  const promptRateLimitMax = Number.isInteger(options.promptRateLimitMax) && options.promptRateLimitMax > 0
    ? options.promptRateLimitMax
    : PROMPT_RATE_LIMIT_MAX;
  const promptRateLimitWindowMs = Number.isFinite(options.promptRateLimitWindowMs) && options.promptRateLimitWindowMs > 0
    ? options.promptRateLimitWindowMs
    : PROMPT_RATE_LIMIT_WINDOW_MS;
  const devicePromptWindows = new Map();

  function checkPromptRateLimit(deviceId) {
    const now = Date.now();
    const cutoff = now - promptRateLimitWindowMs;
    const prev = devicePromptWindows.get(deviceId) || [];
    const recent = prev.filter((ts) => ts > cutoff);
    if (recent.length >= promptRateLimitMax) {
      const retryAfterSec = Math.max(1, Math.ceil((recent[0] + promptRateLimitWindowMs - now) / 1000));
      devicePromptWindows.set(deviceId, recent);
      return { allowed: false, retryAfterSec, remaining: 0 };
    }
    recent.push(now);
    devicePromptWindows.set(deviceId, recent);
    return { allowed: true, retryAfterSec: 0, remaining: Math.max(0, promptRateLimitMax - recent.length) };
  }

  const lanInfo = detectLanIps();
  const lanIp = lanInfo.primaryIp;
  const extraAllowedOrigins = new Set(Array.isArray(options.allowedOrigins) ? options.allowedOrigins : []);

  // SSE connected clients: Map<clientId, { res, deviceId, deviceName, connectedAt }>
  const sseClients = new Map();
  let sseSeq = 0;
  let pollTimer = null;
  let heartbeatTimer = null;
  let lastOverviewSig = "";
  let lastSessionsSig = "";
  let lastSwarmsSig = "";
  let actualPort = requestedPort;
  let tunnel = null;

  function getAllowedOrigin(origin) {
    if (!origin || typeof origin !== "string") return null;
    if (extraAllowedOrigins.has(origin)) return origin;

    try {
      const u = new URL(origin);
      const h = u.hostname.toLowerCase();
      if (u.protocol === "http:" || u.protocol === "https:") {
        if (h === "127.0.0.1" || h === "localhost" || h === "[::1]") return origin;
        if (lanIp && h === lanIp && (!u.port || Number(u.port) === actualPort)) return origin;
      }
      const tunnelUrl = tunnel?.getStatus()?.url;
      if (tunnelUrl) {
        const tu = new URL(tunnelUrl);
        if (u.origin === tu.origin) return origin;
      }
    } catch {
      return null;
    }
    return null;
  }

  function applyCommonHeaders(req, res) {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Permissions-Policy", "camera=(self), microphone=(), geolocation=()");
    res.setHeader("Vary", "Origin, Accept-Encoding");
    const allowedOrigin = getAllowedOrigin(req.headers.origin);
    if (allowedOrigin) {
      res.setHeader("Access-Control-Allow-Origin", allowedOrigin);
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE, OPTIONS");
      res.setHeader(
        "Access-Control-Allow-Headers",
        "Authorization, Content-Type, X-Confirm-Delete, Last-Event-ID, If-None-Match"
      );
      res.setHeader("Access-Control-Expose-Headers", "ETag, X-AGM-Cache");
      res.setHeader("Access-Control-Max-Age", "600");
    }
  }

  // In-memory Stale-While-Revalidate read cache (3s fresh / 15s stale, invalidated on mutations)
  const readCacheTtlMs =
    Number.isFinite(options.cacheTtlMs) && options.cacheTtlMs >= 0
      ? options.cacheTtlMs
      : READ_CACHE_TTL_MS;
  const readCacheStaleMs = Math.max(readCacheTtlMs, READ_CACHE_STALE_MS);
  const readCache = new Map();
  const inFlightReads = new Map();
  const staticAssetCache = new Map();
  let cacheGeneration = 0;

  function invalidateReadCache() {
    cacheGeneration++;
    readCache.clear();
  }

  function refreshCacheEntry(key, loader) {
    if (inFlightReads.has(key)) return inFlightReads.get(key);
    const gen = cacheGeneration;
    const p = Promise.resolve()
      .then(loader)
      .then((payload) => {
        const artifact = makeJsonArtifact(payload);
        if (gen === cacheGeneration && readCacheTtlMs > 0) {
          if (readCache.size >= 64) {
            const oldestKey = readCache.keys().next().value;
            if (oldestKey) readCache.delete(oldestKey);
          }
          readCache.set(key, { artifact, ts: Date.now() });
        }
        return artifact;
      })
      .finally(() => {
        inFlightReads.delete(key);
      });
    inFlightReads.set(key, p);
    return p;
  }

  async function getCachedJson(key, loader, { forceRefresh = false } = {}) {
    if (!forceRefresh && readCacheTtlMs > 0) {
      const entry = readCache.get(key);
      if (entry) {
        const age = Date.now() - entry.ts;
        if (age <= readCacheTtlMs) {
          return { artifact: entry.artifact, cacheStatus: "HIT" };
        }
        if (age <= readCacheStaleMs) {
          // Serve stale immediately while revalidating in background
          refreshCacheEntry(key, loader).catch(() => {});
          return { artifact: entry.artifact, cacheStatus: "STALE" };
        }
      }
    }
    const artifact = await refreshCacheEntry(key, loader);
    return { artifact, cacheStatus: "MISS" };
  }

  function sendJsonArtifact(req, res, statusCode, artifact, { cacheStatus = null, extraHeaders = {} } = {}) {
    applyCommonHeaders(req, res);
    res.setHeader("Cache-Control", "private, no-cache");
    res.setHeader("ETag", artifact.etag);
    if (cacheStatus) res.setHeader("X-AGM-Cache", cacheStatus);
    for (const [k, v] of Object.entries(extraHeaders)) {
      res.setHeader(k, v);
    }
    if (statusCode === 200 && etagMatches(req, artifact.etag)) {
      res.writeHead(304);
      res.end();
      return;
    }
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    if (artifact.gzBuf && acceptsGzip(req)) {
      res.setHeader("Content-Encoding", "gzip");
      res.setHeader("Content-Length", String(artifact.gzBuf.length));
      res.writeHead(statusCode);
      res.end(artifact.gzBuf);
      return;
    }
    res.setHeader("Content-Length", String(artifact.rawBuf.length));
    res.writeHead(statusCode);
    res.end(artifact.rawBuf);
  }

  function sendJson(req, res, statusCode, payload, extraHeaders = {}) {
    applyCommonHeaders(req, res);
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    for (const [k, v] of Object.entries(extraHeaders)) {
      res.setHeader(k, v);
    }
    const rawBuf = Buffer.from(JSON.stringify(payload), "utf8");
    if (rawBuf.length > GZIP_MIN_BYTES && acceptsGzip(req)) {
      const gzBuf = zlib.gzipSync(rawBuf, { level: 6 });
      res.setHeader("Content-Encoding", "gzip");
      res.setHeader("Content-Length", String(gzBuf.length));
      res.writeHead(statusCode);
      res.end(gzBuf);
      return;
    }
    res.setHeader("Content-Length", String(rawBuf.length));
    res.writeHead(statusCode);
    res.end(rawBuf);
  }

  function sendText(req, res, statusCode, text, contentType = "text/plain; charset=utf-8") {
    applyCommonHeaders(req, res);
    res.setHeader("Content-Type", contentType);
    res.writeHead(statusCode);
    res.end(text);
  }

  function broadcastSse(eventName, payload) {
    if (sseClients.size === 0) return;
    const id = ++sseSeq;
    const frame = `id: ${id}\nevent: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const [cid, entry] of sseClients.entries()) {
      try {
        entry.res.write(frame);
      } catch {
        sseClients.delete(cid);
      }
    }
  }

  function disconnectDeviceStreams(deviceId) {
    for (const [cid, entry] of sseClients.entries()) {
      if (entry.deviceId === deviceId) {
        try {
          entry.res.write(`event: alert\ndata: ${JSON.stringify({ title: "Device revoked", severity: "warning" })}\n\n`);
          entry.res.end();
        } catch {
          // already closed
        }
        sseClients.delete(cid);
      }
    }
    if (sseClients.size === 0) stopSseBackgroundLoops();
  }

  async function runSsePollTick() {
    if (sseClients.size === 0) return;
    try {
      const devices = listDevices(dataDir).filter((d) => !d.revoked);
      const alerts = getAlerts(dataDir, 30);
      const overview = await client.getOverview({
        hostName,
        devicesCount: devices.length,
        alertsCount: alerts.length,
        uptimeSec: Math.floor((Date.now() - startedAtMs) / 1000),
      });

      const ovSig = JSON.stringify({
        c: overview.counts,
        ls: overview.lsConnected,
        as: overview.activeSessions.map((s) => `${s.id}:${s.status}:${s.updatedAt}`),
        sw: overview.activeSwarms.map((w) => `${w.id}:${w.lastSeq}:${w.activeCount}`),
      });

      if (ovSig !== lastOverviewSig) {
        lastOverviewSig = ovSig;
        broadcastSse("overview", overview);
      }

      const sessSig = JSON.stringify(
        overview.activeSessions.map((s) => `${s.id}:${s.status}:${s.updatedAt}`)
      );
      if (sessSig !== lastSessionsSig) {
        lastSessionsSig = sessSig;
        broadcastSse("session_update", {
          activeSessions: overview.activeSessions,
          counts: overview.counts,
          updatedAt: overview.updatedAt,
        });
      }

      const swSig = JSON.stringify(
        overview.activeSwarms.map((w) => `${w.id}:${w.status}:${w.lastSeq}:${w.activeCount}`)
      );
      if (swSig !== lastSwarmsSig) {
        lastSwarmsSig = swSig;
        broadcastSse("swarm_update", {
          activeSwarms: overview.activeSwarms,
          updatedAt: overview.updatedAt,
        });
      }
    } catch (err) {
      debugLog(dataDir, "sse", `Poll tick error: ${err.message}`);
    }
  }

  function startSseBackgroundLoops() {
    if (!heartbeatTimer) {
      heartbeatTimer = setInterval(() => {
        for (const [cid, entry] of sseClients.entries()) {
          try {
            entry.res.write(`: heartbeat ${Date.now()}\n\n`);
          } catch {
            sseClients.delete(cid);
          }
        }
        if (sseClients.size === 0) stopSseBackgroundLoops();
      }, SSE_HEARTBEAT_MS);
      heartbeatTimer.unref?.();
    }
    if (!pollTimer) {
      pollTimer = setInterval(runSsePollTick, SSE_POLL_MS);
      pollTimer.unref?.();
    }
  }

  function stopSseBackgroundLoops() {
    if (heartbeatTimer) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  }

  function notify(alertPayload) {
    const record = appendAlert(dataDir, alertPayload || {});
    invalidateReadCache();
    broadcastSse("alert", record);
    return record;
  }

  function writeRuntimeInfo() {
    try {
      writeJsonAtomic(
        path.join(dataDir, "bridge-runtime.json"),
        {
          pid: process.pid,
          port: actualPort,
          host: bindHost,
          lan: bindHost === "0.0.0.0",
          localUrl: `http://127.0.0.1:${actualPort}`,
          lanUrl: lanIp ? `http://${lanIp}:${actualPort}` : null,
          tunnelUrl: tunnel?.getStatus()?.url || null,
          hostName,
          fingerprint,
          startedAt: new Date(startedAtMs).toISOString(),
        },
        0o600
      );
    } catch {
      // non-fatal
    }
  }

  function removeRuntimeInfo() {
    try {
      const rtPath = path.join(dataDir, "bridge-runtime.json");
      if (fs.existsSync(rtPath)) fs.unlinkSync(rtPath);
    } catch {
      // ignore
    }
  }

  function serveStatic(req, res, rawPathname) {
    if (hasUnsafePathSegments(rawPathname)) {
      return sendJson(req, res, 403, { ok: false, error: "Forbidden path" });
    }

    let decoded = "/";
    try {
      decoded = decodeURIComponent(rawPathname);
    } catch {
      return sendJson(req, res, 400, { ok: false, error: "Malformed URL path" });
    }

    const rel = decoded === "/" ? "index.html" : decoded.replace(/^\/+/, "");
    let targetPath;
    try {
      targetPath = assertInsideDir(mobileWebDir, path.join(mobileWebDir, rel));
    } catch {
      return sendJson(req, res, 403, { ok: false, error: "Path escapes static root" });
    }

    // SPA fallback for extensionless client routes
    let fileToServe = targetPath;
    let exists = false;
    try {
      exists = fs.statSync(fileToServe).isFile();
    } catch {
      exists = false;
    }

    if (!exists && !path.extname(rel)) {
      const fallback = path.join(mobileWebDir, "index.html");
      try {
        if (fs.statSync(fallback).isFile()) {
          fileToServe = fallback;
          exists = true;
        }
      } catch {
        exists = false;
      }
    }

    if (!exists) {
      return sendJson(req, res, 404, { ok: false, error: "Not found" });
    }

    const ext = path.extname(fileToServe).toLowerCase();
    const mime = MIME_TYPES[ext] || "application/octet-stream";
    let st;
    try {
      st = fs.statSync(fileToServe);
    } catch {
      return sendJson(req, res, 404, { ok: false, error: "Not found" });
    }
    const etag = `W/"${st.size.toString(16)}-${Math.floor(st.mtimeMs).toString(16)}"`;

    applyCommonHeaders(req, res);
    res.setHeader("ETag", etag);
    if (ext === ".html" || path.basename(fileToServe) === "sw.js") {
      res.setHeader("Cache-Control", "no-cache");
    } else {
      res.setHeader("Cache-Control", "public, max-age=300");
    }

    if (etagMatches(req, etag)) {
      res.writeHead(304);
      res.end();
      return;
    }

    res.setHeader("Content-Type", mime);
    const shouldGzip = COMPRESSIBLE_EXTS.has(ext) && st.size > GZIP_MIN_BYTES && acceptsGzip(req);

    // Fast in-memory buffer+gzip cache for small PWA static assets (<= 2 MB)
    if (st.size <= 2 * 1024 * 1024) {
      const cacheKey = `${fileToServe}:${st.mtimeMs}:${st.size}`;
      let cached = staticAssetCache.get(cacheKey);
      if (!cached) {
        if (staticAssetCache.size >= 32) staticAssetCache.clear();
        const rawBuf = fs.readFileSync(fileToServe);
        const gzBuf =
          COMPRESSIBLE_EXTS.has(ext) && rawBuf.length > GZIP_MIN_BYTES
            ? zlib.gzipSync(rawBuf, { level: 6 })
            : null;
        cached = { rawBuf, gzBuf };
        staticAssetCache.set(cacheKey, cached);
      }
      const outBuf = shouldGzip && cached.gzBuf ? cached.gzBuf : cached.rawBuf;
      if (shouldGzip && cached.gzBuf) res.setHeader("Content-Encoding", "gzip");
      res.setHeader("Content-Length", String(outBuf.length));
      res.writeHead(200);
      res.end(req.method === "HEAD" ? undefined : outBuf);
      return;
    }

    if (shouldGzip) {
      res.setHeader("Content-Encoding", "gzip");
      res.writeHead(200);
      if (req.method === "HEAD") {
        res.end();
        return;
      }
      fs.createReadStream(fileToServe).pipe(zlib.createGzip({ level: 6 })).pipe(res);
      return;
    }

    res.setHeader("Content-Length", String(st.size));
    res.writeHead(200);
    if (req.method === "HEAD") {
      res.end();
      return;
    }
    const stream = fs.createReadStream(fileToServe);
    stream.on("error", () => {
      if (!res.headersSent) res.writeHead(500);
      res.end();
    });
    stream.pipe(res);
  }

  function authenticateRequest(req, urlObj, allowQueryToken = false) {
    const authHeader = req.headers.authorization;
    if (typeof authHeader === "string" && authHeader.trim()) {
      return verifyDeviceToken(authHeader, dataDir);
    }
    if (allowQueryToken) {
      const qTok = urlObj.searchParams.get("token");
      if (qTok) return verifyDeviceToken(qTok, dataDir);
    }
    return null;
  }

  async function handleApi(req, res, urlObj) {
    const method = req.method || "GET";
    const pathname = urlObj.pathname;

    // 1. Public health check
    if (method === "GET" && pathname === "/api/v1/health") {
      const tunStatus = tunnel?.getStatus() || { running: false, url: null };
      return sendJson(req, res, 200, {
        ok: true,
        service: "antigravity-mobile",
        version: SERVICE_VERSION,
        hostName,
        fingerprint,
        lsConfigured: client.getLsConfigured(),
        lsConnected: client.getLastLsReachable() ?? client.getLsConfigured(),
        tunnelActive: Boolean(tunStatus.running && tunStatus.url),
        uptimeSec: Math.floor((Date.now() - startedAtMs) / 1000),
        time: new Date().toISOString(),
      });
    }

    // 2. Public pairing exchange (rate-limited, single-use, constant-time, personal device cap)
    if (method === "POST" && pathname === "/api/v1/pair/exchange") {
      const body = await readJsonBody(req);
      const result = exchangePairingCode({
        code: body.code,
        deviceName: body.deviceName || body.device_name || "Android Device",
        platform: body.platform || "android",
        ip: getClientIp(req),
        maxPairedDevices,
        dataDir,
      });
      const extraHeaders = result.retryAfterSec ? { "Retry-After": String(result.retryAfterSec) } : {};
      if (result.ok) {
        notify({
          title: "New device paired",
          body: `${body.deviceName || "Android Device"} (${body.platform || "android"}) connected.`,
          severity: "success",
          source: "auth",
        });
      }
      return sendJson(req, res, result.status || (result.ok ? 200 : 400), result, extraHeaders);
    }

    // 3. Loopback-only internal notification endpoint for local hooks & MCP server
    if (method === "POST" && pathname === "/api/v1/internal/notify") {
      if (!isLoopbackIp(req.socket?.remoteAddress)) {
        return sendJson(req, res, 403, { ok: false, error: "Internal notify requires loopback origin" });
      }
      const provided = req.headers["x-agm-internal-secret"];
      if (!verifyInternalSecret(typeof provided === "string" ? provided : "", dataDir)) {
        return sendJson(req, res, 401, { ok: false, error: "Invalid internal notify secret" });
      }
      const body = await readJsonBody(req);
      const record = notify({
        title: body.title || "Antigravity Notification",
        body: body.body || "",
        severity: body.severity || "info",
        conversationId: body.conversationId || body.conversation_id || null,
        swarmId: body.swarmId || body.swarm_id || null,
        source: body.source || "hook",
      });
      return sendJson(req, res, 200, { ok: true, alert: record, clientsNotified: sseClients.size });
    }

    // 4. All remaining /api/v1/* endpoints require Bearer device auth
    const isStreamRoute = method === "GET" && pathname === "/api/v1/stream";
    const device = authenticateRequest(req, urlObj, isStreamRoute);
    if (!device) {
      return sendJson(
        req,
        res,
        401,
        { ok: false, error: "Unauthorized. Pair this device or provide a valid Bearer token." },
        { "WWW-Authenticate": 'Bearer realm="antigravity-mobile"' }
      );
    }

    // 5. Real-time SSE stream
    if (isStreamRoute) {
      applyCommonHeaders(req, res);
      res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
      res.setHeader("Cache-Control", "no-cache, no-transform");
      res.setHeader("Connection", "keep-alive");
      res.setHeader("X-Accel-Buffering", "no");
      res.writeHead(200);
      res.write(`retry: 3000\n\n`);

      const clientId = `sse_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      sseClients.set(clientId, {
        res,
        deviceId: device.deviceId,
        deviceName: device.deviceName,
        connectedAt: new Date().toISOString(),
      });
      startSseBackgroundLoops();

      req.on("close", () => {
        sseClients.delete(clientId);
        if (sseClients.size === 0) stopSseBackgroundLoops();
      });

      // Push initial overview immediately so UI paints live state on connect
      try {
        const devices = listDevices(dataDir).filter((d) => !d.revoked);
        const alerts = getAlerts(dataDir, 30);
        const overview = await client.getOverview({
          hostName,
          devicesCount: devices.length,
          alertsCount: alerts.length,
          uptimeSec: Math.floor((Date.now() - startedAtMs) / 1000),
        });
        const id = ++sseSeq;
        res.write(`id: ${id}\nevent: overview\ndata: ${JSON.stringify(overview)}\n\n`);
      } catch (err) {
        debugLog(dataDir, "sse", `Initial overview error: ${err.message}`);
      }
      return;
    }

    // 6. Overview (SWR 3s TTL + Gzip + ETag/304)
    if (method === "GET" && pathname === "/api/v1/overview") {
      const force = urlObj.searchParams.get("refresh") === "true";
      const { artifact, cacheStatus } = await getCachedJson(
        "overview",
        async () => {
          const devices = listDevices(dataDir).filter((d) => !d.revoked);
          const alerts = getAlerts(dataDir, 30);
          return client.getOverview({
            hostName,
            devicesCount: devices.length,
            alertsCount: alerts.length,
            uptimeSec: Math.floor((Date.now() - startedAtMs) / 1000),
          });
        },
        { forceRefresh: force }
      );
      return sendJsonArtifact(req, res, 200, artifact, { cacheStatus });
    }

    // 6b. Available Antigravity Models & Effort Levels (SWR 3s TTL + Gzip + ETag/304)
    if (method === "GET" && pathname === "/api/v1/models") {
      const force = urlObj.searchParams.get("refresh") === "true";
      const { artifact, cacheStatus } = await getCachedJson(
        "models",
        async () => client.listModels(),
        { forceRefresh: force }
      );
      return sendJsonArtifact(req, res, 200, artifact, { cacheStatus });
    }

    // 7. Sessions collection (SWR 3s TTL + Gzip + ETag/304)
    if (method === "GET" && pathname === "/api/v1/sessions") {
      const force = urlObj.searchParams.get("refresh") === "true";
      const cacheKey = `sessions:${urlObj.searchParams.toString()}`;
      const { artifact, cacheStatus } = await getCachedJson(
        cacheKey,
        () =>
          client.listSessions({
            limit: Number(urlObj.searchParams.get("limit")) || 50,
            includeArchived: urlObj.searchParams.get("includeArchived") === "true",
            project: urlObj.searchParams.get("project") || null,
            projectId: urlObj.searchParams.get("projectId") || null,
            workspace: urlObj.searchParams.get("workspace") || null,
            tag: urlObj.searchParams.get("tag") || null,
            q: urlObj.searchParams.get("q") || null,
            status: urlObj.searchParams.get("status") || null,
          }),
        { forceRefresh: force }
      );
      return sendJsonArtifact(req, res, 200, artifact, { cacheStatus });
    }

    if (method === "POST" && pathname === "/api/v1/sessions") {
      const rl = checkPromptRateLimit(device.deviceId);
      if (!rl.allowed) {
        return sendJson(
          req,
          res,
          429,
          {
            ok: false,
            error: `Prompt/session creation rate limit exceeded (${promptRateLimitMax} per ${Math.round(promptRateLimitWindowMs / 60000)} min per device).`,
            retryAfterSec: rl.retryAfterSec,
          },
          { "Retry-After": String(rl.retryAfterSec) }
        );
      }
      const body = await readJsonBody(req);
      const result = await client.createSession({
        title: body.title,
        prompt: body.prompt,
        model: body.model || "gemini-4-neon-high",
        effort: body.effort || null,
        projectId: body.projectId,
        workspacePath: body.workspacePath || body.workspace || null,
        tags: body.tags,
      });
      if (result.ok) {
        invalidateReadCache();
        broadcastSse("session_update", { action: "created", session: result.session });
      }
      return sendJson(req, res, result.status || (result.ok ? 201 : 500), result);
    }

    // 8. Session prompt continuation: POST /api/v1/sessions/:id/prompt
    const promptMatch = /^\/api\/v1\/sessions\/([^/]+)\/prompt$/.exec(pathname);
    if (method === "POST" && promptMatch) {
      const rl = checkPromptRateLimit(device.deviceId);
      if (!rl.allowed) {
        return sendJson(
          req,
          res,
          429,
          {
            ok: false,
            error: `Prompt rate limit exceeded (${promptRateLimitMax} per ${Math.round(promptRateLimitWindowMs / 60000)} min per device).`,
            retryAfterSec: rl.retryAfterSec,
          },
          { "Retry-After": String(rl.retryAfterSec) }
        );
      }
      const sessionId = decodeURIComponent(promptMatch[1]);
      assertSafeId(sessionId, "sessionId");
      const body = await readJsonBody(req);
      const result = await client.sendSessionPrompt(sessionId, {
        prompt: body.prompt || body.text,
        model: body.model || "gemini-4-neon-high",
        effort: body.effort || null,
        workspacePath: body.workspacePath || body.workspace || null,
      });
      if (result.ok) {
        invalidateReadCache();
        broadcastSse("session_update", {
          action: "prompt_sent",
          parentSessionId: sessionId,
          conversationId: result.conversationId,
          activeConversationId: result.activeConversationId,
          session: result.session || null,
          mode: result.mode,
        });
      }
      return sendJson(req, res, result.status || (result.ok ? 201 : 400), result);
    }

    // 8b. Session workspace file-by-file git diff: GET /api/v1/sessions/:id/diff
    const sessDiffMatch = /^\/api\/v1\/sessions\/([^/]+)\/diff$/.exec(pathname);
    if (method === "GET" && sessDiffMatch) {
      const sessionId = decodeURIComponent(sessDiffMatch[1]);
      assertSafeId(sessionId, "sessionId");
      const relFile = urlObj.searchParams.get("file") || null;
      const result = await client.getSessionDiff(sessionId, { file: relFile });
      if (result.ok) {
        return sendJsonArtifact(req, res, 200, makeJsonArtifact(result));
      }
      return sendJson(req, res, result.status || 404, result);
    }

    // 9. Single session: GET / PATCH / DELETE /api/v1/sessions/:id
    const sessMatch = /^\/api\/v1\/sessions\/([^/]+)$/.exec(pathname);
    if (sessMatch) {
      const sessionId = decodeURIComponent(sessMatch[1]);
      assertSafeId(sessionId, "sessionId");

      if (method === "GET") {
        const maxEvents = Number(urlObj.searchParams.get("maxEvents")) || 40;
        const beforeRaw = urlObj.searchParams.get("before");
        const before = beforeRaw !== null && beforeRaw !== "" ? Number(beforeRaw) : null;
        const result = await client.getSessionDetail(sessionId, { maxEvents, before });
        if (result.ok) {
          return sendJsonArtifact(req, res, 200, makeJsonArtifact(result));
        }
        return sendJson(req, res, result.status || 404, result);
      }

      if (method === "PATCH") {
        const body = await readJsonBody(req);
        const result = await client.updateSession(sessionId, body);
        if (result.ok) {
          invalidateReadCache();
          broadcastSse("session_update", { action: "updated", session: result.session });
        }
        return sendJson(req, res, result.status || (result.ok ? 200 : 400), result);
      }

      if (method === "DELETE") {
        const confirm = String(req.headers["x-confirm-delete"] || "").toLowerCase();
        if (confirm !== "true") {
          return sendJson(req, res, 400, {
            ok: false,
            error: "Permanent deletion requires header 'X-Confirm-Delete: true'.",
          });
        }
        const result = await client.deleteSession(sessionId);
        if (result.ok) {
          invalidateReadCache();
          broadcastSse("session_update", { action: "deleted", id: sessionId });
        }
        return sendJson(req, res, result.status || (result.ok ? 200 : 500), result);
      }
    }

    // 10. Swarms (SWR 3s TTL + Gzip + ETag/304)
    if (method === "GET" && pathname === "/api/v1/swarms") {
      const limit = Number(urlObj.searchParams.get("limit")) || 30;
      const force = urlObj.searchParams.get("refresh") === "true";
      const { artifact, cacheStatus } = await getCachedJson(
        `swarms:${limit}`,
        () => client.listSwarms({ limit }),
        { forceRefresh: force }
      );
      return sendJsonArtifact(req, res, 200, artifact, { cacheStatus });
    }

    const swarmMsgMatch = /^\/api\/v1\/swarms\/([^/]+)\/message$/.exec(pathname);
    if (method === "POST" && swarmMsgMatch) {
      const rl = checkPromptRateLimit(device.deviceId);
      if (!rl.allowed) {
        return sendJson(
          req,
          res,
          429,
          {
            ok: false,
            error: `Prompt/message rate limit exceeded (${promptRateLimitMax} per ${Math.round(promptRateLimitWindowMs / 60000)} min per device).`,
            retryAfterSec: rl.retryAfterSec,
          },
          { "Retry-After": String(rl.retryAfterSec) }
        );
      }
      const swarmId = decodeURIComponent(swarmMsgMatch[1]);
      assertSafeId(swarmId, "swarmId");
      const body = await readJsonBody(req);
      const result = await client.postSwarmMessage(swarmId, {
        text: body.text || body.message,
        target: body.target || "coordinator",
        sender: device.deviceName || "mobile-user",
        dispatchConversation: body.dispatchConversation !== false,
      });
      if (result.ok) {
        invalidateReadCache();
        broadcastSse("swarm_update", {
          action: "mobile_message",
          swarmId,
          message: result.message,
        });
      }
      return sendJson(req, res, result.status || (result.ok ? 201 : 400), result);
    }

    const swarmMatch = /^\/api\/v1\/swarms\/([^/]+)$/.exec(pathname);
    if (method === "GET" && swarmMatch) {
      const swarmId = decodeURIComponent(swarmMatch[1]);
      assertSafeId(swarmId, "swarmId");
      const since = Number(urlObj.searchParams.get("since")) || 0;
      const limit = Number(urlObj.searchParams.get("limit")) || 120;
      const result = client.getSwarmDetail(swarmId, { since, limit });
      if (result.ok) {
        return sendJsonArtifact(req, res, 200, makeJsonArtifact(result));
      }
      return sendJson(req, res, result.status || 404, result);
    }

    // 11. Projects, Workspace Diffs & Agents (SWR 3s TTL + Gzip + ETag/304)
    if (method === "GET" && pathname === "/api/v1/projects/diff") {
      const projectQuery = urlObj.searchParams.get("project") || "";
      const relFile = urlObj.searchParams.get("file") || null;
      if (!projectQuery.trim()) {
        return sendJson(req, res, 400, { ok: false, error: "Query parameter 'project' is required" });
      }
      const result = await client.getProjectDiff(projectQuery, { file: relFile });
      if (result.ok) {
        return sendJsonArtifact(req, res, 200, makeJsonArtifact(result));
      }
      return sendJson(req, res, result.status || 404, result);
    }

    if (method === "GET" && pathname === "/api/v1/projects") {
      const force = urlObj.searchParams.get("refresh") === "true";
      const { artifact, cacheStatus } = await getCachedJson(
        "projects",
        () => client.listProjects({ forceRefresh: force }),
        { forceRefresh: force }
      );
      return sendJsonArtifact(req, res, 200, artifact, { cacheStatus });
    }

    if (method === "GET" && pathname === "/api/v1/agents") {
      const force = urlObj.searchParams.get("refresh") === "true";
      const { artifact, cacheStatus } = await getCachedJson(
        "agents",
        () => client.listAgents(),
        { forceRefresh: force }
      );
      return sendJsonArtifact(req, res, 200, artifact, { cacheStatus });
    }

    // 12. Plugins & MCP (SWR 3s TTL + Gzip + ETag/304)
    if (method === "GET" && pathname === "/api/v1/plugins") {
      const force = urlObj.searchParams.get("refresh") === "true";
      const { artifact, cacheStatus } = await getCachedJson(
        "plugins",
        () => client.listPlugins(),
        { forceRefresh: force }
      );
      return sendJsonArtifact(req, res, 200, artifact, { cacheStatus });
    }

    if (method === "GET" && pathname === "/api/v1/mcp") {
      const force = urlObj.searchParams.get("refresh") === "true";
      const { artifact, cacheStatus } = await getCachedJson(
        "mcp",
        () => client.listMcpServers(),
        { forceRefresh: force }
      );
      return sendJsonArtifact(req, res, 200, artifact, { cacheStatus });
    }

    if (method === "POST" && pathname === "/api/v1/mcp/refresh") {
      const body = await readJsonBody(req);
      const result = await client.refreshMcpServers(body.serverName || "");
      invalidateReadCache();
      return sendJson(req, res, result.status || (result.ok ? 200 : 503), result);
    }

    // 13. Paired Devices
    if (method === "GET" && pathname === "/api/v1/devices") {
      const all = listDevices(dataDir);
      return sendJson(req, res, 200, {
        devices: all,
        currentDeviceId: device.deviceId,
        activeCount: all.filter((d) => !d.revoked).length,
        maxPairedDevices,
      });
    }

    const devMatch = /^\/api\/v1\/devices\/([^/]+)$/.exec(pathname);
    if (method === "DELETE" && devMatch) {
      const targetDeviceId = decodeURIComponent(devMatch[1]);
      assertSafeId(targetDeviceId, "deviceId");
      const result = revokeDevice(targetDeviceId, dataDir);
      if (result.ok) {
        invalidateReadCache();
        disconnectDeviceStreams(targetDeviceId);
        return sendJson(req, res, 200, { ok: true, revoked: true, deviceId: targetDeviceId });
      }
      return sendJson(req, res, 404, { ok: false, error: result.error });
    }

    // 14. Alerts
    if (method === "GET" && pathname === "/api/v1/alerts") {
      const limit = Math.max(1, Math.min(200, Number(urlObj.searchParams.get("limit")) || 60));
      const alerts = getAlerts(dataDir, limit);
      return sendJson(req, res, 200, { alerts, total: alerts.length });
    }

    return sendJson(req, res, 404, { ok: false, error: `Unknown API endpoint: ${method} ${pathname}` });
  }

  const server = http.createServer(async (req, res) => {
    try {
      const rawUrl = req.url || "/";
      const rawPathOnly = rawUrl.split("?")[0].split("#")[0];
      if (hasUnsafePathSegments(rawPathOnly)) {
        return sendJson(req, res, 403, { ok: false, error: "Forbidden path" });
      }
      const urlObj = new URL(rawUrl, `http://${req.headers.host || "127.0.0.1"}`);

      if (req.method === "OPTIONS") {
        applyCommonHeaders(req, res);
        res.writeHead(204);
        res.end();
        return;
      }

      if (urlObj.pathname.startsWith("/api/")) {
        await handleApi(req, res, urlObj);
        return;
      }

      if (req.method !== "GET" && req.method !== "HEAD") {
        return sendJson(req, res, 405, { ok: false, error: "Method not allowed" });
      }

      serveStatic(req, res, rawPathOnly);
    } catch (err) {
      const status = err?.statusCode || (String(err?.message || "").startsWith("Invalid ") ? 400 : 500);
      debugLog(dataDir, "http", `Request error (${status}): ${err?.message || err}`);
      if (!res.headersSent) {
        sendJson(req, res, status, {
          ok: false,
          error: status >= 500 ? "Internal server error" : err.message,
        });
      } else {
        try {
          res.end();
        } catch {
          // ignore
        }
      }
    }
  });

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(requestedPort, bindHost, () => {
      server.removeListener("error", reject);
      resolve();
    });
  });

  const addr = server.address();
  actualPort = typeof addr === "object" && addr ? addr.port : requestedPort;
  const localUrl = `http://127.0.0.1:${actualPort}`;
  const lanUrl = lanIp ? `http://${lanIp}:${actualPort}` : null;

  tunnel = createTunnelManager({
    port: actualPort,
    dataDir,
    onStatusChange: () => writeRuntimeInfo(),
  });

  if (options.tunnel) {
    await tunnel.start({ targetPort: actualPort });
  }

  writeRuntimeInfo();
  debugLog(dataDir, "http", `Bridge server listening on ${bindHost}:${actualPort} (lan=${lanIp || "none"})`);

  function createPairing({ mode = "auto", ttlMs } = {}) {
    const tunUrl = tunnel.getStatus().url;
    let baseUrl = localUrl;
    if (mode === "tunnel" && tunUrl) baseUrl = tunUrl;
    else if (mode === "lan" && lanUrl) baseUrl = lanUrl;
    else if (mode === "local") baseUrl = localUrl;
    else baseUrl = tunUrl || (bindHost === "0.0.0.0" && lanUrl ? lanUrl : localUrl);

    const session = createPairingSession({
      baseUrl,
      tunnelUrl: mode === "local" || mode === "lan" ? null : tunUrl,
      lanUrl,
      hostName,
      ttlMs,
      dataDir,
    });
    const matrix = encodeQrMatrix(session.webUrl);
    const qrSvg = renderQrSvg(matrix, { margin: 4, moduleSize: 6 });
    const qrAscii = renderQrAscii(matrix, { margin: 2 });
    const deepLinkQrSvg = renderQrSvg(session.deepLinkUrl, { margin: 4, moduleSize: 6 });

    return {
      ...session,
      mode: tunUrl && baseUrl === tunUrl ? "tunnel" : lanUrl && baseUrl === lanUrl ? "lan" : "local",
      qrVersion: matrix.version,
      qrSize: matrix.size,
      qrSvg,
      qrAscii,
      deepLinkQrSvg,
    };
  }

  function getStatus() {
    const devices = listDevices(dataDir);
    const activeDevices = devices.filter((d) => !d.revoked);
    return {
      running: true,
      port: actualPort,
      host: bindHost,
      lanEnabled: bindHost === "0.0.0.0",
      lanIp,
      lanInterfaces: lanInfo.interfaces,
      localUrl,
      lanUrl,
      tunnel: tunnel.getStatus(),
      hostName,
      fingerprint,
      lsConfigured: client.getLsConfigured(),
      lsConnected: client.getLastLsReachable() ?? client.getLsConfigured(),
      pairedDevicesCount: activeDevices.length,
      maxPairedDevices,
      totalDevicesCount: devices.length,
      promptRateLimit: { max: promptRateLimitMax, windowSec: Math.round(promptRateLimitWindowMs / 1000) },
      activeSseClients: sseClients.size,
      uptimeSec: Math.floor((Date.now() - startedAtMs) / 1000),
      startedAt: new Date(startedAtMs).toISOString(),
    };
  }

  async function close() {
    stopSseBackgroundLoops();
    for (const entry of sseClients.values()) {
      try {
        entry.res.end();
      } catch {
        // ignore
      }
    }
    sseClients.clear();
    if (tunnel) await tunnel.destroy();
    removeRuntimeInfo();
    await new Promise((resolve) => server.close(() => resolve()));
    debugLog(dataDir, "http", "Bridge server closed");
  }

  return {
    server,
    port: actualPort,
    host: bindHost,
    lanIp,
    localUrl,
    lanUrl,
    dataDir,
    hostName,
    fingerprint,
    internalSecret,
    client,
    tunnel,
    createPairing,
    notify,
    broadcast: broadcastSse,
    getStatus,
    listDevices: () => listDevices(dataDir),
    revokeDevice: (deviceId) => {
      const r = revokeDevice(deviceId, dataDir);
      if (r.ok) {
        invalidateReadCache();
        disconnectDeviceStreams(deviceId);
      }
      return r;
    },
    invalidateReadCache,
    close,
  };
}

export function parseBridgeCliArgs(argv = process.argv.slice(2)) {
  const opts = { port: undefined, host: undefined, lan: false, tunnel: false, dataDir: undefined, printQr: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--lan") opts.lan = true;
    else if (arg === "--tunnel") opts.tunnel = true;
    else if (arg === "--print-qr" || arg === "--qr") opts.printQr = true;
    else if (arg.startsWith("--port=")) opts.port = Number(arg.slice("--port=".length));
    else if (arg === "--port" && argv[i + 1]) opts.port = Number(argv[++i]);
    else if (arg.startsWith("--host=")) opts.host = arg.slice("--host=".length);
    else if (arg === "--host" && argv[i + 1]) opts.host = argv[++i];
    else if (arg.startsWith("--data-dir=")) opts.dataDir = arg.slice("--data-dir=".length);
    else if (arg === "--data-dir" && argv[i + 1]) opts.dataDir = argv[++i];
  }
  return opts;
}

// Standalone daemon entrypoint
const isMain = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isMain) {
  const cliOpts = parseBridgeCliArgs(process.argv.slice(2));
  startBridgeServer(cliOpts)
    .then((bridge) => {
      const st = bridge.getStatus();
      console.log(`Antigravity Mobile Bridge listening on ${st.host}:${st.port}`);
      console.log(`  Local:  ${st.localUrl}`);
      if (st.lanUrl && st.lanEnabled) console.log(`  LAN:    ${st.lanUrl}`);
      if (st.tunnel.url) console.log(`  Tunnel: ${st.tunnel.url}`);
      console.log(`  Host:   ${st.hostName} (fp: ${st.fingerprint})`);

      if (cliOpts.printQr) {
        const pair = bridge.createPairing();
        console.log(`\nPairing Code: ${pair.code} (expires ${pair.expiresAt})`);
        console.log(`PWA URL:      ${pair.webUrl}`);
        console.log(`Deep Link:    ${pair.deepLinkUrl}\n`);
        console.log(pair.qrAscii);
      }

      const shutdown = async () => {
        await bridge.close();
        process.exit(0);
      };
      process.once("SIGINT", shutdown);
      process.once("SIGTERM", shutdown);
    })
    .catch((err) => {
      console.error(`Failed to start Antigravity Mobile Bridge: ${err.message}`);
      process.exit(1);
    });
}
