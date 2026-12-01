/**
 * Live Antigravity integration client using ONLY documented/sanctioned local paths
 * and loopback Antigravity Language Server Connect HTTP+JSON RPCs.
 *
 * - ConversationService: ListConversations, GetConversation, CreateConversation,
 *   UpdateConversation, DeleteConversation (Connect-Protocol-Version: 1, x-antigravity-csrf-token)
 * - LanguageServerService (documented RPCs only): GetAllPlugins, RefreshMcpServers
 *   (x-codeium-csrf-token)
 * - Read-only user-owned local inspection:
 *   - ~/.gemini/antigravity/brain/ transcripts & swarms
 *   - ~/.gemini/config/mcp_config.json, plugin mcp_config.json, ~/.gemini/antigravity/mcp/<server>/
 *   - ~/.gemini/config/plugins/ & ~/.gemini/config/skills/ fallback when LS is unavailable.
 *
 * Zero runtime dependencies — Node.js >=18 built-ins only.
 */

import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import http from "node:http";
import { execFileSync } from "node:child_process";
import {
  getDataDir,
  assertSafeId,
  assertInsideDir,
  readJsonSafe,
  redactSecrets,
  debugLog,
  appendPromptOutbox,
  readPromptOutbox,
} from "./store.mjs";

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);
const MAX_TRANSCRIPT_READ_BYTES = 196 * 1024;
const MAX_DETAIL_TRANSCRIPT_BYTES = 2 * 1024 * 1024;
const MAX_BOARD_READ_BYTES = 256 * 1024;
const GIT_TIMEOUT_MS = 800;
const GIT_DIFF_TIMEOUT_MS = 2500;
const MAX_DIFF_FILES = 200;
const MAX_DIFF_BYTES = 64 * 1024;
const MAX_FILE_PREVIEW_BYTES = 256 * 1024;
const MAX_RAW_IMAGE_BYTES = 15 * 1024 * 1024;
const PROJECTS_CACHE_TTL_MS = 15_000;
const SUMMARIES_CACHE_TTL_MS = 8_000;
const SENSITIVE_FILE_RE =
  /(?:^|\/)(?:\.env(?:\.(?!example$|sample$|template$)[^/]+)?|id_(?:rsa|ed25519|ecdsa)(?:\.[^/]+)?|auth\.json|devices\.json|credentials[^/]*\.json|\.netrc|[^/]*secret[^/]*\.(?:json|yaml|yml|txt|env)|[^/]+\.(?:pem|key|p12|pfx|jks|keystore|token))$/i;
const SENSITIVE_DIR_RE = /(?:^|\/)(?:\.ssh|\.aws|\.gnupg|\.kube|\.npmrc)(?:\/|$)/i;

const IMAGE_MIME_BY_EXT = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".bmp": "image/bmp",
  ".ico": "image/x-icon",
  ".avif": "image/avif",
};

const LANG_BY_EXT = {
  ".js": "javascript", ".mjs": "javascript", ".cjs": "javascript", ".jsx": "jsx",
  ".ts": "typescript", ".tsx": "tsx", ".py": "python", ".kt": "kotlin", ".kts": "kotlin",
  ".java": "java", ".go": "go", ".rs": "rust", ".c": "c", ".h": "c", ".cpp": "cpp", ".hpp": "cpp",
  ".mm": "objc", ".m": "objc", ".metal": "cpp", ".swift": "swift", ".rb": "ruby", ".php": "php",
  ".sh": "bash", ".bash": "bash", ".zsh": "bash", ".json": "json", ".yaml": "yaml", ".yml": "yaml",
  ".toml": "toml", ".xml": "xml", ".html": "html", ".css": "css", ".scss": "scss", ".sql": "sql",
  ".md": "markdown", ".txt": "text", ".log": "text", ".jsonl": "json", ".csv": "csv", ".gradle": "groovy",
};

function decodePbtxtString(raw) {
  if (!raw) return "";
  // Handle protobuf text-format octal byte escapes (e.g. \303\274 -> ü) and standard escapes
  const bytes = [];
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === "\\" && i + 1 < raw.length) {
      const next = raw[i + 1];
      if (next >= "0" && next <= "7") {
        const oct = raw.slice(i + 1, i + 4).match(/^[0-7]{1,3}/)?.[0] || next;
        bytes.push(parseInt(oct, 8) & 0xff);
        i += oct.length;
        continue;
      }
      const map = { n: 10, r: 13, t: 9, '"': 34, "'": 39, "\\": 92 };
      if (map[next] !== undefined) {
        bytes.push(map[next]);
        i += 1;
        continue;
      }
    }
    const charBytes = Buffer.from(ch, "utf8");
    for (const b of charBytes) bytes.push(b);
  }
  return Buffer.from(bytes).toString("utf8").trim();
}

function isSensitiveDiffPath(relPath) {
  const norm = String(relPath || "").replace(/\\/g, "/").replace(/^\.\//, "");
  return SENSITIVE_FILE_RE.test(norm) || SENSITIVE_DIR_RE.test(norm);
}

function validateSafeRepoRelPath(repoRoot, relPath) {
  if (typeof relPath !== "string") return null;
  const norm = relPath.replace(/\\/g, "/").trim();
  if (!norm || norm.length > 512 || norm.includes("\0") || norm.startsWith("/") || norm.startsWith("-")) {
    return null;
  }
  const parts = norm.split("/");
  if (parts.some((p) => p === "" || p === "." || p === "..")) return null;
  const resolvedRoot = fs.realpathSync(repoRoot);
  const fullPath = path.resolve(resolvedRoot, norm);
  if (fullPath !== resolvedRoot && !fullPath.startsWith(resolvedRoot + path.sep)) {
    return null;
  }
  // If file exists on disk, verify symlink target stays inside repoRoot
  try {
    const realTarget = fs.realpathSync(fullPath);
    if (realTarget !== resolvedRoot && !realTarget.startsWith(resolvedRoot + path.sep)) {
      return null;
    }
  } catch {
    // Deleted file won't exist on disk — path containment above still holds
  }
  return { relPath: norm, fullPath };
}

function execGitSafe(dirPath, args, { maxBuffer = 2 * 1024 * 1024, timeout = GIT_DIFF_TIMEOUT_MS } = {}) {
  try {
    return {
      ok: true,
      stdout: execFileSync("git", ["-C", dirPath, ...args], {
        encoding: "utf8",
        timeout,
        maxBuffer,
        stdio: ["ignore", "pipe", "pipe"],
      }),
    };
  } catch (err) {
    return {
      ok: false,
      stdout: typeof err?.stdout === "string" ? err.stdout : "",
      stderr: typeof err?.stderr === "string" ? err.stderr : String(err?.message || ""),
      status: err?.status ?? 1,
    };
  }
}

function parsePorcelainStatus(raw) {
  const entries = [];
  if (!raw) return entries;
  const tokens = raw.split("\0");
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (!tok || tok.length < 4) continue;
    const x = tok[0];
    const y = tok[1];
    const filePath = tok.slice(3);
    let oldPath = null;
    if ((x === "R" || x === "C" || y === "R" || y === "C") && i + 1 < tokens.length) {
      oldPath = tokens[++i] || null;
    }
    let status = "M";
    if (x === "?" && y === "?") status = "U";
    else if (x === "A" || y === "A") status = "A";
    else if (x === "D" || y === "D") status = "D";
    else if (x === "R" || y === "R") status = "R";
    else if (x === "C" || y === "C") status = "A";
    const staged = x !== " " && x !== "?";
    const unstaged = y !== " " && y !== "?";
    entries.push({
      path: filePath,
      oldPath,
      status,
      staged,
      unstaged,
      code: `${x}${y}`,
    });
  }
  return entries;
}

function parseNumstatMap(raw) {
  const map = new Map();
  if (!raw) return map;
  for (const line of raw.split("\n")) {
    if (!line) continue;
    const m = /^(\d+|-)\t(\d+|-)\t(.+)$/.exec(line);
    if (!m) continue;
    const binary = m[1] === "-" || m[2] === "-";
    const additions = binary ? 0 : Math.trunc(Number(m[1]) || 0);
    const deletions = binary ? 0 : Math.trunc(Number(m[2]) || 0);
    // Handle rename notation `{old => new}` or `old => new`
    let p = m[3];
    const braceRename = p.replace(/\{[^{}]* => ([^{}]*)\}/g, "$1");
    if (braceRename !== p) p = braceRename;
    else if (p.includes(" => ")) p = p.split(" => ").pop();
    const prev = map.get(p) || { additions: 0, deletions: 0, binary: false };
    map.set(p, {
      additions: prev.additions + additions,
      deletions: prev.deletions + deletions,
      binary: prev.binary || binary,
    });
  }
  return map;
}

function inspectUntrackedFile(fullPath, relPath, { includeDiff = false } = {}) {
  try {
    const st = fs.statSync(fullPath);
    if (!st.isFile()) return { additions: 0, deletions: 0, binary: false, diff: "", truncated: false };
    const readLen = Math.min(st.size, MAX_DIFF_BYTES);
    const fd = fs.openSync(fullPath, "r");
    let buf;
    try {
      buf = Buffer.alloc(readLen);
      fs.readSync(fd, buf, 0, readLen, 0);
    } finally {
      fs.closeSync(fd);
    }
    // Check first 8KB for NUL bytes to detect binary files
    const probeLen = Math.min(buf.length, 8192);
    for (let i = 0; i < probeLen; i++) {
      if (buf[i] === 0) {
        return { additions: 0, deletions: 0, binary: true, diff: "", truncated: false };
      }
    }
    const text = buf.toString("utf8");
    const lines = text.length === 0 ? [] : text.replace(/\r\n/g, "\n").replace(/\n$/, "").split("\n");
    const truncated = st.size > MAX_DIFF_BYTES;
    if (!includeDiff) {
      return { additions: lines.length, deletions: 0, binary: false, diff: "", truncated };
    }
    const header = `diff --git a/${relPath} b/${relPath}\nnew file mode 100644\n--- /dev/null\n+++ b/${relPath}\n@@ -0,0 +1,${lines.length} @@\n`;
    const body = lines.map((l) => `+${l}`).join("\n");
    const fullDiff = redactSecrets(header + body + (body ? "\n" : ""));
    return {
      additions: lines.length,
      deletions: 0,
      binary: false,
      diff: fullDiff.length > MAX_DIFF_BYTES ? fullDiff.slice(0, MAX_DIFF_BYTES) : fullDiff,
      truncated: truncated || fullDiff.length > MAX_DIFF_BYTES,
    };
  } catch {
    return { additions: 0, deletions: 0, binary: false, diff: "", truncated: false };
  }
}
const EFFORT_SUFFIX_RE = /^(.*)-(xhigh|high|medium|low)$/i;
const EFFORT_ORDER = ["low", "medium", "high", "xhigh"];

export const DEFAULT_ANTIGRAVITY_MODELS = [
  {
    id: "gemini-4-neon",
    label: "Gemini 4 Neon",
    provider: "Google",
    subtitle: "Frontier reasoning & agentic coding",
    efforts: ["low", "medium", "high", "xhigh"],
    defaultEffort: "high",
  },
  {
    id: "gemini-4-hydrogen",
    label: "Gemini 4 Hydrogen",
    provider: "Google",
    subtitle: "High-speed frontier coding & analysis",
    efforts: ["low", "medium", "high", "xhigh"],
    defaultEffort: "high",
  },
  {
    id: "gemini-4-argon",
    label: "Gemini 4 Argon",
    provider: "Google",
    subtitle: "Deep architecture & multi-step tasks",
    efforts: ["low", "medium", "high"],
    defaultEffort: "high",
  },
  {
    id: "gemini-4-carbon",
    label: "Gemini 4 Carbon",
    provider: "Google",
    subtitle: "Balanced daily engineering & planning",
    efforts: ["low", "medium", "high"],
    defaultEffort: "high",
  },
  {
    id: "gemini-3.8-flash",
    label: "Gemini 3.8 Flash",
    provider: "Google",
    subtitle: "Fast, low-latency everyday coding",
    efforts: ["low", "medium", "high"],
    defaultEffort: "medium",
  },
  {
    id: "claude-opus-5-5",
    label: "Claude Opus 5.5",
    provider: "Anthropic",
    subtitle: "Deepest Claude reasoning & architecture",
    efforts: ["low", "medium", "high"],
    defaultEffort: "high",
  },
  {
    id: "claude-sonnet-5-5",
    label: "Claude Sonnet 5.5",
    provider: "Anthropic",
    subtitle: "Fast, high-craft everyday engineering",
    efforts: ["low", "medium", "high"],
    defaultEffort: "medium",
  },
  {
    id: "gpt-oss-120b",
    label: "GPT-OSS 120B",
    provider: "Open",
    subtitle: "Open-weight reasoning model",
    efforts: ["medium"],
    defaultEffort: "medium",
  },
  {
    id: "gemini-pro-orchestrator",
    label: "Orchestrator",
    provider: "Google",
    subtitle: "Multi-agent orchestrator routing",
    efforts: [],
    defaultEffort: "",
  },
];

