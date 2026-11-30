#!/usr/bin/env node
/**
 * Antigravity Mobile — Zero-dependency stdio JSON-RPC 2.0 MCP Server + Antigravity MCP App host.
 * Node.js >= 18 ESM, zero external runtime dependencies.
 *
 * Strictly personal single-user companion using only documented Antigravity interfaces.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  getDataDir,
  ensureDir,
  getServerConfig,
  saveServerConfig,
  readJsonSafe,
  appendAlert,
  getAlerts,
  debugLog,
} from "./store.mjs";
import {
  listDevices as listStoredDevices,
  revokeDevice as revokeStoredDevice,
  getInternalSecret,
} from "./auth-pairing.mjs";
import { detectLanIps, findCloudflaredBinary } from "./tunnel.mjs";
import { startBridgeServer } from "./bridge-http.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = process.env.AGM_PLUGIN_ROOT || path.resolve(__dirname, "..");

function parseArgFlag(prefix) {
  for (const arg of process.argv.slice(2)) {
    if (arg.startsWith(prefix)) return arg.slice(prefix.length);
  }
  return null;
}

const DATA_DIR = getDataDir(parseArgFlag("--data-dir="));
ensureDir(DATA_DIR);

const HUB_URI = "ui://antigravity-mobile/hub.html";
const HUB_HTML_PATH =
  process.env.AGM_HUB_HTML || path.join(PLUGIN_ROOT, "ui", "hub.html");
const DEFAULT_PORT = Number(process.env.AGM_PORT || 18765);

const HUB_PANE_META = {
  ui: { resourceUri: HUB_URI },
  "com.google.antigravity/ui": {
    entrypoints: [
      { type: "aux_pane", title: "Antigravity Mobile" },
      { type: "global", title: "Antigravity Mobile" },
    ],
  },
};

const APP_ONLY_META = {
  ui: { visibility: ["app"] },
};

const TOOLS = [
  {
    name: "agm_open_mobile_hub",
    title: "Antigravity Mobile",
    description:
      "Opens the interactive Antigravity Mobile hub in the Side Pane or Global Sidebar. Auto-starts the local bridge (loopback-only by default, opt-in LAN or Cloudflare Tunnel), generates a fresh 5-minute single-use scannable QR code SVG, and displays paired Android devices and live status. Every argument is optional.",
    inputSchema: {
      type: "object",
      properties: {
        mode: {
          type: "string",
          enum: ["local", "lan", "tunnel"],
          description: "Connectivity mode: local (127.0.0.1 default), lan (Wi-Fi 0.0.0.0 opt-in), or tunnel (Cloudflare Quick Tunnel opt-in).",
        },
        port: {
          type: "integer",
          minimum: 0,
          maximum: 65535,
          description: "Optional local bridge port (defaults to 18765; 0 for ephemeral).",
        },
      },
    },
    _meta: HUB_PANE_META,
  },
  {
    name: "agm_pair_device",
    title: "Pair Android Device (QR Code)",
    description:
      "Starts the Antigravity Mobile bridge (if not already running) and generates a fresh 5-minute single-use QR pairing code with inline SVG, terminal ASCII QR, instant Android PWA URL (https://.../#pair=...), and native Android deep link (agmobile://pair?...).",
    inputSchema: {
      type: "object",
      properties: {
        mode: {
          type: "string",
          enum: ["lan", "tunnel", "local"],
          description: "Pairing connectivity mode (defaults to local; pass lan for same Wi-Fi or tunnel for 4G/5G Cloudflare Tunnel).",
        },
        port: {
          type: "integer",
          minimum: 0,
          maximum: 65535,
          description: "Optional bridge TCP port (defaults to 18765).",
        },
      },
    },
  },
  {
    name: "agm_bridge_status",
    title: "Mobile Bridge Status",
    description:
      "Returns live Antigravity Mobile bridge state: running status, active URLs, detected LAN IP, Cloudflare Tunnel state, Antigravity Language Server connectivity, paired devices count, and active SSE mobile clients.",
    inputSchema: {
      type: "object",
      properties: {},
    },
  },
  {
    name: "agm_list_devices",
    title: "List Paired Android Devices",
    description:
      "Lists paired Android devices (sanitized metadata only — never exposes Bearer tokens or hashes).",
    inputSchema: {
      type: "object",
      properties: {
        include_revoked: {
          type: "boolean",
          description: "Include previously revoked devices in the response.",
        },
      },
    },
  },
  {
    name: "agm_revoke_device",
    title: "Revoke Paired Device",
    description:
      "Immediately revokes a paired Android device by device_id, invalidating its Bearer token and closing any active SSE stream.",
    inputSchema: {
      type: "object",
      required: ["device_id"],
      properties: {
        device_id: {
          type: "string",
          description: "The paired device ID to revoke (e.g. dev_...).",
        },
      },
    },
  },
  {
    name: "agm_notify_phone",
    title: "Notify Paired Android Phone",
    description:
      "Pushes a real-time notification alert over SSE to connected Android devices (instant PWA or native Kotlin app).",
    inputSchema: {
      type: "object",
      required: ["title", "body"],
      properties: {
        title: { type: "string", description: "Short notification title (<= 140 chars)." },
        body: { type: "string", description: "Notification body (<= 600 chars)." },
        severity: {
          type: "string",
          enum: ["info", "success", "warning", "error"],
          description: "Alert severity level (default: info).",
        },
        conversation_id: {
          type: "string",
          description: "Optional Antigravity conversation ID linked to this alert.",
        },
      },
    },
  },
  {
    name: "agm_app_snapshot",
    title: "Mobile Hub Snapshot (App Only)",
    description: "App-only snapshot endpoint for ui://antigravity-mobile/hub.html.",
    inputSchema: {
      type: "object",
      properties: {
        ensureRunning: { type: "boolean" },
        ensureQr: { type: "boolean" },
        mode: { type: "string", enum: ["local", "lan", "tunnel"] },
      },
    },
    _meta: APP_ONLY_META,
  },
  {
    name: "agm_app_action",
    title: "Mobile Hub Action (App Only)",
    description: "App-only control endpoint for ui://antigravity-mobile/hub.html.",
    inputSchema: {
      type: "object",
      required: ["action"],
      properties: {
        action: {
          type: "string",
          enum: [
            "generate_qr",
            "toggle_tunnel",
            "stop_bridge",
            "start_bridge",
            "revoke_device",
            "send_test_alert",
            "refresh_status",
          ],
        },
        mode: { type: "string", enum: ["local", "lan", "tunnel"] },
        port: { type: "integer", minimum: 0, maximum: 65535 },
        deviceId: { type: "string" },
        device_id: { type: "string" },
        title: { type: "string" },
        body: { type: "string" },
        severity: { type: "string", enum: ["info", "success", "warning", "error"] },
      },
    },
    _meta: APP_ONLY_META,
  },
];

// --- In-process bridge controller state ---
let activeBridge = null;
const initialCfg = getServerConfig(DATA_DIR);
let desiredMode = ["local", "lan", "tunnel"].includes(initialCfg?.lastMode) ? initialCfg.lastMode : "local";
let activePairing = null;
let lastNotice = null;
let lastTunnelError = null;

function okResult(text, structuredContent) {
  const res = { content: [{ type: "text", text }] };
  if (structuredContent !== undefined) res.structuredContent = structuredContent;
  return res;
}

function errResult(message) {
  return { content: [{ type: "text", text: `Error: ${message}` }], isError: true };
}

function normalizeMode(raw, fallback = desiredMode) {
  if (raw === "lan" || raw === "tunnel" || raw === "local") return raw;
  return fallback;
}

async function ensureBridgeRunning({ mode, port, explicitMode = false } = {}) {
  const tunnelCurrentlyActive = Boolean(activeBridge?.tunnel?.getStatus()?.running);
  // Never silently kill a live Cloudflare Tunnel when re-opening the hub without an explicit mode change
  const fallbackMode = tunnelCurrentlyActive ? "tunnel" : desiredMode;
  const targetMode = normalizeMode(mode, fallbackMode);
  const needLan = targetMode === "lan";
  const requestedPort =
    typeof port === "number" && Number.isInteger(port) && port >= 0 && port <= 65535
      ? port
      : activeBridge?.port ?? DEFAULT_PORT;

  // NEVER restart a LAN-bound (0.0.0.0) bridge just to enable Cloudflare Tunnel —
  // 0.0.0.0 already serves 127.0.0.1:<port> for cloudflared without disconnecting live phones!
  // Only restart when upgrading from loopback -> LAN (127.0.0.1 -> 0.0.0.0), downgrading explicitly to local, or changing port.
  if (activeBridge) {
    const currentlyLan = activeBridge.host === "0.0.0.0";
    const portChanged = typeof port === "number" && port !== 0 && port !== activeBridge.port;
    const mustUpgradeToLan = needLan && !currentlyLan;
    const mustDowngradeToLocal = explicitMode && targetMode === "local" && currentlyLan;
    if (mustUpgradeToLan || mustDowngradeToLocal || portChanged) {
      await stopBridge();
    }
  }

  if (!activeBridge) {
    const startOpts = {
      port: requestedPort,
      lan: needLan,
      tunnel: false,
      dataDir: DATA_DIR,
    };
    try {
      activeBridge = await startBridgeServer(startOpts);
    } catch (err) {
      if (err?.code === "EADDRINUSE" && requestedPort !== 0) {
        debugLog(DATA_DIR, "mcp", `Port ${requestedPort} busy; falling back to ephemeral port`);
        activeBridge = await startBridgeServer({ ...startOpts, port: 0 });
        lastNotice = `Port ${requestedPort} was already in use; bridge started on port ${activeBridge.port}.`;
      } else {
        throw err;
      }
    }
  }

  desiredMode = targetMode;
  try {
    saveServerConfig(DATA_DIR, { lastMode: targetMode });
  } catch {
    // non-fatal
  }
  lastTunnelError = null;

  if (targetMode === "tunnel") {
    const tRes = await activeBridge.tunnel.start({ targetPort: activeBridge.port });
    if (!tRes.ok) {
      lastTunnelError = tRes.error || "Could not start Cloudflare Tunnel";
      lastNotice = lastTunnelError;
    } else {
      lastNotice = null;
    }
  } else if (explicitMode && activeBridge.tunnel.getStatus().running && targetMode !== "tunnel") {
    await activeBridge.tunnel.stop();
  }

  return activeBridge;
}

async function stopBridge() {
  if (!activeBridge) return;
  const b = activeBridge;
  activeBridge = null;
  activePairing = null;
  lastTunnelError = null;
  try {
    await b.close();
  } catch (err) {
    debugLog(DATA_DIR, "mcp", `Error stopping bridge: ${err?.message || err}`);
  }
}

function generateFreshPairing(modeOverride) {
  if (!activeBridge) return null;
  const effectiveMode = normalizeMode(modeOverride, desiredMode);
  const p = activeBridge.createPairing({ mode: effectiveMode });
  activePairing = {
    code: p.code,
    expiresAt: p.expiresAtMs,
    ttlSeconds: p.ttlSec,
    fingerprint: p.fingerprint,
    webUrl: p.webUrl,
    deepLink: p.deepLinkUrl,
    svg: p.qrSvg,
    ascii: p.qrAscii,
    mode: p.mode,
    expiresAtIso: p.expiresAt,
  };
  return activePairing;
}

async function buildHubSnapshot({ ensureRunning = false, ensureQr = false, mode } = {}) {
  if (ensureRunning) {
    await ensureBridgeRunning({ mode });
  }
  if (ensureQr && activeBridge) {
    const expired = !activePairing || activePairing.expiresAt <= Date.now() + 10_000;
    const modeMismatch = mode && activePairing && activePairing.mode !== mode;
    if (expired || modeMismatch) {
      generateFreshPairing(mode);
    }
  }

  const cfg = getServerConfig(DATA_DIR);
  const lanInfo = detectLanIps();
  const cfBin = findCloudflaredBinary();
  const devices = listStoredDevices(DATA_DIR).filter((d) => !d.revoked);
  const alerts = getAlerts(DATA_DIR, 20);
  const brainDir = path.join(os.homedir(), ".gemini", "antigravity", "brain");
  const brainReadable = fs.existsSync(brainDir);

  let sessionsCount = 0;
  let activeSwarmsCount = 0;
  let lsConnected = Boolean(process.env.ANTIGRAVITY_LS_ADDRESS && process.env.ANTIGRAVITY_CSRF_TOKEN);
  let bridgeStatus = null;

  if (activeBridge) {
    bridgeStatus = activeBridge.getStatus();
    lsConnected = Boolean(bridgeStatus.lsConnected);
    try {
      const overview = await activeBridge.client.getOverview({
        hostName: bridgeStatus.hostName,
        devicesCount: devices.length,
        alertsCount: alerts.length,
        uptimeSec: bridgeStatus.uptimeSec,
      });
      sessionsCount = Number(overview?.counts?.sessions ?? overview?.sessionsCount ?? 0);
      activeSwarmsCount = Number(overview?.counts?.swarms ?? overview?.swarmsCount ?? 0);
      if (typeof overview?.lsConnected === "boolean") {
        lsConnected = overview.lsConnected;
      }
    } catch {
      // keep fallback counts
    }
  }

  const tunnelRaw = bridgeStatus?.tunnel || {
    available: Boolean(cfBin),
    running: false,
    url: null,
    lastError: lastTunnelError,
  };

  const tunnelStatus = tunnelRaw.running && tunnelRaw.url
    ? "connected"
    : tunnelRaw.running
      ? "starting"
      : tunnelRaw.lastError || lastTunnelError
        ? "error"
        : "off";

  const port = bridgeStatus?.port ?? DEFAULT_PORT;
  const localUrl = bridgeStatus?.localUrl || `http://127.0.0.1:${port}`;
  const lanUrl = bridgeStatus?.lanUrl || (lanInfo.primaryIp ? `http://${lanInfo.primaryIp}:${port}` : null);
  const activeUrl =
    tunnelStatus === "connected" && tunnelRaw.url
      ? tunnelRaw.url
      : bridgeStatus?.lanEnabled && lanUrl
        ? lanUrl
        : localUrl;

  const currentMode =
    tunnelStatus === "connected"
      ? "tunnel"
      : bridgeStatus?.lanEnabled
        ? "lan"
        : desiredMode;

  return {
    generatedAt: new Date().toISOString(),
    bridge: {
      running: Boolean(activeBridge),
      mode: currentMode,
      host: bridgeStatus?.host || "127.0.0.1",
      port,
      lanIp: lanInfo.primaryIp || null,
      localUrl,
      lanUrl,
      activeUrl,
      tunnel: {
        active: Boolean(tunnelRaw.running && tunnelRaw.url),
        status: tunnelStatus,
        url: tunnelRaw.url || null,
        cloudflaredAvailable: Boolean(tunnelRaw.available ?? cfBin),
        error: tunnelRaw.lastError || lastTunnelError || null,
      },
      sseClients: Number(bridgeStatus?.activeSseClients ?? 0),
      startedAt: bridgeStatus?.startedAt || null,
    },
    antigravity: {
      lsConnected,
      lsAddress: process.env.ANTIGRAVITY_LS_ADDRESS || null,
      brainReadable,
      sessionsCount,
      activeSwarmsCount,
      hostName: bridgeStatus?.hostName || cfg.hostName || os.hostname(),
    },
    pairing: activePairing
      ? {
          code: activePairing.code,
          expiresAt: activePairing.expiresAt,
          ttlSeconds: activePairing.ttlSeconds,
          fingerprint: activePairing.fingerprint,
          webUrl: activePairing.webUrl,
          deepLink: activePairing.deepLink,
          svg: activePairing.svg,
          mode: activePairing.mode,
        }
      : null,
    devices: devices.map((d) => ({
      deviceId: d.deviceId,
      deviceName: d.deviceName,
      platform: d.platform,
      pairedAt: d.pairedAt,
      lastSeenAt: d.lastSeenAt || null,
      ip: d.ipMasked || null,
    })),
    activity: alerts.slice(0, 12).map((a) => ({
      id: a.id,
      ts: a.createdAt,
      severity: a.severity || "info",
      title: a.title,
      body: a.body,
      source: a.source || "bridge",
    })),
    notice: lastNotice,
  };
}

async function dispatchExternalNotifyIfRunning(payload) {
  const runtime = readJsonSafe(path.join(DATA_DIR, "bridge-runtime.json"), null);
  const port = Number(runtime?.port || DEFAULT_PORT);
  const secret = getInternalSecret(DATA_DIR);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 900);
  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/v1/internal/notify`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-agm-internal-secret": secret,
      },
      body: JSON.stringify(payload),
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

async function handleToolCall(name, args = {}) {
  try {
    if (name === "agm_open_mobile_hub") {
      const hasExplicitMode = args.mode === "lan" || args.mode === "tunnel" || args.mode === "local";
      const requestedMode = normalizeMode(args.mode, activeBridge?.tunnel?.getStatus()?.running ? "tunnel" : desiredMode);
      const requestedPort = typeof args.port === "number" ? args.port : undefined;
      await ensureBridgeRunning({ mode: requestedMode, port: requestedPort, explicitMode: hasExplicitMode });
      generateFreshPairing(requestedMode);
      const snap = await buildHubSnapshot({ ensureRunning: false, ensureQr: false });
      const summary = [
        `Antigravity Mobile is open (${snap.bridge.mode.toUpperCase()} mode on ${snap.bridge.activeUrl}).`,
        snap.pairing
          ? `Pairing code: ${snap.pairing.code} (single-use, expires in ${snap.pairing.ttlSeconds}s).`
          : "",
        `Paired devices: ${snap.devices.length} | Live SSE clients: ${snap.bridge.sseClients} | Antigravity LS: ${snap.antigravity.lsConnected ? "connected" : "unlinked (run antigravity-mobile link-ls to enable mobile prompts)"}.`,
      ]
        .filter(Boolean)
        .join(" ");
      return okResult(summary, snap);
    }

    if (name === "agm_pair_device") {
      const hasExplicitMode = args.mode === "lan" || args.mode === "tunnel" || args.mode === "local";
      const mode = normalizeMode(args.mode, activeBridge?.tunnel?.getStatus()?.running ? "tunnel" : "local");
      const port = typeof args.port === "number" ? args.port : undefined;
      await ensureBridgeRunning({ mode, port, explicitMode: hasExplicitMode });
      const pairing = generateFreshPairing(mode);
      const st = activeBridge.getStatus();
      const text = [
        `Antigravity Mobile Pairing Ready (${pairing.mode.toUpperCase()} mode)`,
        `Manual Code:   ${pairing.code} (single-use, expires ${pairing.expiresAtIso})`,
        `PWA URL:       ${pairing.webUrl}`,
        `Android Link:  ${pairing.deepLink}`,
        `Server FP:     ${pairing.fingerprint}`,
        lastTunnelError ? `Tunnel Notice: ${lastTunnelError}` : null,
      ]
        .filter(Boolean)
        .join("\n");
      return okResult(text, {
        code: pairing.code,
        expiresAt: pairing.expiresAtIso,
        expiresAtMs: pairing.expiresAt,
        ttlSec: pairing.ttlSeconds,
        fingerprint: pairing.fingerprint,
        mode: pairing.mode,
        webUrl: pairing.webUrl,
        deepLinkUrl: pairing.deepLink,
        qrSvg: pairing.svg,
        qrAscii: pairing.ascii,
        bridge: {
          port: st.port,
          host: st.host,
          localUrl: st.localUrl,
          lanUrl: st.lanUrl,
          tunnelUrl: st.tunnel?.url || null,
        },
        tunnelError: lastTunnelError,
      });
    }

    if (name === "agm_bridge_status") {
      const snap = await buildHubSnapshot({ ensureRunning: false, ensureQr: false });
      const text = JSON.stringify(
        {
          running: snap.bridge.running,
          mode: snap.bridge.mode,
          activeUrl: snap.bridge.activeUrl,
          localUrl: snap.bridge.localUrl,
          lanIp: snap.bridge.lanIp,
          lanUrl: snap.bridge.lanUrl,
          tunnel: snap.bridge.tunnel,
          lsConnected: snap.antigravity.lsConnected,
          pairedDevices: snap.devices.length,
          sseClients: snap.bridge.sseClients,
        },
        null,
        2
      );
      return okResult(text, snap);
    }

    if (name === "agm_list_devices") {
      const includeRevoked = Boolean(args.include_revoked);
      const all = listStoredDevices(DATA_DIR);
      const devices = includeRevoked ? all : all.filter((d) => !d.revoked);
      const summary =
        devices.length === 0
          ? "No paired devices."
          : devices
              .map(
                (d) =>
                  `- ${d.deviceId}: ${d.deviceName} (${d.platform}, ${d.revoked ? "revoked" : "active"}, lastSeen=${d.lastSeenAt})`
              )
              .join("\n");
      return okResult(summary, {
        count: devices.length,
        activeCount: all.filter((d) => !d.revoked).length,
        devices,
      });
    }

    if (name === "agm_revoke_device") {
      const deviceId = args.device_id || args.deviceId;
      if (typeof deviceId !== "string" || !deviceId.trim()) {
        return errResult("device_id is required");
      }
      const res = activeBridge
        ? activeBridge.revokeDevice(deviceId.trim())
        : revokeStoredDevice(deviceId.trim(), DATA_DIR);
      if (!res.ok) return errResult(res.error || "Failed to revoke device");
      return okResult(`Revoked device ${deviceId.trim()} at ${res.revokedAt}.`, res);
    }

    if (name === "agm_notify_phone") {
      const title = String(args.title || "").trim();
      const body = String(args.body || "").trim();
      if (!title || !body) return errResult("title and body are required");
      const severity = ["info", "success", "warning", "error"].includes(args.severity)
        ? args.severity
        : "info";
      const payload = {
        title,
        body,
        severity,
        conversationId: args.conversation_id || null,
        source: "mcp",
      };

      if (activeBridge) {
        const record = activeBridge.notify(payload);
        const clients = activeBridge.getStatus().activeSseClients;
        return okResult(
          `Notification "${record.title}" dispatched (${clients} live SSE client${clients === 1 ? "" : "s"}).`,
          { ok: true, alert: record, clientsNotified: clients, mode: "in_process_sse" }
        );
      }

      const ext = await dispatchExternalNotifyIfRunning(payload);
      if (ext?.ok) {
        return okResult(
          `Notification "${title}" dispatched via running bridge (${ext.clientsNotified || 0} live SSE client(s)).`,
          { ...ext, mode: "loopback_bridge" }
        );
      }

      const saved = appendAlert(DATA_DIR, payload);
      return okResult(
        `Bridge is currently stopped; alert "${saved.title}" saved to local alert log for next mobile sync.`,
        { ok: true, alert: saved, clientsNotified: 0, mode: "stored_only" }
      );
    }

    if (name === "agm_app_snapshot") {
      const snap = await buildHubSnapshot({
        ensureRunning: args.ensureRunning !== false,
        ensureQr: args.ensureQr !== false,
        mode: args.mode,
      });
      return okResult("snapshot", snap);
    }

    if (name === "agm_app_action") {
      const act = String(args.action || "");
      if (act === "refresh_status") {
        const snap = await buildHubSnapshot({ ensureRunning: false, ensureQr: false });
        return okResult("refreshed", snap);
      }
      if (act === "start_bridge") {
        const mode = normalizeMode(args.mode, desiredMode);
        await ensureBridgeRunning({ mode, port: args.port });
        generateFreshPairing(mode);
        const snap = await buildHubSnapshot({ ensureRunning: false, ensureQr: false });
        return okResult("bridge started", snap);
      }
      if (act === "stop_bridge") {
        await stopBridge();
        lastNotice = null;
        const snap = await buildHubSnapshot({ ensureRunning: false, ensureQr: false });
        return okResult("bridge stopped", snap);
      }
      if (act === "generate_qr") {
        const hasExplicitMode = args.mode === "lan" || args.mode === "tunnel" || args.mode === "local";
        const mode = normalizeMode(args.mode, activeBridge?.tunnel?.getStatus()?.running ? "tunnel" : desiredMode);
        await ensureBridgeRunning({ mode, port: args.port, explicitMode: hasExplicitMode });
        generateFreshPairing(mode);
        const snap = await buildHubSnapshot({ ensureRunning: false, ensureQr: false });
        return okResult("qr regenerated", snap);
      }
      if (act === "toggle_tunnel") {
        const currentlyActive = Boolean(activeBridge?.tunnel?.getStatus()?.running);
        const fallbackNonTunnel = activeBridge?.host === "0.0.0.0" ? "lan" : "local";
        const nextMode = currentlyActive ? fallbackNonTunnel : "tunnel";
        await ensureBridgeRunning({ mode: nextMode, explicitMode: true });
        generateFreshPairing(nextMode);
        const snap = await buildHubSnapshot({ ensureRunning: false, ensureQr: false });
        return okResult(currentlyActive ? "tunnel stopped" : "tunnel started", snap);
      }
      if (act === "revoke_device") {
        const deviceId = args.deviceId || args.device_id;
        if (typeof deviceId !== "string" || !deviceId.trim()) {
          return errResult("deviceId is required");
        }
        const res = activeBridge
          ? activeBridge.revokeDevice(deviceId.trim())
          : revokeStoredDevice(deviceId.trim(), DATA_DIR);
        if (!res.ok) return errResult(res.error || "Failed to revoke device");
        const snap = await buildHubSnapshot({ ensureRunning: false, ensureQr: false });
        return okResult("device revoked", snap);
      }
      if (act === "send_test_alert") {
        const title = String(args.title || "Antigravity Test Alert").slice(0, 140);
        const body = String(
          args.body || "Live SSE ping from Antigravity Mobile."
        ).slice(0, 600);
        const severity = ["info", "success", "warning", "error"].includes(args.severity)
          ? args.severity
          : "info";
        if (activeBridge) {
          activeBridge.notify({ title, body, severity, source: "mcp-app" });
        } else {
          appendAlert(DATA_DIR, { title, body, severity, source: "mcp-app" });
        }
        const snap = await buildHubSnapshot({ ensureRunning: false, ensureQr: false });
        return okResult("test alert sent", snap);
      }
      return errResult(`Unknown app action: ${act}`);
    }

    return errResult(`Unknown tool: ${name}`);
  } catch (err) {
    debugLog(DATA_DIR, "mcp", `Tool ${name} error: ${err?.message || err}`);
    return errResult(err?.message || String(err));
  }
}

function readHubHtml() {
  if (fs.existsSync(HUB_HTML_PATH)) {
    return fs.readFileSync(HUB_HTML_PATH, "utf8");
  }
  return `<!doctype html><html><body><p>Antigravity Mobile Hub UI not built yet. Run <code>npm run build:ui</code>.</p></body></html>`;
}

// --- Zero-dependency JSON-RPC 2.0 over stdio (newline-delimited) ---
const send = (msg) => {
  process.stdout.write(JSON.stringify(msg) + "\n");
};

async function handleRequest(msg) {
  const { id, method, params } = msg;
  if (id === undefined) return; // notification

  if (method === "initialize") {
    return send({
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: params?.protocolVersion || "2025-03-26",
        capabilities: { tools: {}, resources: {} },
        serverInfo: { name: "antigravity-mobile", version: "1.0.1" },
      },
    });
  }
  if (method === "ping") {
    return send({ jsonrpc: "2.0", id, result: {} });
  }
  if (method === "tools/list") {
    return send({ jsonrpc: "2.0", id, result: { tools: TOOLS } });
  }
  if (method === "tools/call") {
    const result = await handleToolCall(params?.name, params?.arguments || {});
    return send({ jsonrpc: "2.0", id, result });
  }
  if (method === "resources/list") {
    return send({
      jsonrpc: "2.0",
      id,
      result: {
        resources: [
          {
            uri: HUB_URI,
            name: "Antigravity Mobile",
            description:
              "Interactive Antigravity MCP App for QR pairing, Wi-Fi LAN / Cloudflare Tunnel mode switching, paired Android device management, and live phone alerts.",
            mimeType: "text/html;profile=mcp-app",
          },
        ],
      },
    });
  }
  if (method === "resources/read") {
    if (params?.uri === HUB_URI) {
      return send({
        jsonrpc: "2.0",
        id,
        result: {
          contents: [
            {
              uri: HUB_URI,
              mimeType: "text/html;profile=mcp-app",
              text: readHubHtml(),
              _meta: { ui: { prefersBorder: false } },
            },
          ],
        },
      });
    }
    return send({
      jsonrpc: "2.0",
      id,
      error: { code: -32002, message: `Resource not found: ${params?.uri}` },
    });
  }

  return send({
    jsonrpc: "2.0",
    id,
    error: { code: -32601, message: `Method not found: ${method}` },
  });
}

let buffer = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => {
  buffer += chunk;
  let nl;
  while ((nl = buffer.indexOf("\n")) >= 0) {
    const line = buffer.slice(0, nl).trim();
    buffer = buffer.slice(nl + 1);
    if (!line) continue;
    try {
      const parsed = JSON.parse(line);
      handleRequest(parsed).catch((err) => {
        if (parsed?.id !== undefined) {
          send({
            jsonrpc: "2.0",
            id: parsed.id,
            error: { code: -32603, message: String(err?.message || err) },
          });
        }
      });
    } catch (err) {
      debugLog(DATA_DIR, "mcp", `Malformed JSON-RPC line: ${err?.message}`);
    }
  }
});

let exiting = false;
async function cleanupAndExit(code = 0) {
  if (exiting) return;
  exiting = true;
  await stopBridge();
  process.exit(code);
}

process.stdin.on("end", () => void cleanupAndExit(0));
process.on("SIGINT", () => void cleanupAndExit(0));
process.on("SIGTERM", () => void cleanupAndExit(0));
