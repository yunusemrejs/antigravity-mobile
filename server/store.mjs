/**
 * Atomic JSON / NDJSON persistence, strict ID & path containment guards,
 * and secret-redacting debug logger for Antigravity Mobile.
 *
 * Zero runtime dependencies — Node.js >=18 built-ins only.
 */

import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";

const SAFE_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/;
const IP_HOSTNAME_RE = /^(?:\d{1,3}\.){3}\d{1,3}$|^[0-9a-f:]+$/i;

/**
 * Resolves a human-friendly machine name instead of a DHCP reverse-DNS LAN IP
 * (macOS `os.hostname()` frequently returns `192.168.x.x` on Wi-Fi, which misleads
 * Cloudflare Tunnel clients into displaying a local LAN IP as the connected host).
 */
export function resolveCleanHostName() {
  const clean = (val) => String(val || "").trim().replace(/\.local$/i, "");
  const isUsable = (val) => Boolean(val && !IP_HOSTNAME_RE.test(val) && !/^localhost$/i.test(val));

  if (process.platform === "darwin") {
    for (const key of ["ComputerName", "LocalHostName"]) {
      try {
        const out = clean(
          execFileSync("/usr/sbin/scutil", ["--get", key], {
            encoding: "utf8",
            timeout: 600,
            stdio: ["ignore", "pipe", "ignore"],
          })
        );
        if (isUsable(out)) return out.slice(0, 48);
      } catch {
        // fall through
      }
    }
  }

  const raw = clean(os.hostname());
  if (isUsable(raw)) return raw.slice(0, 48);
  return "Antigravity Host";
}
const MAX_NDJSON_BYTES = 512 * 1024;
const MAX_LOG_BYTES = 256 * 1024;

export function getDataDir(explicitDir) {
  if (explicitDir) return path.resolve(explicitDir);
  if (process.env.AGM_DATA_DIR) return path.resolve(process.env.AGM_DATA_DIR);
  if (process.env.PLUGIN_DATA) return path.resolve(process.env.PLUGIN_DATA);
  // Align CLI + hooks with Antigravity's persistent plugin_data dir when installed as a plugin
  const pluginDataDir = path.join(
    os.homedir(),
    ".gemini",
    "antigravity",
    "plugin_data",
    "antigravity-mobile"
  );
  try {
    if (fs.existsSync(pluginDataDir)) return pluginDataDir;
  } catch {
    // fall through
  }
  return path.join(os.homedir(), ".antigravity-mobile");
}

export function ensureDir(dir, mode = 0o700) {
  fs.mkdirSync(dir, { recursive: true, mode });
  return dir;
}

export function assertSafeId(id, label = "id") {
  if (
    typeof id !== "string" ||
    !SAFE_ID_RE.test(id) ||
    id.includes("..") ||
    id.includes("/") ||
    id.includes("\\")
  ) {
    throw new Error(`Invalid ${label}: must match ${SAFE_ID_RE}`);
  }
  return id;
}

export function assertInsideDir(baseDir, targetPath) {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(targetPath);

  const checkPrefix = (base, target) =>
    target === base || target.startsWith(base + path.sep);

  if (!checkPrefix(resolvedBase, resolvedTarget)) {
    throw new Error(`Path escapes allowed directory: ${targetPath}`);
  }

  // Also enforce containment after resolving symlinks if both base and target exist
  try {
    const realBase = fs.realpathSync(resolvedBase);
    if (fs.existsSync(resolvedTarget)) {
      const realTarget = fs.realpathSync(resolvedTarget);
      if (!checkPrefix(realBase, realTarget)) {
        throw new Error(`Symlink escapes allowed directory: ${targetPath}`);
      }
    }
  } catch (err) {
    if (err && String(err.message || "").includes("escapes allowed directory")) {
      throw err;
    }
  }

  return resolvedTarget;
}