function formatDiscoveredModelLabel(baseId) {
  return String(baseId || "")
    .split("-")
    .filter(Boolean)
    .map((part) => {
      if (/^gpt$/i.test(part)) return "GPT";
      if (/^oss$/i.test(part)) return "OSS";
      if (/^\d+(\.\d+)?[a-z]?$/i.test(part)) return part.toUpperCase();
      return part.charAt(0).toUpperCase() + part.slice(1);
    })
    .join(" ");
}

function inferModelProvider(baseId) {
  const lower = String(baseId || "").toLowerCase();
  if (lower.startsWith("claude")) return "Anthropic";
  if (lower.startsWith("gpt") || lower.startsWith("o1") || lower.startsWith("o3")) return "Open";
  return "Google";
}

export function resolveModelWithEffort(model, effort, catalog = DEFAULT_ANTIGRAVITY_MODELS) {
  const rawModel = String(model || "").trim();
  const rawEffort = String(effort || "").trim().toLowerCase();
  if (!rawModel) return "gemini-4-neon-high";

  const lower = rawModel.toLowerCase();
  if (lower === "pro" || lower === "flash" || lower === "flash_lite") {
    return lower;
  }

  const suffixMatch = EFFORT_SUFFIX_RE.exec(rawModel);
  const baseId = suffixMatch ? suffixMatch[1] : rawModel;
  const embeddedEffort = suffixMatch ? suffixMatch[2].toLowerCase() : "";
  const entry = catalog.find((m) => m.id.toLowerCase() === baseId.toLowerCase());

  if (!entry) {
    if (rawEffort && EFFORT_ORDER.includes(rawEffort)) {
      return `${baseId}-${rawEffort}`;
    }
    return rawModel;
  }

  if (!entry.efforts || entry.efforts.length === 0) {
    return entry.id;
  }

  const desired = rawEffort || embeddedEffort || entry.defaultEffort || entry.efforts[0];
  if (entry.efforts.includes(desired)) {
    return `${entry.id}-${desired}`;
  }
  // Clamp cleanly (e.g., xhigh -> high on models whose ceiling is high)
  if (desired === "xhigh" && entry.efforts.includes("high")) {
    return `${entry.id}-high`;
  }
  return `${entry.id}-${entry.defaultEffort || entry.efforts[entry.efforts.length - 1]}`;
}

/**
 * Returns true ONLY for genuine Antigravity project IDs (UUIDs/slugs),
 * rejecting filesystem paths (`/Users/...`, `C:\...`) that ConversationService rejects.
 */
export function isGenuineProjectId(val) {
  if (typeof val !== "string") return false;
  const s = val.trim();
  if (!s || s.startsWith("/") || s.includes("/") || s.includes("\\")) return false;
  if (/^[a-zA-Z]:/.test(s)) return false;
  if (/^outside-of-project$/i.test(s)) return false;
  return /^[a-zA-Z0-9][a-zA-Z0-9._-]{1,127}$/.test(s);
}

function stripRelayEnvelope(text) {
  let s = String(text || "").trim();
  // Strip mobile continuation / workspace routing headers for clean chat display
  s = s.replace(/^\[Continuation of Antigravity session [^\]]+\]\s*/i, "");
  s = s.replace(/^\[Workspace:\s*[^\]]+\]\s*/i, "");
  return s.trim();
}

export function localDateStr(dateOrMs) {
  const d = dateOrMs instanceof Date ? dateOrMs : new Date(dateOrMs);
  if (Number.isNaN(d.getTime())) return null;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function stripUserRequestWrapper(rawText) {
  let s = String(rawText || "");
  const m = /<USER_REQUEST>\s*([\s\S]*?)\s*<\/USER_REQUEST>/i.exec(s);
  if (m) s = m[1];
  return s.replace(/<\/?USER_REQUEST>/gi, "").trim();
}

function readCappedFile(filePath, maxBytes = MAX_TRANSCRIPT_READ_BYTES) {
  const st = fs.statSync(filePath);
  if (st.size <= maxBytes) {
    return fs.readFileSync(filePath, "utf8");
  }
  const fd = fs.openSync(filePath, "r");
  try {
    const headLen = Math.floor(maxBytes * 0.35);
    const tailLen = maxBytes - headLen;
    const headBuf = Buffer.alloc(headLen);
    const tailBuf = Buffer.alloc(tailLen);
    fs.readSync(fd, headBuf, 0, headLen, 0);
    fs.readSync(fd, tailBuf, 0, tailLen, st.size - tailLen);
    let headStr = headBuf.toString("utf8");
    const lastHeadNl = headStr.lastIndexOf("\n");
    if (lastHeadNl > 0) headStr = headStr.slice(0, lastHeadNl);
    let tailStr = tailBuf.toString("utf8");
    const firstTailNl = tailStr.indexOf("\n");
    if (firstTailNl >= 0) tailStr = tailStr.slice(firstTailNl + 1);
    return headStr + "\n" + tailStr;
  } finally {
    fs.closeSync(fd);
  }
}

/**
 * Line-boundary-safe transcript reader for full Session Chat history.
 * Reads the entire file up to 2 MB; for larger logs, reads the last 2 MB
 * anchored cleanly on a newline boundary so no JSON line is ever truncated.
 */
function readTranscriptSafe(filePath, maxBytes = MAX_DETAIL_TRANSCRIPT_BYTES) {
  const st = fs.statSync(filePath);
  if (st.size <= maxBytes) {
    return fs.readFileSync(filePath, "utf8");
  }
  return readTailFile(filePath, maxBytes);
}

function readTailFile(filePath, maxBytes = MAX_BOARD_READ_BYTES) {
  const st = fs.statSync(filePath);
  if (st.size <= maxBytes) {
    return fs.readFileSync(filePath, "utf8");
  }
  const fd = fs.openSync(filePath, "r");
  try {
    const buf = Buffer.alloc(maxBytes);
    fs.readSync(fd, buf, 0, maxBytes, st.size - maxBytes);
    const raw = buf.toString("utf8");
    const firstNl = raw.indexOf("\n");
    return firstNl >= 0 ? raw.slice(firstNl + 1) : raw;
  } finally {
    fs.closeSync(fd);
  }
}

function parseLoopbackAddress(addr) {
  if (typeof addr !== "string" || !addr.trim()) return null;
  const trimmed = addr.trim().replace(/^https?:\/\//i, "").replace(/\/.*$/, "");
  let hostname = "";
  let port = 0;

  if (trimmed.startsWith("[")) {
    const closeIdx = trimmed.indexOf("]");
    if (closeIdx < 0) return null;
    hostname = trimmed.slice(0, closeIdx + 1);
    const portStr = trimmed.slice(closeIdx + 2);
    port = Number(portStr);
  } else {
    const colonIdx = trimmed.lastIndexOf(":");
    if (colonIdx < 0) return null;
    hostname = trimmed.slice(0, colonIdx);
    port = Number(trimmed.slice(colonIdx + 1));
  }

  if (!LOOPBACK_HOSTS.has(hostname.toLowerCase())) return null;
  if (!Number.isInteger(port) || port < 1 || port > 65535) return null;
  return { hostname: hostname.replace(/^\[|\]$/g, ""), port };
}

function inferWorkspaceFromRaw(raw, homeDir) {
  const escapedHome = homeDir.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(
    `(${escapedHome}/(?:Desktop|dev(?:/[^/\\s"'\\\\]+)?|projects|Projects|code|Code|Documents|repos|workspace)/[A-Za-z0-9._-]+)`,
    "g"
  );
  const counts = new Map();
  let m;
  let hits = 0;
  while ((m = re.exec(raw)) !== null && hits < 40) {
    const candidate = m[1].replace(/[.,;:)\]]+$/, "");
    const base = path.basename(candidate);
    if (!base || base.startsWith(".")) continue;
    counts.set(candidate, (counts.get(candidate) || 0) + 1);
    hits++;
  }
  const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  for (const [dirPath] of ranked) {
    try {
      if (fs.statSync(dirPath).isDirectory()) return dirPath;
    } catch {
      // path doesn't exist anymore
    }
  }
  return ranked[0]?.[0] || null;
}

function normalizeRunState(runState) {
  const s = String(runState || "").toUpperCase();
  if (s === "RUN_STATE_RUNNING") return "running";
  if (s === "RUN_STATE_CANCELLING") return "cancelling";
  if (s === "RUN_STATE_IDLE") return "idle";
  return "unknown";
}

function deriveMemberState(member) {
  if (!member || typeof member !== "object") return "stopped";
  if (member.killed) return "killed";
  const phase = String(member.phase || "").toUpperCase();
  const desired = String(member.desired_state || "").toUpperCase();
  if (desired === "KILLED") return "killed";
  if (desired === "STOPPED" || (phase && phase !== "RUNNING")) return "stopped";
  if (member.wake_mode === "working") return "working";
  return "waiting";
}

