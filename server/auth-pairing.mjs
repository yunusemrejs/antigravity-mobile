/**
 * Cryptographically secure QR pairing & Bearer device authentication.
 *
 * Security properties:
 * - 8-char Crockford Base32 pairing code (XXXX-XXXX, 40 bits entropy), 5-min TTL, single-use
 * - Rate-limited per IP (max 8 attempts / 5 min)
 * - Constant-time SHA-256 hash comparison across all entries
 * - 256-bit random Bearer device tokens stored ONLY as SHA-256 hashes on disk (0o600)
 * - Loopback internal notify secret verified in constant time
 *
 * Zero runtime dependencies — Node.js >=18 built-ins only.
 */

import crypto from "node:crypto";
import path from "node:path";
import os from "node:os";
import {
  getDataDir,
  assertSafeId,
  readJsonSafe,
  writeJsonAtomic,
  getServerConfig,
  debugLog,
} from "./store.mjs";

const CROCKFORD_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const DEFAULT_TTL_MS = 5 * 60 * 1000;
const RATE_LIMIT_WINDOW_MS = 5 * 60 * 1000;
const RATE_LIMIT_MAX_ATTEMPTS = 8;
const LAST_SEEN_THROTTLE_MS = 30 * 1000;

export const MAX_PAIRED_DEVICES = 3;
export const HARD_MAX_PAIRED_DEVICES = 5;

export function getMaxPairedDevices(override) {
  const raw =
    override !== undefined && override !== null
      ? Number(override)
      : process.env.AGM_MAX_DEVICES
        ? Number(process.env.AGM_MAX_DEVICES)
        : MAX_PAIRED_DEVICES;
  if (!Number.isFinite(raw) || raw < 1) return MAX_PAIRED_DEVICES;
  return Math.min(HARD_MAX_PAIRED_DEVICES, Math.max(1, Math.floor(raw)));
}

// Map<`${dataDir}::${ip}`, number[]>
const attemptWindows = new Map();

function sha256Buf(value) {
  return crypto.createHash("sha256").update(String(value), "utf8").digest();
}

function sha256Hex(value) {
  return sha256Buf(value).toString("hex");
}