export function readJsonSafe(filePath, fallback = null) {
  try {
    const raw = fs.readFileSync(filePath, "utf8").replace(/^\uFEFF/, "");
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function writeJsonAtomic(filePath, value, mode = 0o600) {
  ensureDir(path.dirname(filePath));
  const tmp = `${filePath}.tmp.${process.pid}.${crypto.randomBytes(6).toString("hex")}`;
  const content = JSON.stringify(value, null, 2) + "\n";
  fs.writeFileSync(tmp, content, { encoding: "utf8", mode });
  fs.renameSync(tmp, filePath);
  try {
    fs.chmodSync(filePath, mode);
  } catch {
    // ignore chmod failures on filesystems that don't support POSIX modes
  }
}

export function appendNdjson(filePath, entry, { maxBytes = MAX_NDJSON_BYTES, mode = 0o600 } = {}) {
  ensureDir(path.dirname(filePath));
  try {
    const st = fs.statSync(filePath);
    if (st.size > maxBytes) {
      const content = fs.readFileSync(filePath, "utf8");
      const lines = content.split("\n").filter(Boolean);
      const keep = lines.slice(Math.floor(lines.length / 2));
      const tmp = `${filePath}.rot.${process.pid}.${crypto.randomBytes(4).toString("hex")}`;
      fs.writeFileSync(tmp, keep.join("\n") + "\n", { encoding: "utf8", mode });
      fs.renameSync(tmp, filePath);
    }
  } catch {
    // file doesn't exist yet
  }
  fs.appendFileSync(filePath, JSON.stringify(entry) + "\n", { encoding: "utf8", mode });
}

export function readNdjson(filePath, limit = 500) {
  try {
    const raw = fs.readFileSync(filePath, "utf8");
    const lines = raw.split("\n").filter(Boolean);
    const slice = limit > 0 ? lines.slice(-limit) : lines;
    const out = [];
    for (const line of slice) {
      try {
        out.push(JSON.parse(line));
      } catch {
        // skip malformed line
      }
    }
    return out;
  } catch {
    return [];
  }
}

/**
 * Strips bearer tokens, device tokens, API keys, CSRF tokens, and pairing codes
 * from log lines so sensitive credentials never touch disk logs.
 */
export function redactSecrets(input) {
  let s = String(input ?? "")
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]{6,}/gi, "Bearer [REDACTED]")
    .replace(/\bagm_[A-Za-z0-9_-]{8,}/g, "agm_[REDACTED]")
    .replace(/\bsk[-_][A-Za-z0-9_-]{8,}/g, "sk_[REDACTED]")
    .replace(/\b(?:gh[pousr]|github_pat|npm)_[A-Za-z0-9_-]{12,}/g, "[TOKEN_REDACTED]")
    .replace(/\b(?:AIza[0-9A-Za-z_-]{20,}|AKIA[0-9A-Z]{16})\b/g, "[KEY_REDACTED]")
    .replace(/(\b[A-Z0-9_]*(?:TOKEN|SECRET|PASSWORD|API_KEY|PRIVATE_KEY)\s*=\s*)([^\s'"`;]+)/g, "$1[REDACTED]")
    .replace(/([?&](?:token|code|secret|csrf)=)[^&\s#]+/gi, "$1[REDACTED]")
    .replace(/(#pair=)[^&\s]+/gi, "$1[REDACTED]")
    .replace(/(x-(?:antigravity|codeium)-csrf-token|x-agm-internal-secret)\s*[:=]\s*[^\s,;]+/gi, "$1=[REDACTED]");
  const csrf = process.env.ANTIGRAVITY_CSRF_TOKEN;
  if (csrf && csrf.length >= 12 && s.includes(csrf)) {
    s = s.split(csrf).join("[CSRF_REDACTED]");
  }
  return s;
}

export function debugLog(dataDir, scope, msg) {
  try {
    const dir = getDataDir(dataDir);
    ensureDir(dir);
    const logPath = path.join(dir, "debug.log");
    try {
      const st = fs.statSync(logPath);
      if (st.size > MAX_LOG_BYTES) {
        const content = fs.readFileSync(logPath, "utf8");
        fs.writeFileSync(logPath, content.slice(Math.floor(content.length / 2)), {
          encoding: "utf8",
          mode: 0o600,
        });
      }
    } catch {
      // first write
    }
    const ts = new Date().toISOString().slice(11, 23);
    const safeMsg = redactSecrets(msg);
    fs.appendFileSync(logPath, `[${ts}] ${scope}: ${safeMsg}\n`, {
      encoding: "utf8",
      mode: 0o600,
    });
  } catch {
    // never crash caller on log failure
  }
}

export function getServerConfig(dataDir) {
  const dir = getDataDir(dataDir);
  const cfgPath = path.join(dir, "server-config.json");
  let cfg = readJsonSafe(cfgPath, null);
  let dirty = false;

  if (!cfg || typeof cfg !== "object") {
    cfg = { schema: 1 };
    dirty = true;
  }
  if (typeof cfg.serverSecret !== "string" || cfg.serverSecret.length < 32) {
    cfg.serverSecret = crypto.randomBytes(32).toString("hex");
    dirty = true;
  }
  if (typeof cfg.internalNotifySecret !== "string" || cfg.internalNotifySecret.length < 32) {
    cfg.internalNotifySecret = crypto.randomBytes(32).toString("hex");
    dirty = true;
  }
  if (!cfg.hostName || IP_HOSTNAME_RE.test(String(cfg.hostName).trim())) {
    cfg.hostName = resolveCleanHostName();
    dirty = true;
  }
  if (!cfg.createdAt) {
    cfg.createdAt = new Date().toISOString();
    dirty = true;
  }

  if (dirty) {
    writeJsonAtomic(cfgPath, cfg, 0o600);
  }
  return cfg;
}

export function saveServerConfig(dataDir, patch) {
  const dir = getDataDir(dataDir);
  const current = getServerConfig(dir);
  const next = { ...current, ...patch, updatedAt: new Date().toISOString() };
  writeJsonAtomic(path.join(dir, "server-config.json"), next, 0o600);
  return next;
}

export function appendAlert(dataDir, alert) {
  const dir = getDataDir(dataDir);
  const validKinds = ["completed", "question", "approval", "error", "info"];
  const kind = validKinds.includes(alert.kind)
    ? alert.kind
    : alert.severity === "error"
      ? "error"
      : alert.severity === "success"
        ? "completed"
        : "info";
  const actionable =
    typeof alert.actionable === "boolean"
      ? alert.actionable
      : kind === "approval" || kind === "question";
  const validStatuses = ["pending", "resolved", "dismissed", "expired", "info"];
  const status = validStatuses.includes(alert.status)
    ? alert.status
    : actionable
      ? "pending"
      : "info";
  const options = Array.isArray(alert.options)
    ? alert.options
        .map((o) => String(o || "").trim().slice(0, 120))
        .filter(Boolean)
        .slice(0, 8)
    : [];

  const record = {
    id: alert.id || `al_${crypto.randomBytes(6).toString("hex")}`,
    title: redactSecrets(String(alert.title || "Antigravity Alert")).slice(0, 140),
    body: redactSecrets(String(alert.body || "")).slice(0, 800),
    severity: ["info", "success", "warning", "error"].includes(alert.severity)
      ? alert.severity
      : kind === "error"
        ? "error"
        : kind === "approval" || kind === "question"
          ? "warning"
          : kind === "completed"
            ? "success"
            : "info",
    kind,
    actionable,
    status,
    projectName: alert.projectName ? String(alert.projectName).slice(0, 80) : null,
    sessionTitle: alert.sessionTitle ? String(alert.sessionTitle).slice(0, 120) : null,
    toolName: alert.toolName ? String(alert.toolName).slice(0, 64) : null,
    commandPreview: alert.commandPreview
      ? redactSecrets(String(alert.commandPreview)).slice(0, 260)
      : null,
    options,
    approvalId: alert.approvalId ? String(alert.approvalId).slice(0, 64) : null,
    expiresAt: alert.expiresAt || null,
    resolution: alert.resolution && typeof alert.resolution === "object" ? alert.resolution : null,
    conversationId: alert.conversationId || alert.conversation_id || null,
    swarmId: alert.swarmId || alert.swarm_id || null,
    source: String(alert.source || "bridge").slice(0, 48),
    createdAt: alert.createdAt || new Date().toISOString(),
  };
  appendNdjson(path.join(dir, "alerts.ndjson"), record, { mode: 0o600 });
  return record;
}

export function getAlerts(dataDir, limit = 80) {
  const dir = getDataDir(dataDir);
  return readNdjson(path.join(dir, "alerts.ndjson"), limit).reverse();
}

export function getAlertById(dataDir, alertId) {
  if (!alertId) return null;
  const dir = getDataDir(dataDir);
  const all = readNdjson(path.join(dir, "alerts.ndjson"), 300);
  for (let i = all.length - 1; i >= 0; i -= 1) {
    if (all[i]?.id === alertId) return all[i];
  }
  return null;
}

export function updateAlertResolution(dataDir, alertId, { status = "resolved", resolution = null } = {}) {
  const dir = getDataDir(dataDir);
  const filePath = path.join(dir, "alerts.ndjson");
  const all = readNdjson(filePath, 300);
  let updated = null;
  const next = all.map((item) => {
    if (item && item.id === alertId) {
      updated = {
        ...item,
        status,
        actionable: status === "pending",
        resolution: resolution || item.resolution || null,
      };
      return updated;
    }
    return item;
  });
  if (!updated) return null;
  const tmpPath = `${filePath}.tmp.${process.pid}.${Date.now()}`;
  const content = next.map((row) => JSON.stringify(row)).join("\n") + (next.length ? "\n" : "");
  fs.writeFileSync(tmpPath, content, { mode: 0o600 });
  fs.renameSync(tmpPath, filePath);
  return updated;
}

export function appendPromptOutbox(dataDir, entry) {
  const dir = getDataDir(dataDir);
  const record = {
    id: entry.id || `ob_${crypto.randomBytes(6).toString("hex")}`,
    kind: entry.kind || "session_prompt",
    sessionId: entry.sessionId || null,
    swarmId: entry.swarmId || null,
    target: entry.target || null,
    sender: entry.sender || "mobile-user",
    text: String(entry.text || "").slice(0, 8000),
    model: entry.model || null,
    conversationId: entry.conversationId || null,
    delivered: Boolean(entry.delivered),
    mode: entry.mode || "queued_outbox",
    createdAt: entry.createdAt || new Date().toISOString(),
  };
  appendNdjson(path.join(dir, "outbox.ndjson"), record, { mode: 0o600 });
  return record;
}

export function readPromptOutbox(dataDir, { sessionId = null, swarmId = null, limit = 100 } = {}) {
  const dir = getDataDir(dataDir);
  const all = readNdjson(path.join(dir, "outbox.ndjson"), 500);
  const filtered = all.filter((item) => {
    if (sessionId && item.sessionId !== sessionId) return false;
    if (swarmId && item.swarmId !== swarmId) return false;
    return true;
  });
  return filtered.slice(-limit);
}