function extractMentions(text) {
  const found = new Set();
  const re = /(?:^|[\s(])@([a-z0-9][a-z0-9_-]{0,31})/gi;
  let m;
  while ((m = re.exec(String(text || ""))) !== null) {
    found.add(m[1].toLowerCase());
  }
  return [...found];
}

function cleanSnippet(text, maxLen = 140) {
  return redactSecrets(stripUserRequestWrapper(text))
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

function gitProbe(dirPath) {
  try {
    if (!fs.existsSync(path.join(dirPath, ".git"))) {
      return { isGit: false, branch: null, dirty: false, dirtyCount: 0, lastCommit: null };
    }
    const opts = { cwd: dirPath, timeout: GIT_TIMEOUT_MS, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] };
    let branch = null;
    try {
      branch = execFileSync("git", ["rev-parse", "--abbrev-ref", "HEAD"], opts).trim() || null;
    } catch {
      branch = null;
    }
    let dirtyCount = 0;
    try {
      const statusOut = execFileSync("git", ["status", "--porcelain"], opts);
      dirtyCount = statusOut ? statusOut.split("\n").filter(Boolean).length : 0;
    } catch {
      dirtyCount = 0;
    }
    let lastCommit = null;
    try {
      const logOut = execFileSync("git", ["log", "-1", "--format=%h\x1f%s\x1f%cI"], opts).trim();
      if (logOut) {
        const [hash, subject, date] = logOut.split("\x1f");
        lastCommit = { hash: hash || null, subject: (subject || "").slice(0, 120), date: date || null };
      }
    } catch {
      lastCommit = null;
    }
    return {
      isGit: true,
      branch,
      dirty: dirtyCount > 0,
      dirtyCount,
      lastCommit,
    };
  } catch {
    return { isGit: false, branch: null, dirty: false, dirtyCount: 0, lastCommit: null };
  }
}

function summarizeToolCall(tc, fallbackStatus) {
  const name = String(tc?.name || tc?.function?.name || "tool");
  let rawArgs = tc?.arguments ?? tc?.args ?? tc?.function?.arguments ?? null;
  if (typeof rawArgs === "string") {
    try {
      rawArgs = JSON.parse(rawArgs);
    } catch {
      rawArgs = null;
    }
  }
  let target = "";
  if (rawArgs && typeof rawArgs === "object") {
    const pick =
      rawArgs.Path ||
      rawArgs.path ||
      rawArgs.file_path ||
      rawArgs.CommandLine ||
      rawArgs.command ||
      rawArgs.query ||
      rawArgs.url ||
      rawArgs.action ||
      rawArgs.toolSummary ||
      "";
    if (pick) {
      const s = redactSecrets(String(pick)).replace(/\s+/g, " ").trim();
      target = s.length > 72 ? `${s.slice(0, 69)}...` : s;
    }
  }
  return {
    name,
    status: tc?.status || fallbackStatus || "DONE",
    summary: target || null,
  };
}

function parseFrontmatterNameDesc(filePath) {
  try {
    const raw = fs.readFileSync(filePath, "utf8").slice(0, 2048);
    const fmMatch = /^---\s*\n([\s\S]*?)\n---/.exec(raw);
    if (!fmMatch) return {};
    const fm = fmMatch[1];
    const nameMatch = /^name:\s*(.+)$/m.exec(fm);
    const descMatch = /^description:\s*(.+)$/m.exec(fm);
    return {
      name: nameMatch ? nameMatch[1].trim().replace(/^["']|["']$/g, "") : null,
      description: descMatch ? descMatch[1].trim().replace(/^["']|["']$/g, "") : null,
    };
  } catch {
    return {};
  }
}

export function createAntigravityClient(options = {}) {
  const homeDir = options.homeDir || os.homedir();
  const dataDir = getDataDir(options.dataDir);
  const appDataDir =
    options.appDataDir ||
    process.env.ANTIGRAVITY_APP_DATA_DIR ||
    path.join(homeDir, ".gemini", "antigravity");
  const brainDir = path.join(appDataDir, "brain");
  const configDir = options.configDir || path.join(homeDir, ".gemini", "config");
  let lsAddressRaw =
    options.lsAddress !== undefined ? options.lsAddress : process.env.ANTIGRAVITY_LS_ADDRESS || "";
  let csrfToken =
    options.csrfToken !== undefined ? options.csrfToken : process.env.ANTIGRAVITY_CSRF_TOKEN || "";
  let lsVersion = options.lsVersion || process.env.ANTIGRAVITY_LS_VERSION || null;
  const defaultWorkspace = options.workspacePath || process.cwd();
  const rpcTimeoutMs = Number(options.rpcTimeoutMs) || 6000;

  let projectsCache = { ts: 0, data: null };
  let summariesDbCache = { ts: 0, mtimeMs: 0, map: new Map() };
  const annotationCache = new Map(); // convId -> { mtimeMs, data }
  let lastLsReachable = null;
  let lastListedSessions = [];
  const transcriptCache = new Map(); // `${convId}:${mtimeMs}:${size}:${includeEvents}` -> parsed summary
  const MAX_TRANSCRIPT_CACHE = 16;

  function readPbtxtAnnotation(convId) {
    try {
      assertSafeId(convId, "conversationId");
      const annDir = path.join(appDataDir, "annotations");
      const annPath = assertInsideDir(annDir, path.join(annDir, `${convId}.pbtxt`));
      const st = fs.statSync(annPath);
      const mtimeMs = Math.trunc(st.mtimeMs);
      const cached = annotationCache.get(convId);
      if (cached && cached.mtimeMs === mtimeMs) return cached.data;
      const raw = fs.readFileSync(annPath, "utf8");
      const titleMatch = /(?:^|\s)title:\s*"((?:\\.|[^"\\])*)"/.exec(raw);
      const data = {
        title: titleMatch ? decodePbtxtString(titleMatch[1]) : null,
        archived: /(?:^|\s)archived:\s*true\b/.test(raw),
        pinned: /(?:^|\s)pinned:\s*true\b/.test(raw),
        starred: /(?:^|\s)starred:\s*true\b/.test(raw),
      };
      if (annotationCache.size > 400) annotationCache.clear();
      annotationCache.set(convId, { mtimeMs, data });
      return data;
    } catch {
      return null;
    }
  }

  function loadSummariesDbIndex() {
    const dbPath = path.join(appDataDir, "conversation_summaries.db");
    const now = Date.now();
    try {
      const st = fs.statSync(dbPath);
      const mtimeMs = Math.trunc(st.mtimeMs);
      if (summariesDbCache.mtimeMs === mtimeMs && now - summariesDbCache.ts < SUMMARIES_CACHE_TTL_MS) {
        return summariesDbCache.map;
      }
      const raw = execFileSync(
        "sqlite3",
        [
          "-readonly",
          "-json",
          dbPath,
          "SELECT conversation_id, title, preview, project_id, workspace_uris, parent_conversation_id FROM conversation_summaries ORDER BY last_modified_time DESC LIMIT 500;",
        ],
        {
          encoding: "utf8",
          timeout: 1200,
          maxBuffer: 4 * 1024 * 1024,
          stdio: ["ignore", "pipe", "ignore"],
        }
      );
      const rows = JSON.parse(raw || "[]");
      const map = new Map();
      for (const row of Array.isArray(rows) ? rows : []) {
        if (!row?.conversation_id) continue;
        let workspacePath = null;
        if (typeof row.workspace_uris === "string" && row.workspace_uris.trim()) {
          try {
            const uris = JSON.parse(row.workspace_uris);
            if (Array.isArray(uris) && uris[0]) {
              const u = String(uris[0]).trim();
              workspacePath = u.startsWith("file://") ? decodeURIComponent(u.replace(/^file:\/\//i, "")) : u;
            }
          } catch {
            // ignore malformed JSON
          }
        }
        map.set(row.conversation_id, {
          title: typeof row.title === "string" && row.title.trim() ? row.title.trim() : null,
          preview: typeof row.preview === "string" && row.preview.trim() ? row.preview.trim() : null,
          projectId: isGenuineProjectId(row.project_id) ? String(row.project_id).trim() : null,
          workspacePath,
          parentConversationId:
            typeof row.parent_conversation_id === "string" && row.parent_conversation_id.trim()
              ? row.parent_conversation_id.trim()
              : null,
        });
      }
      summariesDbCache = { ts: now, mtimeMs, map };
      return map;
    } catch {
      return summariesDbCache.map;
    }
  }

  function getLocalPcMetadata(convId) {
    if (!convId) return null;
    const ann = readPbtxtAnnotation(convId);
    const sum = loadSummariesDbIndex().get(convId) || null;
    if (!ann && !sum) return null;
    return {
      title: ann?.title || sum?.title || null,
      preview: sum?.preview || null,
      projectId: sum?.projectId || null,
      workspacePath: sum?.workspacePath || null,
      parentConversationId: sum?.parentConversationId || null,
      archived: ann?.archived || false,
      pinned: ann?.pinned || false,
      starred: ann?.starred || false,
    };
  }

  function getLsEndpoint() {
    if (!lsAddressRaw || !csrfToken) return null;
    return parseLoopbackAddress(lsAddressRaw);
  }

  /**
   * Updates in-memory Antigravity Language Server credentials cleanly (strictly loopback,
   * never persisted to disk, never logged). Allows an Antigravity terminal (`antigravity-mobile link-ls`)
   * to bind live `ConversationService` RPCs onto an already-running MCP Side Pane bridge.
   */
  function updateLsContext({ lsAddress, csrfToken: nextCsrf, lsVersion: nextVer } = {}) {
    if (typeof lsAddress === "string" && lsAddress.trim()) {
      const parsed = parseLoopbackAddress(lsAddress.trim());
      if (!parsed) {
        return { ok: false, error: "Invalid Antigravity LS address (loopback host:port required)" };
      }
      lsAddressRaw = `${parsed.hostname}:${parsed.port}`;
    }
    if (typeof nextCsrf === "string" && nextCsrf.trim().length >= 8) {
      csrfToken = nextCsrf.trim();
    }
    if (typeof nextVer === "string" && nextVer.trim()) {
      lsVersion = nextVer.trim();
    }
    lastLsReachable = null;
    projectsCache = { ts: 0, data: null };
    return { ok: Boolean(getLsEndpoint()), lsConfigured: Boolean(getLsEndpoint()) };
  }

  async function probeLsHealth() {
    if (!getLsEndpoint()) {
      lastLsReachable = false;
      return { ok: false, lsConfigured: false, lsConnected: false };
    }
    const rpc = await callConversationRpc("ListConversations", { pageSize: 1 });
    lastLsReachable = Boolean(rpc.ok);
    return {
      ok: Boolean(rpc.ok),
      lsConfigured: true,
      lsConnected: Boolean(rpc.ok),
      error: rpc.ok ? null : rpc.error || null,
    };
  }

  function postJsonRpc(rpcPath, payload, headers, timeoutMs = rpcTimeoutMs) {
    const ep = getLsEndpoint();
    if (!ep) {
      return Promise.resolve({
        ok: false,
        status: 0,
        error: "Antigravity Language Server environment not configured",
      });
    }

    return new Promise((resolve) => {
      const bodyStr = JSON.stringify(payload ?? {});
      const req = http.request(
        {
          hostname: ep.hostname,
          port: ep.port,
          path: rpcPath,
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Content-Length": Buffer.byteLength(bodyStr),
            ...headers,
          },
          timeout: timeoutMs,
        },
        (res) => {
          const chunks = [];
          let totalBytes = 0;
          const MAX_RESP = 4 * 1024 * 1024;
          res.on("data", (chunk) => {
            totalBytes += chunk.length;
            if (totalBytes <= MAX_RESP) chunks.push(chunk);
          });
          res.on("end", () => {
            const raw = Buffer.concat(chunks).toString("utf8");
            const status = res.statusCode || 500;
            if (status >= 200 && status < 300) {
              lastLsReachable = true;
              try {
                resolve({ ok: true, status, data: raw ? JSON.parse(raw) : {} });
              } catch (err) {
                resolve({ ok: false, status, error: `Invalid JSON from LS: ${err.message}` });
              }
            } else {
              let msg = raw.slice(0, 240);
              try {
                const parsed = JSON.parse(raw);
                msg = parsed.message || parsed.error || msg;
              } catch {
                // raw text
              }
              resolve({ ok: false, status, error: msg || `LS RPC HTTP ${status}` });
            }
          });
        }
      );

      req.on("timeout", () => {
        req.destroy(new Error(`LS RPC timeout after ${timeoutMs}ms`));
      });

      req.on("error", (err) => {
        lastLsReachable = false;
        resolve({ ok: false, status: 0, error: err.message });
      });

      req.write(bodyStr);
      req.end();
    });
  }

  function callConversationRpc(method, payload = {}) {
    return postJsonRpc(`/product.v1.ConversationService/${method}`, payload, {
      "Connect-Protocol-Version": "1",
      "x-antigravity-csrf-token": csrfToken,
    });
  }

  function callLanguageServerRpc(method, payload = {}) {
    return postJsonRpc(`/exa.language_server_pb.LanguageServerService/${method}`, payload, {
      "x-codeium-csrf-token": csrfToken,
    });
  }

  function hasSwarmDir(convId) {
    try {
      assertSafeId(convId, "conversationId");
      const swDir = assertInsideDir(brainDir, path.join(brainDir, convId, ".system_generated", "swarm"));
      return (
        fs.existsSync(path.join(swDir, "members.json")) ||
        fs.existsSync(path.join(swDir, "board.jsonl"))
      );
    } catch {
      return false;
    }
  }

  function parseTranscriptSummary(
    convId,
    { includeEvents = false, maxEvents = 200, isContinuation = false } = {}
  ) {
    assertSafeId(convId, "conversationId");
    const tPath = assertInsideDir(
      brainDir,
      path.join(brainDir, convId, ".system_generated", "logs", "transcript.jsonl")
    );
    if (!fs.existsSync(tPath)) return null;

    let st;
    let raw;
    try {
      st = fs.statSync(tPath);
      if (st.size === 0) return null;
      const cacheKey = `${convId}:${Math.trunc(st.mtimeMs)}:${st.size}:${includeEvents ? 1 : 0}:${isContinuation ? 1 : 0}`;
      const cached = transcriptCache.get(cacheKey);
      if (cached) {
        return {
          ...cached,
          events: includeEvents && Array.isArray(cached.events) ? cached.events.slice(-maxEvents) : undefined,
        };
      }
      raw = includeEvents
        ? readTranscriptSafe(tPath, MAX_DETAIL_TRANSCRIPT_BYTES)
        : readCappedFile(tPath, 96 * 1024);
    } catch {
      return null;
    }

    const lines = raw.split("\n");
    let firstUserText = "";
    let lastMessage = "";
    let firstTs = null;
    let lastTs = null;
    let lastModel = null;
    let userTurns = 0;
    let totalErrors = 0;
    const events = [];

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("{")) continue;
      let obj;
      try {
        obj = JSON.parse(trimmed);
      } catch {
        continue;
      }

      const ts = obj.created_at || obj.timestamp || null;
      if (ts) {
        if (!firstTs) firstTs = ts;
        lastTs = ts;
      }
      if (obj.model) lastModel = String(obj.model);
      if (obj.status === "ERROR" || obj.is_error === true) totalErrors++;

      if (obj.type === "USER_INPUT" || obj.type === "user") {
        const rawContent =
          typeof obj.content === "string"
            ? obj.content
            : typeof obj.message?.content === "string"
              ? obj.message.content
              : "";
        const clean = stripUserRequestWrapper(rawContent);
        if (!clean) continue;
        const isSynthetic = clean.startsWith("[Message]");
        const displayClean = isSynthetic ? clean : stripRelayEnvelope(clean) || clean;
        if (!isSynthetic) {
          userTurns++;
          if (!firstUserText) firstUserText = cleanSnippet(displayClean, 100);
          lastMessage = cleanSnippet(displayClean, 120);
        }
        if (includeEvents) {
          events.push({
            stepIndex: Number.isFinite(Number(obj.step_index)) ? Math.trunc(Number(obj.step_index)) : events.length,
            conversationId: convId,
            isContinuation,
            role: isSynthetic ? "system" : "user",
            type: obj.type,
            text: redactSecrets(displayClean).slice(0, 8000),
            timestamp: ts || new Date(Math.trunc(st.mtimeMs)).toISOString(),
            status: obj.status || "DONE",
          });
        }
      } else if (
        obj.type === "PLANNER_RESPONSE" ||
        obj.type === "assistant" ||
        obj.source === "MODEL"
      ) {
        const responseText =
          typeof obj.response === "string"
            ? obj.response
            : typeof obj.content === "string"
              ? obj.content
              : typeof obj.text === "string"
                ? obj.text
                : "";
        if (responseText && obj.type !== "GENERIC") {
          lastMessage = cleanSnippet(responseText, 120);
        }
        if (!includeEvents) continue;

        const toolCalls = Array.isArray(obj.tool_calls)
          ? obj.tool_calls.slice(0, 20).map((tc) => summarizeToolCall(tc, obj.status))
          : [];
        const thinking = typeof obj.thinking === "string" ? obj.thinking.trim() : "";

        // Skip noisy raw tool output GENERIC lines unless they contain an error
        if (obj.type === "GENERIC" && obj.status !== "ERROR" && !obj.is_error) {
          continue;
        }
        if (!responseText && !thinking && toolCalls.length === 0 && obj.status !== "ERROR") {
          continue;
        }

        events.push({
          stepIndex: Number.isFinite(Number(obj.step_index)) ? Math.trunc(Number(obj.step_index)) : events.length,
          conversationId: convId,
          isContinuation,
          role: obj.status === "ERROR" || obj.is_error ? "error" : "assistant",
          type: obj.type || "PLANNER_RESPONSE",
          text: redactSecrets(responseText).slice(0, 8000),
          thinking: thinking ? redactSecrets(thinking).slice(0, 360) : null,
          model: obj.model || null,
          inputTokens: Number.isFinite(obj.input_tokens) ? Math.trunc(obj.input_tokens) : null,
          outputTokens: Number.isFinite(obj.output_tokens) ? Math.trunc(obj.output_tokens) : null,
          toolCalls,
          timestamp: ts || new Date(Math.trunc(st.mtimeMs)).toISOString(),
          status: obj.status || "DONE",
        });
      }
    }

    const workspacePath = inferWorkspaceFromRaw(raw, homeDir);
    const mtimeMs = Math.trunc(st.mtimeMs);
    const updatedAt = lastTs || new Date(mtimeMs).toISOString();

    const summaryObj = {
      id: convId,
      title: firstUserText || "Untitled session",
      lastMessage: lastMessage || firstUserText || null,
      model: lastModel,
      userTurns,
      totalErrors,
      workspacePath,
      projectName: workspacePath ? path.basename(workspacePath) : null,
      createdAt: firstTs || new Date(Math.trunc(st.birthtimeMs || mtimeMs)).toISOString(),
      updatedAt,
      day: localDateStr(updatedAt) || localDateStr(mtimeMs),
      mtimeMs,
      events: includeEvents ? events : undefined,
    };
    const cacheKey = `${convId}:${mtimeMs}:${st.size}:${includeEvents ? 1 : 0}:${isContinuation ? 1 : 0}`;
    if (transcriptCache.size >= MAX_TRANSCRIPT_CACHE) {
      const oldestKey = transcriptCache.keys().next().value;
      if (oldestKey) transcriptCache.delete(oldestKey);
    }
    transcriptCache.set(cacheKey, summaryObj);
    return {
      ...summaryObj,
      events: includeEvents ? events.slice(-maxEvents) : undefined,
    };
  }

  function normalizeConversation(conv, diskHint = null) {
    const meta = conv?.metadata || {};
    const ann = conv?.annotations || {};
    const state = conv?.state || {};
    const id = conv?.id || diskHint?.id;
    const pcMeta = id ? getLocalPcMetadata(id) : null;
    const title =
      (ann.title && String(ann.title).trim()) ||
      (pcMeta?.title && String(pcMeta.title).trim()) ||
      (state.summary && String(state.summary).trim()) ||
      diskHint?.title ||
      "Untitled session";

    const updatedAt = state.updateTime || diskHint?.updatedAt || meta.createTime || new Date().toISOString();
    const createdAt = meta.createTime || diskHint?.createdAt || updatedAt;
    const tags = [...new Set([...(Array.isArray(meta.tags) ? meta.tags : []), ...(Array.isArray(ann.tags) ? ann.tags : [])])];
    const genuineProjectId = isGenuineProjectId(meta.projectId)
      ? meta.projectId.trim()
      : pcMeta?.projectId || null;
    const wsTag = tags.find((t) => typeof t === "string" && t.startsWith("workspace:"));
    const tagProjectName = wsTag ? wsTag.slice("workspace:".length) : null;
    const resolvedWorkspace = diskHint?.workspacePath || pcMeta?.workspacePath || null;

    return {
      id,
      title: cleanSnippet(title, 120),
      summary: state.summary ? cleanSnippet(state.summary, 180) : pcMeta?.preview ? cleanSnippet(pcMeta.preview, 180) : null,
      lastMessage: diskHint?.lastMessage || (state.summary ? cleanSnippet(state.summary, 120) : null),
      status: normalizeRunState(state.runState),
      runState: state.runState || "RUN_STATE_IDLE",
      projectId: genuineProjectId,
      projectName:
        (resolvedWorkspace ? path.basename(resolvedWorkspace) : null) ||
        diskHint?.projectName ||
        tagProjectName ||
        (genuineProjectId ? `project-${genuineProjectId.slice(0, 8)}` : "general"),
      workspacePath: resolvedWorkspace,
      parentConversationId: meta.parentConversationId || pcMeta?.parentConversationId || null,
      rootConversationId: meta.rootConversationId || id,
      tags,
      pinned: Boolean(ann.pinned || pcMeta?.pinned),
      starred: Boolean(ann.starred || pcMeta?.starred),
      archived: Boolean(ann.archived || pcMeta?.archived),
      model: diskHint?.model || null,
      userTurns: diskHint?.userTurns ?? 0,
      totalErrors: diskHint?.totalErrors ?? 0,
      hasSwarm: hasSwarmDir(id),
      createdAt,
      updatedAt,
      day: localDateStr(updatedAt),
      source: conv ? "ls" : "disk",
    };
  }

  function scanDiskSessions({ limit = 50, includeSubagents = false } = {}) {
    if (!fs.existsSync(brainDir)) return [];
    let ents = [];
    try {
      ents = fs.readdirSync(brainDir, { withFileTypes: true });
    } catch {
      return [];
    }

    const candidates = [];
    for (const ent of ents) {
      if (!ent.isDirectory()) continue;
      const tPath = path.join(brainDir, ent.name, ".system_generated", "logs", "transcript.jsonl");
      try {
        const st = fs.statSync(tPath);
        if (st.size > 0) {
          candidates.push({ id: ent.name, mtimeMs: Math.trunc(st.mtimeMs) });
        }
      } catch {
        // no transcript
      }
    }
    candidates.sort((a, b) => b.mtimeMs - a.mtimeMs);

    const sessions = [];
    for (const cand of candidates.slice(0, Math.max(limit * 2, 80))) {
      let parsed = null;
      try {
        parsed = parseTranscriptSummary(cand.id, { includeEvents: false });
      } catch {
        continue;
      }
      if (!parsed) continue;
      if (!includeSubagents && parsed.userTurns === 0 && !hasSwarmDir(cand.id)) continue;
      sessions.push(normalizeConversation(null, parsed));
      if (sessions.length >= limit) break;
    }
    return sessions;
  }

  function matchesProjectFilter(session, filterValue) {
    if (!filterValue) return true;
    const raw = String(filterValue).trim();
    if (!raw) return true;
    const lower = raw.toLowerCase();
    const looksLikePath = raw.startsWith("/") || raw.includes("/") || raw.includes("\\");
    const normFilterPath = looksLikePath ? path.resolve(raw) : null;
    const filterBase = looksLikePath ? path.basename(normFilterPath).toLowerCase() : lower;

    if (session.projectId && session.projectId === raw) return true;
    if (session.workspacePath) {
      const normWs = path.resolve(session.workspacePath);
      if (normFilterPath && normWs === normFilterPath) return true;
      if (path.basename(normWs).toLowerCase() === filterBase) return true;
    }
    if (session.projectName && session.projectName.toLowerCase() === filterBase) return true;
    if (Array.isArray(session.tags) && session.tags.some((t) => String(t).toLowerCase() === `workspace:${filterBase}`)) {
      return true;
    }
    return false;
  }

  async function listSessions({
    limit = 50,
    includeArchived = false,
    project = null,
    projectId = null,
    workspace = null,
    parentConversationId = null,
    tag = null,
    q = null,
    status = null,
  } = {}) {
    const cappedLimit = Math.max(1, Math.min(100, Number(limit) || 50));
    const projectFilter = project || workspace || (!isGenuineProjectId(projectId) ? projectId : null);
    const genuineProjectIdFilter = isGenuineProjectId(projectId) ? String(projectId).trim() : null;
    const wideScan = Boolean(projectFilter || genuineProjectIdFilter);

    const rpcBody = {
      pageSize: wideScan ? 100 : cappedLimit,
      includeArchived: Boolean(includeArchived),
    };
    if (genuineProjectIdFilter && !projectFilter) {
      rpcBody.projectId = genuineProjectIdFilter;
    }
    if (parentConversationId !== null && parentConversationId !== undefined) {
      rpcBody.parentConversationId = String(parentConversationId);
    }
    if (tag) rpcBody.tags = [String(tag)];

    let sessions = [];
    let source = "disk";
    let lsConnected = false;

    const rpc = await callConversationRpc("ListConversations", rpcBody);
    if (rpc.ok && Array.isArray(rpc.data?.conversations)) {
      source = "ls";
      lsConnected = true;
      const hintCap = wideScan ? 100 : 40;
      const byId = new Map();
      rpc.data.conversations.forEach((conv, idx) => {
        let hint = null;
        if (idx < hintCap) {
          try {
            hint = parseTranscriptSummary(conv.id, { includeEvents: false });
          } catch {
            hint = null;
          }
        }
        const norm = normalizeConversation(conv, hint);
        byId.set(norm.id, norm);
      });

      // When filtering by project, also scan recent on-disk brain sessions (up to 120)
      // so older workspace sessions outside the top LS page are reliably discovered.
      if (wideScan) {
        const diskExtra = scanDiskSessions({ limit: 120 });
        for (const ds of diskExtra) {
          if (!byId.has(ds.id)) {
            byId.set(ds.id, ds);
          } else {
            const existing = byId.get(ds.id);
            if (!existing.workspacePath && ds.workspacePath) {
              existing.workspacePath = ds.workspacePath;
              existing.projectName = ds.projectName;
            }
            if (!existing.lastMessage && ds.lastMessage) existing.lastMessage = ds.lastMessage;
          }
        }
      }

      sessions = [...byId.values()].sort((a, b) =>
        String(b.updatedAt || "").localeCompare(String(a.updatedAt || ""))
      );
    } else {
      sessions = scanDiskSessions({ limit: wideScan ? 120 : cappedLimit });
    }

    if (projectFilter) {
      sessions = sessions.filter((s) => matchesProjectFilter(s, projectFilter));
    } else if (genuineProjectIdFilter) {
      sessions = sessions.filter((s) => matchesProjectFilter(s, genuineProjectIdFilter));
    }

    if (status && status !== "all") {
      if (status === "pinned") sessions = sessions.filter((s) => s.pinned);
      else if (status === "starred") sessions = sessions.filter((s) => s.starred);
      else if (status === "archived") sessions = sessions.filter((s) => s.archived);
      else sessions = sessions.filter((s) => s.status === status);
    }

    if (q) {
      const needle = String(q).toLowerCase();
      sessions = sessions.filter(
        (s) =>
          s.title.toLowerCase().includes(needle) ||
          (s.projectName && s.projectName.toLowerCase().includes(needle)) ||
          (s.summary && s.summary.toLowerCase().includes(needle)) ||
          (s.lastMessage && s.lastMessage.toLowerCase().includes(needle)) ||
          s.id.toLowerCase().includes(needle)
      );
    }

    const sliced = sessions.slice(0, cappedLimit);
    if (!projectFilter && !genuineProjectIdFilter && !q && (!status || status === "all")) {
      lastListedSessions = sliced;
    }

    return {
      sessions: sliced,
      total: sessions.length,
      source,
      lsConnected,
    };
  }

  async function getSessionDetail(sessionId, { maxEvents = 40, before = null } = {}) {
    assertSafeId(sessionId, "sessionId");
    const cappedLimit = Math.max(1, Math.min(400, Math.trunc(Number(maxEvents) || 40)));
    const [rpc, childRpc, contRpc] = await Promise.all([
      callConversationRpc("GetConversation", { conversationId: sessionId }),
      callConversationRpc("ListConversations", { parentConversationId: sessionId, pageSize: 30 }),
      callConversationRpc("ListConversations", { tags: [`continue:${sessionId}`], pageSize: 20 }),
    ]);

    let disk = null;
    try {
      disk = parseTranscriptSummary(sessionId, { includeEvents: true, maxEvents: 2000 });
    } catch {
      disk = null;
    }

    if (!rpc.ok && !disk) {
      return { ok: false, status: 404, error: `Session not found: ${sessionId}` };
    }

    const conv = rpc.ok ? rpc.data?.conversation || rpc.data : null;
    const session = normalizeConversation(conv, disk);
    const children =
      childRpc.ok && Array.isArray(childRpc.data?.conversations)
        ? childRpc.data.conversations.map((c) => normalizeConversation(c))
        : [];
    const swarm = session.hasSwarm ? readSingleSwarm(sessionId, { includeMessages: false }) : null;
    const outbox = readPromptOutbox(dataDir, { sessionId, limit: 30 });

    // Discover & merge linked continuation conversations chronologically so the user
    // sees one continuous chat history inside the same chat view.
    const contById = new Map();
    if (contRpc.ok && Array.isArray(contRpc.data?.conversations)) {
      for (const c of contRpc.data.conversations) {
        if (c?.id && c.id !== sessionId) contById.set(c.id, c);
      }
    }
    for (const ob of outbox) {
      if (ob.conversationId && ob.conversationId !== sessionId && !contById.has(ob.conversationId)) {
        contById.set(ob.conversationId, null);
      }
    }

    const continuations = [];
    const mergedEvents = [...(disk?.events || [])];

    if (contById.size > 0) {
      const contEntries = await Promise.all(
        [...contById.entries()].map(async ([cid, existingConv]) => {
          let cConv = existingConv;
          if (!cConv) {
            const cRpc = await callConversationRpc("GetConversation", { conversationId: cid });
            if (cRpc.ok) cConv = cRpc.data?.conversation || cRpc.data;
          }
          let cDisk = null;
          try {
            cDisk = parseTranscriptSummary(cid, {
              includeEvents: true,
              maxEvents: 80,
              isContinuation: true,
            });
          } catch {
            cDisk = null;
          }
          if (!cConv && !cDisk) return null;
          return {
            session: normalizeConversation(cConv, cDisk),
            events: cDisk?.events || [],
          };
        })
      );

      const validConts = contEntries
        .filter(Boolean)
        .sort((a, b) => String(a.session.createdAt || "").localeCompare(String(b.session.createdAt || "")));

      for (const item of validConts) {
        continuations.push({
          id: item.session.id,
          status: item.session.status,
          runState: item.session.runState,
          createdAt: item.session.createdAt,
          updatedAt: item.session.updatedAt,
          model: item.session.model,
        });
        for (const ev of item.events) {
          mergedEvents.push(ev);
        }
      }
    }

    const latestCont = continuations.length > 0 ? continuations[continuations.length - 1] : null;
    const activeConversationId = latestCont ? latestCont.id : sessionId;
    const activeStatus = latestCont ? latestCont.status : session.status;

    const totalEvents = mergedEvents.length;
    const beforeNum = before !== null && before !== undefined && String(before).trim() !== ""
      ? Number(before)
      : NaN;
    const endIdx = Number.isFinite(beforeNum)
      ? Math.max(0, Math.min(totalEvents, Math.trunc(beforeNum)))
      : totalEvents;
    const startIdx = Math.max(0, endIdx - cappedLimit);
    const pageEvents = mergedEvents.slice(startIdx, endIdx);

    return {
      ok: true,
      session,
      activeConversationId,
      activeStatus,
      continuations,
      events: pageEvents,
      totalEvents,
      oldestIndex: startIdx,
      hasMore: startIdx > 0,
      children,
      swarm,
      outbox,
    };
  }

  async function createSession({ title, prompt, model = "gemini-4-neon-high", effort = null, projectId, workspacePath, tags = [] } = {}) {
    // NEVER send a filesystem path as projectId to ConversationService/CreateConversation,
    // and NEVER silently hijack project-less mobile chats into whichever workspace ran link-ls!
    let effectiveProjectId = null;
    let effectiveWorkspace = workspacePath ? String(workspacePath).trim() : null;
    if (projectId && String(projectId).trim()) {
      const candidate = String(projectId).trim();
      if (isGenuineProjectId(candidate)) {
        effectiveProjectId = candidate;
      } else if (!effectiveWorkspace && (candidate.startsWith("/") || /^[a-zA-Z]:/.test(candidate))) {
        effectiveWorkspace = candidate;
      }
    }

    // If caller explicitly selected a workspace path without a projectId, resolve its
    // genuine Antigravity projectId if known so the chat lands in the chosen project.
    if (!effectiveProjectId && effectiveWorkspace) {
      try {
        const known = await resolveKnownWorkspaceDir(effectiveWorkspace);
        if (known?.projectId && isGenuineProjectId(known.projectId)) {
          effectiveProjectId = known.projectId.trim();
        }
      } catch {
        // non-fatal; keep workspace tag & prompt hint
      }
    }

    const wsName = effectiveWorkspace ? path.basename(effectiveWorkspace).replace(/[^a-zA-Z0-9._-]/g, "-") : null;
    const mergedTags = [
      ...new Set([
        "mobile",
        ...(wsName ? [`workspace:${wsName}`] : []),
        ...(Array.isArray(tags) ? tags : []),
      ]),
    ];

    const resolvedModel = resolveModelWithEffort(model || "gemini-4-neon-high", effort);
    const body = {
      model: resolvedModel,
      tags: mergedTags,
    };
    if (title && String(title).trim()) body.title = String(title).trim().slice(0, 140);
    if (effectiveProjectId) body.projectId = effectiveProjectId;

    if (prompt && String(prompt).trim()) {
      let promptText = String(prompt).trim();
      if (effectiveWorkspace && !effectiveProjectId && !promptText.includes(effectiveWorkspace)) {
        promptText = `[Workspace: ${effectiveWorkspace}]\n\n${promptText}`;
      }
      body.prompt = [{ text: promptText }];
    }

    let rpc = await callConversationRpc("CreateConversation", body);
    // Graceful model-tier fallback if Antigravity rejects an exotic model alias with 400
    if (!rpc.ok && rpc.status === 400 && !["pro", "flash", "flash_lite"].includes(body.model)) {
      const fallbackTier = /xhigh|high|opus|neon/i.test(body.model) ? "pro" : "flash";
      debugLog(dataDir, "ls", `CreateConversation rejected model=${body.model}; retrying with ${fallbackTier}`);
      rpc = await callConversationRpc("CreateConversation", { ...body, model: fallbackTier });
    }
    if (!rpc.ok) {
      debugLog(dataDir, "ls", `CreateConversation failed (status=${rpc.status}): ${rpc.error}`);
      return { ok: false, status: rpc.status || 503, error: rpc.error };
    }
    const conv = rpc.data?.conversation || rpc.data;
    const normalized = normalizeConversation(conv, effectiveWorkspace ? {
      workspacePath: effectiveWorkspace,
      projectName: path.basename(effectiveWorkspace),
    } : null);
    return { ok: true, status: 201, session: normalized };
  }

  async function updateSession(sessionId, patch = {}) {
    assertSafeId(sessionId, "sessionId");
    const annotations = {};
    if (typeof patch.title === "string") annotations.title = patch.title.trim().slice(0, 140);
    if (typeof patch.archived === "boolean") annotations.archived = patch.archived;
    if (typeof patch.pinned === "boolean") annotations.pinned = patch.pinned;
    if (typeof patch.starred === "boolean") annotations.starred = patch.starred;
    if (Array.isArray(patch.tags)) annotations.tags = patch.tags.map((t) => String(t).slice(0, 48));
    if (typeof patch.conversationGroupId === "string") {
      annotations.conversationGroupId = patch.conversationGroupId;
    }

    const rpc = await callConversationRpc("UpdateConversation", {
      conversationId: sessionId,
      annotations,
    });
    if (!rpc.ok) {
      return { ok: false, status: rpc.status || 503, error: rpc.error };
    }
    const conv = rpc.data?.conversation || rpc.data;
    return { ok: true, status: 200, session: normalizeConversation(conv) };
  }

  async function deleteSession(sessionId) {
    assertSafeId(sessionId, "sessionId");
    const rpc = await callConversationRpc("DeleteConversation", { conversationId: sessionId });
    if (!rpc.ok) {
      return { ok: false, status: rpc.status || 503, error: rpc.error };
    }
    return { ok: true, status: 200, deleted: true, id: sessionId };
  }

  /**
   * Honest follow-up prompt dispatch:
   * Antigravity's ConversationService exposes CreateConversation (not in-place message injection).
   * When LS is reachable, creates a linked continuation conversation inheriting projectId and
   * referencing the parent session context (`tags: ["mobile", "continue:<id>"]`).
   * When LS is unavailable, persists to local bridge outbox and reports `delivered: false`.
   */
  async function sendSessionPrompt(sessionId, { prompt, model = "gemini-4-neon-high", effort = null, workspacePath = null } = {}) {
    assertSafeId(sessionId, "sessionId");
    const cleanPrompt = String(prompt || "").trim();
    if (!cleanPrompt) {
      return { ok: false, status: 400, error: "Prompt text is required" };
    }

    const resolvedModel = resolveModelWithEffort(model || "gemini-4-neon-high", effort);
    const parentDetail = await getSessionDetail(sessionId, { maxEvents: 6 });
    const parentSession = parentDetail.ok ? parentDetail.session : null;
    const parentTitle = parentSession?.title || sessionId.slice(0, 8);
    const parentProjectId = isGenuineProjectId(parentSession?.projectId)
      ? parentSession.projectId
      : undefined;
    const effectiveWorkspace = workspacePath || parentSession?.workspacePath || null;

    // Preserve root continuation link if replying to a session that is already a continuation
    const existingContinueTags = (parentSession?.tags || []).filter(
      (t) => typeof t === "string" && t.startsWith("continue:")
    );

    const continuationLines = [
      `[Continuation of Antigravity session ${sessionId} ("${parentTitle}")]`,
    ];
    if (effectiveWorkspace && !parentProjectId) {
      continuationLines.push(`[Workspace: ${effectiveWorkspace}]`);
    }
    continuationLines.push("", cleanPrompt);

    const created = await createSession({
      title: `Continue: ${parentTitle}`.slice(0, 120),
      prompt: continuationLines.join("\n"),
      model: resolvedModel,
      projectId: parentProjectId,
      workspacePath: effectiveWorkspace,
      tags: ["mobile", `continue:${sessionId}`, ...existingContinueTags],
    });

    if (created.ok) {
      const outboxEntry = appendPromptOutbox(dataDir, {
        kind: "session_prompt",
        sessionId,
        text: cleanPrompt,
        model: resolvedModel,
        conversationId: created.session.id,
        delivered: true,
        mode: "continuation_conversation",
      });
      return {
        ok: true,
        status: 201,
        delivered: true,
        mode: "continuation_conversation",
        parentSessionId: sessionId,
        conversationId: created.session.id,
        activeConversationId: created.session.id,
        session: created.session,
        outboxId: outboxEntry.id,
        note: "Antigravity ConversationService does not support direct in-session injection; created a linked continuation conversation.",
      };
    }

    const queued = appendPromptOutbox(dataDir, {
      kind: "session_prompt",
      sessionId,
      text: cleanPrompt,
      model,
      conversationId: null,
      delivered: false,
      mode: "queued_outbox",
    });

    return {
      ok: true,
      status: 202,
      delivered: false,
      mode: "queued_outbox",
      parentSessionId: sessionId,
      conversationId: null,
      activeConversationId: sessionId,
      outboxId: queued.id,
      note: `Antigravity Language Server unavailable (${created.error}); prompt queued in local bridge outbox.`,
    };
  }

  function readSingleSwarm(swarmId, { includeMessages = true, since = 0, limit = 120 } = {}) {
    assertSafeId(swarmId, "swarmId");
    const swDir = assertInsideDir(
      brainDir,
      path.join(brainDir, swarmId, ".system_generated", "swarm")
    );
    if (!fs.existsSync(swDir)) return null;

    const swarmMeta = readJsonSafe(path.join(swDir, "swarm.json"), {});
    const membersDoc = readJsonSafe(path.join(swDir, "members.json"), {});
    const planDoc = readJsonSafe(path.join(swDir, "plan.json"), null);
    const boardPath = path.join(swDir, "board.jsonl");

    let latestMtimeMs = 0;
    for (const f of ["board.jsonl", "members.json", "plan.json", "swarm.json"]) {
      try {
        const st = fs.statSync(path.join(swDir, f));
        const fileMtime = Math.trunc(st.mtimeMs);
        if (fileMtime > latestMtimeMs) latestMtimeMs = fileMtime;
      } catch {
        // optional file
      }
    }

    const tasksMap =
      planDoc?.tasks && typeof planDoc.tasks === "object" && !Array.isArray(planDoc.tasks)
        ? planDoc.tasks
        : {};
    const rawMembers =
      membersDoc?.members && typeof membersDoc.members === "object" ? membersDoc.members : {};

    const members = Object.entries(rawMembers).map(([name, info]) => {
      const state = deriveMemberState(info);
      return {
        name,
        conversationId: info.conversation_id || null,
        role: info.role || (name === "coordinator" ? "coordinator" : "worker"),
        state,
        phase: info.phase || null,
        wakeMode: info.wake_mode || null,
        model: info.applied_model || info.model || info.desired_model || null,
        workspaceMode: info.workspace_mode || "inherit",
        lastReadSeq: Number.isFinite(info.last_read_seq) ? Math.trunc(info.last_read_seq) : 0,
        killed: Boolean(info.killed),
        task: tasksMap[name] || null,
      };
    });

    // Sort coordinator first, then working -> waiting -> stopped -> killed
    const stateRank = { working: 0, waiting: 1, stopped: 2, killed: 3 };
    members.sort((a, b) => {
      if (a.role === "coordinator" && b.role !== "coordinator") return -1;
      if (b.role === "coordinator" && a.role !== "coordinator") return 1;
      return (stateRank[a.state] ?? 9) - (stateRank[b.state] ?? 9) || a.name.localeCompare(b.name);
    });

    let messages = [];
    let messageCount = 0;
    let lastSeq = 0;

    if (fs.existsSync(boardPath)) {
      try {
        const rawBoard = readTailFile(boardPath, includeMessages ? MAX_BOARD_READ_BYTES : 32 * 1024);
        const lines = rawBoard.split("\n").filter(Boolean);
        const parsedAll = [];
        for (const line of lines) {
          try {
            const m = JSON.parse(line);
            const seq = Number.isFinite(Number(m.seq)) ? Math.trunc(Number(m.seq)) : 0;
            if (seq > lastSeq) lastSeq = seq;
            parsedAll.push({
              seq,
              agent: m.agent || "unknown",
              text: redactSecrets(m.text || ""),
              time: m.time || null,
              kind: m.kind || "message",
              mentions: extractMentions(m.text || ""),
              source: "board",
            });
          } catch {
            // skip truncated/malformed line
          }
        }
        messageCount = Math.max(lastSeq, parsedAll.length);
        if (includeMessages) {
          const sinceNum = Number(since) || 0;
          messages = parsedAll.filter((m) => m.seq > sinceNum).slice(-limit);
        }
      } catch {
        // ignore
      }
    }

    const activeCount = members.filter((m) => m.state === "working").length;
    const ageMs = latestMtimeMs ? Date.now() - latestMtimeMs : Infinity;
    let status = "completed";
    if (activeCount > 0 && ageMs < 30 * 60 * 1000) status = "active";
    else if (ageMs < 15 * 60 * 1000) status = "idle";

    const title =
      membersDoc?.title ||
      planDoc?.goal?.title ||
      `Swarm ${swarmId.slice(0, 8)}`;

    const safeThreads = Array.isArray(planDoc?.threads)
      ? planDoc.threads
          .filter((t) => t && typeof t === "object")
          .map((t) => ({
            id: typeof t.id === "string" ? t.id : "",
            title: typeof t.title === "string" ? t.title : null,
            goal: typeof t.goal === "string" ? t.goal : null,
            tasks: Array.isArray(t.tasks) ? t.tasks.map((item) => String(item)) : [],
          }))
      : [];

    const summary = {
      id: swarmId,
      title: String(title).slice(0, 140),
      goal: planDoc?.goal
        ? { title: planDoc.goal.title || null, line: planDoc.goal.line || null }
        : null,
      threads: safeThreads,
      tasks: tasksMap,
      createdAt: swarmMeta?.created_at || (latestMtimeMs ? new Date(latestMtimeMs).toISOString() : null),
      updatedAt: latestMtimeMs ? new Date(latestMtimeMs).toISOString() : null,
      mtimeMs: Math.trunc(latestMtimeMs),
      status,
      activeCount,
      memberCount: members.length,
      messageCount,
      lastSeq,
      members,
    };

    if (!includeMessages) return summary;
    const outbox = readPromptOutbox(dataDir, { swarmId, limit: 30 });
    return { swarm: summary, messages, outbox };
  }

  function listSwarms({ limit = 30 } = {}) {
    if (!fs.existsSync(brainDir)) return { swarms: [], total: 0 };
    let ents = [];
    try {
      ents = fs.readdirSync(brainDir, { withFileTypes: true });
    } catch {
      return { swarms: [], total: 0 };
    }

    const discovered = [];
    for (const ent of ents) {
      if (!ent.isDirectory()) continue;
      const swDir = path.join(brainDir, ent.name, ".system_generated", "swarm");
      const membersFile = path.join(swDir, "members.json");
      const boardFile = path.join(swDir, "board.jsonl");
      let mtimeMs = 0;
      try {
        if (fs.existsSync(boardFile)) mtimeMs = Math.max(mtimeMs, Math.trunc(fs.statSync(boardFile).mtimeMs));
        if (fs.existsSync(membersFile)) mtimeMs = Math.max(mtimeMs, Math.trunc(fs.statSync(membersFile).mtimeMs));
      } catch {
        continue;
      }
      if (mtimeMs > 0) {
        discovered.push({ id: ent.name, mtimeMs });
      }
    }

    discovered.sort((a, b) => b.mtimeMs - a.mtimeMs);
    const capped = Math.max(1, Math.min(60, Number(limit) || 30));
    const swarms = [];
    for (const item of discovered.slice(0, capped)) {
      try {
        const sw = readSingleSwarm(item.id, { includeMessages: false });
        if (sw) swarms.push(sw);
      } catch {
        // skip unreadable swarm dir
      }
    }

    return { swarms, total: discovered.length };
  }

  function getSwarmDetail(swarmId, { since = 0, limit = 120 } = {}) {
    assertSafeId(swarmId, "swarmId");
    const detail = readSingleSwarm(swarmId, { includeMessages: true, since, limit });
    if (!detail) {
      return { ok: false, status: 404, error: `Swarm not found: ${swarmId}` };
    }
    return { ok: true, ...detail };
  }

  /**
   * Honest mobile swarm message relay:
   * Never mutates Antigravity's internal `.system_generated/swarm/board.jsonl`.
   * Records the message in the bridge outbox and, when LS is available, spawns a
   * linked dispatch conversation tagged `["mobile", "swarm:<id>"]`.
   */
  async function postSwarmMessage(
    swarmId,
    { text, target = "coordinator", sender = "mobile-user", dispatchConversation = true } = {}
  ) {
    assertSafeId(swarmId, "swarmId");
    const cleanText = String(text || "").trim();
    if (!cleanText) {
      return { ok: false, status: 400, error: "Message text is required" };
    }
    const existing = readSingleSwarm(swarmId, { includeMessages: false });
    if (!existing) {
      return { ok: false, status: 404, error: `Swarm not found: ${swarmId}` };
    }

    const safeTarget = String(target || "coordinator").replace(/^@/, "").slice(0, 32) || "coordinator";
    let conversationId = null;
    let delivered = false;
    let mode = "queued_outbox";
    let note = "Saved to mobile bridge swarm outbox (read-only swarm board protection).";

    if (dispatchConversation && getLsEndpoint()) {
      const relayPrompt = [
        `[Mobile Swarm Message for "${existing.title}" (${swarmId}) -> @${safeTarget}]`,
        "",
        cleanText,
      ].join("\n");
      const created = await createSession({
        title: `Swarm @${safeTarget}: ${cleanText.slice(0, 60)}`,
        prompt: relayPrompt,
        model: "flash",
        tags: ["mobile", `swarm:${swarmId}`],
      });
      if (created.ok) {
        conversationId = created.session.id;
        delivered = true;
        mode = "continuation_conversation";
        note = "Antigravity does not expose a direct external board-write RPC; recorded in mobile outbox and started a linked relay conversation.";
      }
    }

    const message = appendPromptOutbox(dataDir, {
      kind: "swarm_message",
      swarmId,
      target: safeTarget,
      sender: String(sender || "mobile-user").slice(0, 48),
      text: cleanText,
      conversationId,
      delivered,
      mode,
    });

    debugLog(dataDir, "swarm", `Mobile message for swarm ${swarmId} -> @${safeTarget} (${mode})`);

    return {
      ok: true,
      status: delivered ? 201 : 202,
      delivered,
      mode,
      swarmId,
      target: safeTarget,
      conversationId,
      message,
      note,
    };
  }

  async function listProjects({ forceRefresh = false } = {}) {
    const now = Date.now();
    if (!forceRefresh && projectsCache.data && now - projectsCache.ts < PROJECTS_CACHE_TTL_MS) {
      return projectsCache.data;
    }

    const [{ sessions: lsSessions }, diskSessions] = await Promise.all([
      listSessions({ limit: 100, includeArchived: false }),
      Promise.resolve(scanDiskSessions({ limit: 120 })),
    ]);

    const mergedById = new Map();
    for (const s of lsSessions) mergedById.set(s.id, s);
    for (const ds of diskSessions) {
      if (!mergedById.has(ds.id)) {
        mergedById.set(ds.id, ds);
      } else {
        const cur = mergedById.get(ds.id);
        if (!cur.workspacePath && ds.workspacePath) {
          cur.workspacePath = ds.workspacePath;
          cur.projectName = ds.projectName;
        }
        if (!cur.lastMessage && ds.lastMessage) cur.lastMessage = ds.lastMessage;
      }
    }
    const allSessions = [...mergedById.values()].sort((a, b) =>
      String(b.updatedAt || "").localeCompare(String(a.updatedAt || ""))
    );

    const byPath = new Map();

    const addWorkspace = (dirPath, { projectId = null, session = null } = {}) => {
      if (!dirPath) return;
      const resolved = path.resolve(dirPath);
      try {
        if (!fs.statSync(resolved).isDirectory()) return;
      } catch {
        return;
      }
      const genuinePid = isGenuineProjectId(projectId) ? projectId.trim() : null;
      if (!byPath.has(resolved)) {
        byPath.set(resolved, {
          id: resolved,
          projectId: genuinePid,
          name: path.basename(resolved),
          path: resolved,
          sessionCount: 0,
          runningCount: 0,
          lastActivityAt: null,
          recentSessionIds: [],
          sessionsPreview: [],
        });
      }
      const entry = byPath.get(resolved);
      if (genuinePid && !entry.projectId) entry.projectId = genuinePid;
      if (session) {
        entry.sessionCount++;
        if (session.status === "running") entry.runningCount++;
        if (!entry.lastActivityAt || (session.updatedAt && session.updatedAt > entry.lastActivityAt)) {
          entry.lastActivityAt = session.updatedAt;
        }
        if (entry.recentSessionIds.length < 20) {
          entry.recentSessionIds.push(session.id);
        }
        if (entry.sessionsPreview.length < 5) {
          entry.sessionsPreview.push({
            id: session.id,
            title: session.title,
            status: session.status,
            updatedAt: session.updatedAt,
            userTurns: session.userTurns,
            lastMessage: session.lastMessage || session.summary || null,
          });
        }
      }
    };

    if (defaultWorkspace) {
      addWorkspace(defaultWorkspace, { projectId: null });
    }

    for (const s of allSessions) {
      if (s.workspacePath) {
        addWorkspace(s.workspacePath, {
          projectId: s.projectId,
          session: s,
        });
      }
    }

    const projects = [];
    for (const entry of [...byPath.values()].slice(0, 20)) {
      const git = gitProbe(entry.path);
      projects.push({ ...entry, ...git });
    }

    projects.sort((a, b) => {
      if (b.runningCount !== a.runningCount) return b.runningCount - a.runningCount;
      if (b.sessionCount !== a.sessionCount) return b.sessionCount - a.sessionCount;
      return String(b.lastActivityAt || "").localeCompare(String(a.lastActivityAt || ""));
    });

    const result = { projects, total: projects.length };
    projectsCache = { ts: now, data: result };
    return result;
  }

  async function listAgents() {
    const { swarms } = listSwarms({ limit: 12 });
    const agents = [];
    const seenConvIds = new Set();

    for (const sw of swarms) {
      for (const m of sw.members) {
        if (m.conversationId) seenConvIds.add(m.conversationId);
        agents.push({
          id: `${sw.id}:${m.name}`,
          name: m.name,
          conversationId: m.conversationId,
          parentId: sw.id,
          swarmId: sw.id,
          swarmTitle: sw.title,
          role: m.role,
          type: "swarm-worker",
          state: m.state,
          model: m.model,
          task: m.task,
          workspaceMode: m.workspaceMode,
          updatedAt: sw.updatedAt,
        });
      }
    }

    const { sessions } = await listSessions({ limit: 50, includeArchived: false });
    for (const s of sessions) {
      if (s.parentConversationId && !seenConvIds.has(s.id)) {
        agents.push({
          id: s.id,
          name: s.title.slice(0, 48),
          conversationId: s.id,
          parentId: s.parentConversationId,
          swarmId: null,
          swarmTitle: null,
          role: "subagent",
          type: "subagent",
          state: s.status === "running" ? "working" : "waiting",
          model: s.model,
          task: s.summary || s.title,
          workspaceMode: "inherit",
          updatedAt: s.updatedAt,
        });
      }
    }

    const rank = { working: 0, running: 0, waiting: 1, idle: 1, stopped: 2, killed: 3 };
    agents.sort((a, b) => {
      const rDiff = (rank[a.state] ?? 9) - (rank[b.state] ?? 9);
      if (rDiff !== 0) return rDiff;
      return String(b.updatedAt || "").localeCompare(String(a.updatedAt || ""));
    });

    return { agents, total: agents.length };
  }

  function scanDiskPluginsAndSkills() {
    const plugins = [];
    const pluginsDir = path.join(configDir, "plugins");
    if (fs.existsSync(pluginsDir)) {
      try {
        for (const ent of fs.readdirSync(pluginsDir, { withFileTypes: true })) {
          if (!ent.isDirectory() && !ent.isSymbolicLink()) continue;
          const pDir = path.join(pluginsDir, ent.name);
          const manifest = readJsonSafe(path.join(pDir, "plugin.json"), null);
          const skills = [];
          const skDir = path.join(pDir, "skills");
          if (fs.existsSync(skDir)) {
            try {
              for (const sk of fs.readdirSync(skDir, { withFileTypes: true })) {
                if (!sk.isDirectory()) continue;
                const skFile = path.join(skDir, sk.name, "SKILL.md");
                if (!fs.existsSync(skFile)) continue;
                const fm = parseFrontmatterNameDesc(skFile);
                skills.push({
                  name: fm.name || sk.name,
                  description: fm.description || "",
                });
              }
            } catch {
              // ignore
            }
          }
          plugins.push({
            name: manifest?.name || ent.name,
            displayName: manifest?.displayName || manifest?.name || ent.name,
            version: manifest?.version || null,
            description: manifest?.description || "",
            path: pDir,
            isGlobal: true,
            enabled: true,
            skillCount: skills.length,
            skills,
          });
        }
      } catch {
        // ignore
      }
    }

    const standaloneSkills = [];
    const skillsDir = path.join(configDir, "skills");
    if (fs.existsSync(skillsDir)) {
      try {
        for (const ent of fs.readdirSync(skillsDir, { withFileTypes: true })) {
          if (!ent.isDirectory() && !ent.isSymbolicLink()) continue;
          const skFile = path.join(skillsDir, ent.name, "SKILL.md");
          if (!fs.existsSync(skFile)) continue;
          const fm = parseFrontmatterNameDesc(skFile);
          standaloneSkills.push({
            name: fm.name || ent.name,
            description: fm.description || "",
          });
        }
      } catch {
        // ignore
      }
    }

    return { source: "disk", plugins, standaloneSkills };
  }

  async function listPlugins() {
    const rpc = await callLanguageServerRpc("GetAllPlugins", {});
    const disk = scanDiskPluginsAndSkills();
    if (!rpc.ok || !Array.isArray(rpc.data?.plugins)) {
      return disk;
    }

    const plugins = rpc.data.plugins.map((p) => {
      const skills = Array.isArray(p.skills)
        ? p.skills.map((s) => ({
            name: s.name || "unnamed",
            description: String(s.description || "").slice(0, 220),
          }))
        : [];
      return {
        name: p.name || "unknown",
        displayName: p.displayName || p.name || "unknown",
        version: p.version || null,
        description: String(p.description || "").slice(0, 240),
        path: p.path || null,
        isGlobal: Boolean(p.isGlobal),
        enabled: p.disabled !== true,
        skillCount: skills.length,
        skills,
      };
    });

    return {
      source: "ls",
      plugins,
      standaloneSkills: disk.standaloneSkills,
    };
  }

  function readMcpToolSchemas(serverName) {
    const mcpSchemaDir = path.join(appDataDir, "mcp");
    if (!fs.existsSync(mcpSchemaDir)) return { tools: [], lastSeenAt: null };
    let targetDir;
    try {
      assertSafeId(serverName, "mcpServerName");
      targetDir = assertInsideDir(mcpSchemaDir, path.join(mcpSchemaDir, serverName));
      if (!fs.statSync(targetDir).isDirectory()) return { tools: [], lastSeenAt: null };
    } catch {
      return { tools: [], lastSeenAt: null };
    }

    const tools = [];
    let latestMtimeMs = 0;
    try {
      for (const ent of fs.readdirSync(targetDir, { withFileTypes: true })) {
        if (!ent.isFile() || !ent.name.endsWith(".json")) continue;
        const full = path.join(targetDir, ent.name);
        try {
          const st = fs.statSync(full);
          const fileMtime = Math.trunc(st.mtimeMs);
          if (fileMtime > latestMtimeMs) latestMtimeMs = fileMtime;
          const doc = readJsonSafe(full, null);
          if (!doc) continue;
          tools.push({
            name: String(doc.name || ent.name.replace(/\.json$/, "")),
            description: String(doc.description || "").slice(0, 180),
          });
        } catch {
          // skip unreadable tool file
        }
      }
    } catch {
      return { tools: [], lastSeenAt: null };
    }
    tools.sort((a, b) => a.name.localeCompare(b.name));
    return {
      tools,
      lastSeenAt: latestMtimeMs ? new Date(latestMtimeMs).toISOString() : null,
    };
  }

  /**
   * Discovers configured MCP servers strictly from documented user-owned local files:
   * - ~/.gemini/config/mcp_config.json
   * - Enabled plugins' mcp_config.json (~/.gemini/config/plugins/* & official GetAllPlugins paths)
   * - Discovered tool schema caches under ~/.gemini/antigravity/mcp/<server>/*.json
   * NEVER reads or returns server `env` secrets or auth headers.
   */
  async function listMcpServers() {
    const byName = new Map();

    const addConfiguredServer = (fullName, { originalName, pluginName = null, pluginVersion = null, isGlobal = true, spec = {} }) => {
      const transport = spec?.serverUrl || spec?.url ? "http" : "stdio";
      const disabled = spec?.disabled === true;
      if (!byName.has(fullName)) {
        byName.set(fullName, {
          name: fullName,
          originalName: originalName || fullName,
          pluginName,
          pluginVersion,
          isGlobal,
          transport,
          disabled,
        });
      }
    };

    // 1. User global ~/.gemini/config/mcp_config.json
    const userMcpCfg = readJsonSafe(path.join(configDir, "mcp_config.json"), null);
    if (userMcpCfg?.mcpServers && typeof userMcpCfg.mcpServers === "object") {
      for (const [serverKey, spec] of Object.entries(userMcpCfg.mcpServers)) {
        addConfiguredServer(serverKey, { originalName: serverKey, isGlobal: true, spec });
      }
    }

    // 2. Installed/enabled plugins' mcp_config.json (via official GetAllPlugins + ~/.gemini/config/plugins/)
    const pluginsRes = await listPlugins();
    const seenPluginDirs = new Set();
    for (const p of pluginsRes.plugins || []) {
      if (!p.path) continue;
      const pDir = String(p.path).replace(/^file:\/\//i, "");
      if (seenPluginDirs.has(pDir)) continue;
      seenPluginDirs.add(pDir);
      const pMcpCfg = readJsonSafe(path.join(pDir, "mcp_config.json"), null);
      if (pMcpCfg?.mcpServers && typeof pMcpCfg.mcpServers === "object") {
        for (const [serverKey, spec] of Object.entries(pMcpCfg.mcpServers)) {
          const namespaced = p.name ? `${p.name}_${serverKey}` : serverKey;
          addConfiguredServer(namespaced, {
            originalName: serverKey,
            pluginName: p.name || null,
            pluginVersion: p.version || null,
            isGlobal: Boolean(p.isGlobal),
            spec: { ...spec, disabled: spec?.disabled === true || p.enabled === false },
          });
        }
      }
    }

    // 3. Discovered tool schema directories under ~/.gemini/antigravity/mcp/<server>/
    const mcpSchemaRoot = path.join(appDataDir, "mcp");
    if (fs.existsSync(mcpSchemaRoot)) {
      try {
        for (const ent of fs.readdirSync(mcpSchemaRoot, { withFileTypes: true })) {
          if (!ent.isDirectory()) continue;
          if (!byName.has(ent.name)) {
            addConfiguredServer(ent.name, { originalName: ent.name, isGlobal: true, spec: {} });
          }
        }
      } catch {
        // ignore
      }
    }

    const servers = [];
    for (const entry of byName.values()) {
      const { tools, lastSeenAt } = readMcpToolSchemas(entry.name);
      const ready = !entry.disabled && tools.length > 0;
      const status = entry.disabled ? "DISABLED" : ready ? "READY" : "CONFIGURED";
      servers.push({
        name: entry.name,
        originalName: entry.originalName,
        pluginName: entry.pluginName,
        pluginVersion: entry.pluginVersion,
        isGlobal: entry.isGlobal,
        transport: entry.transport,
        status,
        ready,
        toolCount: tools.length,
        tools,
        lastSeenAt,
        error: null,
      });
    }

    servers.sort((a, b) => Number(b.ready) - Number(a.ready) || a.name.localeCompare(b.name));
    return {
      source: "local-config",
      lsConnected: Boolean(lastLsReachable ?? getLsEndpoint()),
      servers,
    };
  }

  async function refreshMcpServers(serverName = "") {
    const payload = serverName ? { serverName: String(serverName) } : {};
    const rpc = await callLanguageServerRpc("RefreshMcpServers", payload);
    if (!rpc.ok) {
      return { ok: false, status: rpc.status || 503, error: rpc.error };
    }
    const fresh = await listMcpServers();
    return { ok: true, status: 200, refreshed: serverName || "all", ...fresh };
  }

  function listModels() {
    const map = new Map();
    for (const m of DEFAULT_ANTIGRAVITY_MODELS) {
      map.set(m.id, {
        ...m,
        efforts: [...m.efforts],
      });
    }

    // Merge any additional real model IDs observed in local swarm rosters
    const observedIds = new Set();
    try {
      const swarms = listSwarms({ limit: 15 }).swarms || [];
      for (const sw of swarms) {
        for (const mem of sw.members || []) {
          if (mem.model && typeof mem.model === "string") observedIds.add(mem.model.trim());
        }
      }
    } catch {
      // ignore local scan errors
    }

    for (const rawId of observedIds) {
      if (!rawId || rawId.includes("/") || rawId.includes(" ") || rawId.length > 64) continue;
      const lower = rawId.toLowerCase();
      if (lower === "pro" || lower === "flash" || lower === "flash_lite" || lower.includes("-tiered-")) {
        continue;
      }
      const match = EFFORT_SUFFIX_RE.exec(rawId);
      const baseId = (match ? match[1] : rawId).toLowerCase();
      const effort = match ? match[2].toLowerCase() : "";
      if (map.has(baseId)) {
        const entry = map.get(baseId);
        if (effort && !entry.efforts.includes(effort)) {
          entry.efforts.push(effort);
          entry.efforts.sort((a, b) => EFFORT_ORDER.indexOf(a) - EFFORT_ORDER.indexOf(b));
        }
      } else {
        map.set(baseId, {
          id: baseId,
          label: formatDiscoveredModelLabel(baseId),
          provider: inferModelProvider(baseId),
          subtitle: "Detected from local Antigravity sessions",
          efforts: effort ? [effort] : [],
          defaultEffort: effort,
        });
      }
    }

    return {
      models: [...map.values()],
      defaultModel: "gemini-4-neon-high",
      efforts: [...EFFORT_ORDER],
    };
  }

  async function getOverview({ hostName, devicesCount = 0, alertsCount = 0, uptimeSec = 0 } = {}) {
    const [sessRes, projectsRes, pluginsRes, mcpRes] = await Promise.all([
      listSessions({ limit: 40, includeArchived: false }),
      listProjects(),
      listPlugins(),
      listMcpServers(),
    ]);
    const swarmsRes = listSwarms({ limit: 20 });
    const modelsRes = listModels();

    const runningSessions = sessRes.sessions.filter((s) => s.status === "running");
    const activeSwarms = swarmsRes.swarms.filter((sw) => sw.status === "active" || sw.activeCount > 0);
    const agentsWorking = swarmsRes.swarms.reduce((acc, sw) => acc + (sw.activeCount || 0), 0);
    const mcpReady = mcpRes.servers.filter((s) => s.ready).length;

    return {
      hostName: hostName || os.hostname().replace(/\.local$/i, ""),
      lsConnected: Boolean(sessRes.lsConnected || mcpRes.lsConnected),
      lsAddressConfigured: Boolean(getLsEndpoint()),
      lsVersion,
      uptimeSec,
      counts: {
        sessionsTotal: sessRes.total,
        sessionsRunning: runningSessions.length,
        swarmsTotal: swarmsRes.total,
        swarmsActive: activeSwarms.length,
        agentsWorking,
        projectsTotal: projectsRes.total,
        pluginsTotal: pluginsRes.plugins.length,
        skillsTotal:
          pluginsRes.plugins.reduce((n, p) => n + (p.skillCount || 0), 0) +
          (pluginsRes.standaloneSkills?.length || 0),
        mcpReady,
        mcpTotal: mcpRes.servers.length,
        devicesPaired: devicesCount,
        alertsCount,
      },
      models: modelsRes.models,
      defaultModel: modelsRes.defaultModel,
      activeSessions: runningSessions.slice(0, 6),
      activeSwarms: activeSwarms.slice(0, 5),
      updatedAt: new Date().toISOString(),
    };
  }

  async function resolveKnownWorkspaceDir(projectQuery) {
    const q = String(projectQuery || "").trim();
    if (!q) return null;
    const { projects } = await listProjects();
    const qLower = q.toLowerCase();
    const match = projects.find(
      (p) =>
        p.id === q ||
        p.path === q ||
        (p.projectId && p.projectId === q) ||
        p.name.toLowerCase() === qLower
    );
    return match || null;
  }

  function buildWorkspaceDiff(repoRoot, projectName, { file = null } = {}) {
    if (!repoRoot || !fs.existsSync(repoRoot)) {
      return { ok: false, status: 404, error: "Workspace directory not found" };
    }
    const gitMeta = gitProbe(repoRoot);
    if (!gitMeta.isGit) {
      return {
        ok: true,
        isGit: false,
        projectName: projectName || path.basename(repoRoot),
        workspacePath: repoRoot,
        branch: null,
        totalFiles: 0,
        totalAdditions: 0,
        totalDeletions: 0,
        files: [],
      };
    }

    const hasHead = execGitSafe(repoRoot, ["rev-parse", "--verify", "HEAD"]).ok;

    // Single-file unified diff mode
    if (file && String(file).trim()) {
      const safe = validateSafeRepoRelPath(repoRoot, String(file).trim());
      if (!safe) {
        return { ok: false, status: 400, error: "Invalid file path" };
      }
      if (isSensitiveDiffPath(safe.relPath)) {
        return {
          ok: true,
          projectName: projectName || path.basename(repoRoot),
          workspacePath: repoRoot,
          branch: gitMeta.branch,
          path: safe.relPath,
          status: "M",
          additions: 0,
          deletions: 0,
          binary: false,
          sensitive: true,
          truncated: false,
          diff: "",
        };
      }

      const stCheck = execGitSafe(repoRoot, ["status", "--porcelain=v1", "-z", "-uall", "--", safe.relPath]);
      const parsedEntry = parsePorcelainStatus(stCheck.stdout)[0] || null;
      const status = parsedEntry?.status || "M";

      if (status === "U") {
        const untracked = inspectUntrackedFile(safe.fullPath, safe.relPath, { includeDiff: true });
        return {
          ok: true,
          projectName: projectName || path.basename(repoRoot),
          workspacePath: repoRoot,
          branch: gitMeta.branch,
          path: safe.relPath,
          status: "U",
          additions: untracked.additions,
          deletions: 0,
          binary: untracked.binary,
          sensitive: false,
          truncated: untracked.truncated,
          diff: untracked.diff,
        };
      }

      const diffArgs = hasHead
        ? ["diff", "--no-color", "-U3", "HEAD", "--", safe.relPath]
        : ["diff", "--no-color", "-U3", "--cached", "--", safe.relPath];
      let diffRun = execGitSafe(repoRoot, diffArgs);
      if ((!diffRun.ok || !diffRun.stdout) && !hasHead) {
        diffRun = execGitSafe(repoRoot, ["diff", "--no-color", "-U3", "--", safe.relPath]);
      }

      const rawDiff = diffRun.stdout || "";
      const isBinary =
        /^Binary files .* differ$/m.test(rawDiff) || /^GIT binary patch$/m.test(rawDiff);
      const numRun = hasHead
        ? execGitSafe(repoRoot, ["diff", "--numstat", "HEAD", "--", safe.relPath])
        : execGitSafe(repoRoot, ["diff", "--numstat", "--cached", "--", safe.relPath]);
      const stats = parseNumstatMap(numRun.stdout).get(safe.relPath) || {
        additions: 0,
        deletions: 0,
        binary: isBinary,
      };

      const cleanDiff = isBinary ? "" : redactSecrets(rawDiff);
      const truncated = cleanDiff.length > MAX_DIFF_BYTES;
      return {
        ok: true,
        projectName: projectName || path.basename(repoRoot),
        workspacePath: repoRoot,
        branch: gitMeta.branch,
        path: safe.relPath,
        oldPath: parsedEntry?.oldPath || null,
        status,
        additions: stats.additions,
        deletions: stats.deletions,
        binary: isBinary || stats.binary,
        sensitive: false,
        truncated,
        diff: truncated ? cleanDiff.slice(0, MAX_DIFF_BYTES) : cleanDiff,
      };
    }

    // Full workspace changed-files summary mode
    const porcelain = execGitSafe(repoRoot, ["status", "--porcelain=v1", "-z", "-uall"]);
    const entries = parsePorcelainStatus(porcelain.stdout);

    let numstatMap = new Map();
    if (hasHead) {
      const ns = execGitSafe(repoRoot, ["diff", "--numstat", "HEAD"]);
      numstatMap = parseNumstatMap(ns.stdout);
    } else {
      const nsStaged = execGitSafe(repoRoot, ["diff", "--numstat", "--cached"]);
      const nsUnstaged = execGitSafe(repoRoot, ["diff", "--numstat"]);
      numstatMap = parseNumstatMap(`${nsStaged.stdout}\n${nsUnstaged.stdout}`);
    }

    let totalAdditions = 0;
    let totalDeletions = 0;
    const files = [];

    for (const ent of entries.slice(0, MAX_DIFF_FILES)) {
      const sensitive = isSensitiveDiffPath(ent.path);
      let additions = 0;
      let deletions = 0;
      let binary = false;

      if (ent.status === "U") {
        if (!sensitive) {
          const safe = validateSafeRepoRelPath(repoRoot, ent.path);
          if (safe) {
            const info = inspectUntrackedFile(safe.fullPath, safe.relPath, { includeDiff: false });
            additions = info.additions;
            binary = info.binary;
          }
        }
      } else {
        const st = numstatMap.get(ent.path);
        if (st) {
          additions = st.additions;
          deletions = st.deletions;
          binary = st.binary;
        }
      }

      totalAdditions += additions;
      totalDeletions += deletions;
      files.push({
        path: ent.path,
        oldPath: ent.oldPath || null,
        status: ent.status,
        staged: ent.staged,
        unstaged: ent.unstaged,
        additions,
        deletions,
        binary,
        sensitive,
      });
    }

    const statusRank = { M: 0, A: 1, R: 2, D: 3, U: 4 };
    files.sort((a, b) => (statusRank[a.status] ?? 9) - (statusRank[b.status] ?? 9) || a.path.localeCompare(b.path));

    return {
      ok: true,
      isGit: true,
      projectName: projectName || path.basename(repoRoot),
      workspacePath: repoRoot,
      branch: gitMeta.branch,
      totalFiles: entries.length,
      truncatedFiles: entries.length > MAX_DIFF_FILES,
      totalAdditions,
      totalDeletions,
      files,
    };
  }

  async function getProjectDiff(projectQuery, { file = null } = {}) {
    const match = await resolveKnownWorkspaceDir(projectQuery);
    if (!match || !match.path) {
      return { ok: false, status: 404, error: `Unknown project workspace: ${projectQuery}` };
    }
    return buildWorkspaceDiff(match.path, match.name, { file });
  }

  async function getSessionDiff(sessionId, { file = null } = {}) {
    assertSafeId(sessionId, "sessionId");
    const detail = await getSessionDetail(sessionId, { maxEvents: 4 });
    if (!detail.ok || !detail.session) {
      return { ok: false, status: detail.status || 404, error: detail.error || "Session not found" };
    }
    const wsPath = detail.session.workspacePath;
    if (!wsPath) {
      return {
        ok: true,
        isGit: false,
        projectName: detail.session.projectName || "general",
        workspacePath: "",
        branch: null,
        totalFiles: 0,
        totalAdditions: 0,
        totalDeletions: 0,
        files: [],
      };
    }
    // Enforce workspace stays inside user home directory
    const safeHome = fs.realpathSync(homeDir);
    let realWs = "";
    try {
      realWs = fs.realpathSync(wsPath);
    } catch {
      return { ok: false, status: 404, error: "Session workspace directory not found" };
    }
    if (!realWs.startsWith(safeHome + path.sep)) {
      return { ok: false, status: 403, error: "Workspace outside user home directory" };
    }
    return buildWorkspaceDiff(realWs, detail.session.projectName || path.basename(realWs), { file });
  }

  function resolveSafeLocalFile(rawInput) {
    let raw = String(rawInput || "").trim();
    if (!raw || raw.length > 1024 || raw.includes("\0")) {
      return { ok: false, status: 400, error: "Invalid file path" };
    }
    let startLine = null;
    let endLine = null;
    const hashIdx = raw.indexOf("#");
    if (hashIdx >= 0) {
      const frag = raw.slice(hashIdx + 1);
      raw = raw.slice(0, hashIdx);
      const lm = /^L?(\d+)(?:-L?(\d+))?$/i.exec(frag.trim());
      if (lm) {
        startLine = Math.max(1, Number(lm[1]));
        endLine = lm[2] ? Math.max(startLine, Number(lm[2])) : startLine;
      }
    }
    if (/^file:\/\//i.test(raw)) {
      raw = raw.replace(/^file:\/\//i, "");
      if (/^\/[a-zA-Z]:\//.test(raw)) raw = raw.slice(1);
    }
    try {
      raw = decodeURIComponent(raw);
    } catch {
      // keep raw if not percent-encoded
    }
    const colonLine = /^(.*?):(\d+)(?:-(\d+))?$/.exec(raw);
    if (colonLine && !fs.existsSync(raw) && fs.existsSync(colonLine[1])) {
      raw = colonLine[1];
      if (!startLine) {
        startLine = Math.max(1, Number(colonLine[2]));
        endLine = colonLine[3] ? Math.max(startLine, Number(colonLine[3])) : startLine;
      }
    }
    if (raw === "~" || raw.startsWith("~/")) {
      raw = path.join(homeDir, raw.slice(2));
    }
    if (!path.isAbsolute(raw)) {
      return { ok: false, status: 400, error: "Absolute file path required" };
    }
    let safeHome;
    let realPath;
    try {
      safeHome = fs.realpathSync(homeDir);
      realPath = fs.realpathSync(raw);
    } catch {
      return { ok: false, status: 404, error: "File not found on host" };
    }
    if (realPath !== safeHome && !realPath.startsWith(safeHome + path.sep)) {
      return { ok: false, status: 403, error: "Access denied: path outside user home directory" };
    }
    const relFromHome = path.relative(safeHome, realPath).replace(/\\/g, "/");
    if (isSensitiveDiffPath(relFromHome) || isSensitiveDiffPath(realPath)) {
      return { ok: false, status: 403, error: "Sensitive credential or secret file is blocked for security" };
    }
    let st;
    try {
      st = fs.statSync(realPath);
    } catch {
      return { ok: false, status: 404, error: "File not found" };
    }
    if (!st.isFile()) {
      return { ok: false, status: 400, error: "Path is a directory, not a file" };
    }
    return { ok: true, realPath, relFromHome, st, startLine, endLine };
  }

  function readLocalFilePreview(rawPath, { startLine: reqStart = null, endLine: reqEnd = null } = {}) {
    const resolved = resolveSafeLocalFile(rawPath);
    if (!resolved.ok) return resolved;
    const { realPath, st } = resolved;
    const name = path.basename(realPath);
    const ext = path.extname(name).toLowerCase();
    const imgMime = IMAGE_MIME_BY_EXT[ext] || null;
    if (imgMime) {
      return {
        ok: true,
        status: 200,
        kind: "image",
        name,
        path: realPath,
        mimeType: imgMime,
        size: Math.trunc(st.size),
        rawUrl: `/api/v1/files/raw?path=${encodeURIComponent(realPath)}`,
      };
    }

    const readLen = Math.min(st.size, MAX_FILE_PREVIEW_BYTES);
    let buf;
    try {
      const fd = fs.openSync(realPath, "r");
      try {
        buf = Buffer.alloc(readLen);
        if (readLen > 0) fs.readSync(fd, buf, 0, readLen, 0);
      } finally {
        fs.closeSync(fd);
      }
    } catch (err) {
      return { ok: false, status: 500, error: err?.message || "Unable to read file" };
    }

    // Binary heuristic: NUL byte in first 4KB
    const probeLen = Math.min(buf.length, 4096);
    for (let i = 0; i < probeLen; i++) {
      if (buf[i] === 0) {
        return {
          ok: true,
          status: 200,
          kind: "binary",
          name,
          path: realPath,
          mimeType: "application/octet-stream",
          size: Math.trunc(st.size),
          message: `Binary file (${Math.round(st.size / 1024)} KB) cannot be previewed as text.`,
        };
      }
    }

    const content = redactSecrets(buf.toString("utf8"));
    const totalLines = content ? content.split(/\r?\n/).length : 0;
    const startLine = Number.isFinite(Number(reqStart)) && Number(reqStart) > 0
      ? Math.trunc(Number(reqStart))
      : resolved.startLine;
    const endLine = Number.isFinite(Number(reqEnd)) && Number(reqEnd) > 0
      ? Math.trunc(Number(reqEnd))
      : resolved.endLine || startLine;

    return {
      ok: true,
      status: 200,
      kind: "text",
      name,
      path: realPath,
      language: LANG_BY_EXT[ext] || "text",
      size: Math.trunc(st.size),
      totalLines,
      startLine: startLine || null,
      endLine: endLine || null,
      content,
      truncated: st.size > MAX_FILE_PREVIEW_BYTES,
    };
  }

  function readLocalRawFile(rawPath) {
    const resolved = resolveSafeLocalFile(rawPath);
    if (!resolved.ok) return resolved;
    const { realPath, st } = resolved;
    const name = path.basename(realPath);
    const ext = path.extname(name).toLowerCase();
    const mimeType = IMAGE_MIME_BY_EXT[ext] || null;
    if (!mimeType) {
      return { ok: false, status: 415, error: "Raw preview only supports safe image formats" };
    }
    if (st.size > MAX_RAW_IMAGE_BYTES) {
      return { ok: false, status: 413, error: "Image exceeds 15 MB mobile preview limit" };
    }
    try {
      const buffer = fs.readFileSync(realPath);
      return { ok: true, status: 200, buffer, mimeType, name, size: buffer.length, isSvg: ext === ".svg" };
    } catch (err) {
      return { ok: false, status: 500, error: err?.message || "Unable to read image" };
    }
  }

  return {
    brainDir,
    getLsConfigured: () => Boolean(getLsEndpoint()),
    getLastLsReachable: () => lastLsReachable,
    getLastListedSessions: () => lastListedSessions,
    updateLsContext,
    probeLsHealth,
    callConversationRpc,
    callLanguageServerRpc,
    listModels,
    listSessions,
    getSessionDetail,
    getSessionDiff,
    readLocalFilePreview,
    readLocalRawFile,
    createSession,
    updateSession,
    deleteSession,
    sendSessionPrompt,
    listSwarms,
    getSwarmDetail,
    postSwarmMessage,
    listProjects,
    getProjectDiff,
    listAgents,
    listPlugins,
    listMcpServers,
    refreshMcpServers,
    getOverview,
  };
}