function constantTimeHexEqual(hexA, hexB) {
  if (typeof hexA !== "string" || typeof hexB !== "string") return false;
  if (hexA.length !== hexB.length || hexA.length === 0) return false;
  try {
    const a = Buffer.from(hexA, "hex");
    const b = Buffer.from(hexB, "hex");
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export function normalizePairingCode(raw) {
  if (typeof raw !== "string") return null;
  const cleaned = raw
    .toUpperCase()
    .replace(/[\s_-]+/g, "")
    .replace(/O/g, "0")
    .replace(/[IL]/g, "1");
  if (cleaned.length !== 8) return null;
  for (let i = 0; i < cleaned.length; i++) {
    if (!CROCKFORD_ALPHABET.includes(cleaned[i])) return null;
  }
  return cleaned;
}

export function formatPairingCode(raw8) {
  return `${raw8.slice(0, 4)}-${raw8.slice(4, 8)}`;
}

function generatePairingCode() {
  const bytes = crypto.randomBytes(8);
  let raw = "";
  for (let i = 0; i < 8; i++) {
    // 256 is an exact multiple of 32 -> zero modulo bias
    raw += CROCKFORD_ALPHABET[bytes[i] & 31];
  }
  return { raw, formatted: formatPairingCode(raw) };
}

function maskIp(ip) {
  const s = String(ip || "unknown").replace(/^::ffff:/, "");
  if (s.includes(".")) {
    const parts = s.split(".");
    if (parts.length === 4) return `${parts[0]}.${parts[1]}.x.${parts[3]}`;
  }
  return s.slice(0, 24);
}

function pairingsPath(dir) {
  return path.join(dir, "pairings.json");
}

function devicesPath(dir) {
  return path.join(dir, "devices.json");
}

function loadPairings(dir) {
  const doc = readJsonSafe(pairingsPath(dir), null);
  if (!doc || !Array.isArray(doc.sessions)) return { schema: 1, sessions: [] };
  return doc;
}

function savePairings(dir, doc) {
  writeJsonAtomic(pairingsPath(dir), doc, 0o600);
}

function loadDevices(dir) {
  const doc = readJsonSafe(devicesPath(dir), null);
  if (!doc || !Array.isArray(doc.devices)) return { schema: 1, devices: [] };
  return doc;
}

function saveDevices(dir, doc) {
  writeJsonAtomic(devicesPath(dir), doc, 0o600);
}

function sanitizeDevice(rec) {
  return {
    deviceId: rec.deviceId,
    deviceName: rec.deviceName,
    platform: rec.platform,
    pairedAt: rec.pairedAt,
    lastSeenAt: rec.lastSeenAt || rec.pairedAt,
    revoked: Boolean(rec.revoked),
    revokedAt: rec.revokedAt || null,
    ipMasked: rec.ipMasked || null,
  };
}

export function getServerFingerprint(dataDir) {
  const dir = getDataDir(dataDir);
  const cfg = getServerConfig(dir);
  return sha256Hex(cfg.serverSecret).slice(0, 16);
}

export function getInternalSecret(dataDir) {
  const dir = getDataDir(dataDir);
  const cfg = getServerConfig(dir);
  return cfg.internalNotifySecret;
}

export function verifyInternalSecret(provided, dataDir) {
  if (typeof provided !== "string" || provided.length < 16) return false;
  const expected = getInternalSecret(dataDir);
  const a = sha256Buf(provided);
  const b = sha256Buf(expected);
  return crypto.timingSafeEqual(a, b);
}

export function resetRateLimiter(dataDir) {
  if (!dataDir) {
    attemptWindows.clear();
    return;
  }
  const prefix = `${getDataDir(dataDir)}::`;
  for (const key of attemptWindows.keys()) {
    if (key.startsWith(prefix)) attemptWindows.delete(key);
  }
}

function checkAndRecordAttempt(dir, ip, nowMs) {
  const key = `${dir}::${String(ip || "unknown").replace(/^::ffff:/, "")}`;
  const cutoff = nowMs - RATE_LIMIT_WINDOW_MS;
  const prev = attemptWindows.get(key) || [];
  const recent = prev.filter((ts) => ts > cutoff);

  if (recent.length >= RATE_LIMIT_MAX_ATTEMPTS) {
    const oldest = recent[0];
    const retryAfterSec = Math.max(1, Math.ceil((oldest + RATE_LIMIT_WINDOW_MS - nowMs) / 1000));
    attemptWindows.set(key, recent);
    return { allowed: false, retryAfterSec, remaining: 0 };
  }

  recent.push(nowMs);
  attemptWindows.set(key, recent);
  return {
    allowed: true,
    retryAfterSec: 0,
    remaining: Math.max(0, RATE_LIMIT_MAX_ATTEMPTS - recent.length),
  };
}

/**
 * Creates a single-use, 5-minute TTL pairing session and builds both
 * the HTTPS PWA hash URI and the `agmobile://` native Android deep-link URI.
 */
export function createPairingSession({
  baseUrl,
  tunnelUrl,
  lanUrl,
  hostName,
  ttlMs = DEFAULT_TTL_MS,
  dataDir,
} = {}) {
  const dir = getDataDir(dataDir);
  const cfg = getServerConfig(dir);
  const fp = sha256Hex(cfg.serverSecret).slice(0, 16);
  const host = String(hostName || cfg.hostName || os.hostname())
    .replace(/\.local$/i, "")
    .trim()
    .slice(0, 32) || "Antigravity";

  const primaryBase = String(tunnelUrl || baseUrl || lanUrl || "http://127.0.0.1:18765")
    .trim()
    .replace(/\/+$/, "");

  const { raw, formatted } = generatePairingCode();
  const nowMs = Date.now();
  const effectiveTtl = Number.isFinite(ttlMs) && ttlMs > 0 ? ttlMs : DEFAULT_TTL_MS;
  const expiresAtMs = nowMs + effectiveTtl;
  const createdAt = new Date(nowMs).toISOString();
  const expiresAt = new Date(expiresAtMs).toISOString();
  const sessionId = `pair_${crypto.randomBytes(6).toString("hex")}`;

  const doc = loadPairings(dir);
  // Prune sessions expired >1 hour ago to keep file compact while keeping recent expired codes inspectable
  const pruneCutoff = nowMs - 60 * 60 * 1000;
  doc.sessions = doc.sessions.filter((s) => (s.expiresAtMs || 0) > pruneCutoff).slice(-25);
  doc.sessions.push({
    id: sessionId,
    codeHash: sha256Hex(raw),
    createdAt,
    expiresAt,
    expiresAtMs,
    used: false,
    usedAt: null,
  });
  savePairings(dir, doc);

  const encHost = encodeURIComponent(host);
  const buildWebUrl = (u) =>
    `${String(u).replace(/\/+$/, "")}/#pair=${formatted}&v=1&fp=${fp}&name=${encHost}`;
  const buildDeepLink = (u) =>
    `agmobile://pair?url=${encodeURIComponent(String(u).replace(/\/+$/, ""))}&code=${formatted}&v=1&fp=${fp}&name=${encHost}`;

  const webUrl = buildWebUrl(primaryBase);
  const deepLinkUrl = buildDeepLink(primaryBase);

  debugLog(dir, "auth", `Created pairing session ${sessionId} (ttl=${Math.round(effectiveTtl / 1000)}s)`);

  return {
    id: sessionId,
    code: formatted,
    rawCode: raw,
    fingerprint: fp,
    hostName: host,
    baseUrl: primaryBase,
    webUrl,
    deepLinkUrl,
    lanWebUrl: lanUrl ? buildWebUrl(lanUrl) : null,
    tunnelWebUrl: tunnelUrl ? buildWebUrl(tunnelUrl) : null,
    createdAt,
    expiresAt,
    expiresAtMs,
    ttlSec: Math.round(effectiveTtl / 1000),
  };
}

/**
 * Exchanges a single-use pairing code for a 256-bit Bearer device token.
 * Rate-limited to 8 attempts per 5 minutes per IP.
 */
export function exchangePairingCode({
  code,
  deviceName = "Android Device",
  platform = "android",
  ip = "127.0.0.1",
  maxPairedDevices,
  dataDir,
} = {}) {
  const dir = getDataDir(dataDir);
  const nowMs = Date.now();
  const limit = checkAndRecordAttempt(dir, ip, nowMs);
  if (!limit.allowed) {
    debugLog(dir, "auth", `Pairing rate limit hit from ${maskIp(ip)}`);
    return {
      ok: false,
      status: 429,
      error: "Too many pairing attempts. Please wait and try again.",
      retryAfterSec: limit.retryAfterSec,
    };
  }

  const normalized = normalizePairingCode(code);
  if (!normalized) {
    return {
      ok: false,
      status: 400,
      error: "Invalid pairing code format. Expected 8-character Crockford Base32 (XXXX-XXXX).",
    };
  }

  const candidateHash = sha256Hex(normalized);
  const doc = loadPairings(dir);

  // Constant-time scan across all stored pairing entries (no early exit)
  let matchedIdx = -1;
  for (let i = 0; i < doc.sessions.length; i++) {
    const match = constantTimeHexEqual(candidateHash, doc.sessions[i].codeHash);
    if (match && matchedIdx === -1) {
      matchedIdx = i;
    }
  }

  if (matchedIdx === -1) {
    debugLog(dir, "auth", `Invalid pairing code attempt from ${maskIp(ip)}`);
    return {
      ok: false,
      status: 401,
      error: "Invalid or expired pairing code.",
    };
  }

  const matched = doc.sessions[matchedIdx];
  if (matched.used) {
    debugLog(dir, "auth", `Rejected replayed pairing code ${matched.id} from ${maskIp(ip)}`);
    return {
      ok: false,
      status: 401,
      error: "Pairing code has already been used.",
    };
  }

  if (nowMs > Number(matched.expiresAtMs || 0)) {
    debugLog(dir, "auth", `Rejected expired pairing code ${matched.id} from ${maskIp(ip)}`);
    return {
      ok: false,
      status: 401,
      error: "Pairing code has expired. Generate a new QR code on desktop.",
    };
  }

  // Personal single-user companion cap: reject pairing when active device limit is reached
  const maxDevices = getMaxPairedDevices(maxPairedDevices);
  const devDoc = loadDevices(dir);
  const activeCount = devDoc.devices.filter((d) => !d.revoked).length;
  if (activeCount >= maxDevices) {
    debugLog(dir, "auth", `Rejected pairing: active device limit (${maxDevices}) reached`);
    return {
      ok: false,
      status: 403,
      code: "DEVICE_LIMIT_REACHED",
      maxDevices,
      activeDevices: activeCount,
      error: `Personal companion limit reached (${activeCount}/${maxDevices} active devices). Revoke an older device before pairing a new one.`,
    };
  }

  // Mark pairing code as consumed atomically BEFORE issuing device token
  const nowIso = new Date(nowMs).toISOString();
  matched.used = true;
  matched.usedAt = nowIso;
  savePairings(dir, doc);

  const cfg = getServerConfig(dir);
  const fp = sha256Hex(cfg.serverSecret).slice(0, 16);
  const deviceId = `dev_${crypto.randomBytes(8).toString("hex")}`;
  const token = `agm_${crypto.randomBytes(32).toString("base64url")}`;
  const tokenHash = sha256Hex(token);

  const safeName = String(deviceName || "Android Device").trim().slice(0, 64) || "Android Device";
  const safePlatform = String(platform || "android").trim().slice(0, 32) || "android";

  devDoc.devices.push({
    deviceId,
    deviceName: safeName,
    platform: safePlatform,
    tokenHash,
    pairedAt: nowIso,
    lastSeenAt: nowIso,
    lastSeenMs: nowMs,
    revoked: false,
    revokedAt: null,
    ipMasked: maskIp(ip),
  });
  saveDevices(dir, devDoc);

  debugLog(dir, "auth", `Paired ${deviceId} (${safePlatform}) from ${maskIp(ip)}`);

  return {
    ok: true,
    status: 200,
    deviceId,
    token,
    hostName: cfg.hostName,
    fingerprint: fp,
    pairedAt: nowIso,
  };
}

/**
 * Verifies a Bearer header or raw device token against hashed device tokens on disk.
 * Returns sanitized device metadata or `null` if invalid/revoked.
 */
export function verifyDeviceToken(bearerOrToken, dataDir) {
  if (typeof bearerOrToken !== "string" || bearerOrToken.length === 0) return null;
  const raw = bearerOrToken.replace(/^Bearer\s+/i, "").trim();
  if (raw.length < 20) return null;

  const dir = getDataDir(dataDir);
  const candidateHash = sha256Hex(raw);
  const devDoc = loadDevices(dir);

  let matchedIdx = -1;
  for (let i = 0; i < devDoc.devices.length; i++) {
    const ok = constantTimeHexEqual(candidateHash, devDoc.devices[i].tokenHash);
    if (ok && matchedIdx === -1) {
      matchedIdx = i;
    }
  }

  if (matchedIdx === -1) return null;
  const rec = devDoc.devices[matchedIdx];
  if (rec.revoked) return null;

  const nowMs = Date.now();
  if (!rec.lastSeenMs || nowMs - rec.lastSeenMs >= LAST_SEEN_THROTTLE_MS) {
    rec.lastSeenMs = nowMs;
    rec.lastSeenAt = new Date(nowMs).toISOString();
    try {
      saveDevices(dir, devDoc);
    } catch {
      // non-fatal on concurrent write
    }
  }

  return sanitizeDevice(rec);
}

/**
 * Lists all paired devices (sanitized — never returns token hashes).
 */
export function listDevices(dataDir) {
  const dir = getDataDir(dataDir);
  const devDoc = loadDevices(dir);
  return devDoc.devices.map(sanitizeDevice);
}

/**
 * Revokes a paired device by ID so its Bearer token is immediately rejected.
 */
export function revokeDevice(deviceId, dataDir) {
  assertSafeId(deviceId, "deviceId");
  const dir = getDataDir(dataDir);
  const devDoc = loadDevices(dir);
  const rec = devDoc.devices.find((d) => d.deviceId === deviceId);
  if (!rec) {
    return { ok: false, error: "Device not found" };
  }
  const nowIso = new Date().toISOString();
  rec.revoked = true;
  rec.revokedAt = nowIso;
  saveDevices(dir, devDoc);
  debugLog(dir, "auth", `Revoked device ${deviceId}`);
  return { ok: true, deviceId, revokedAt: nowIso };
}
