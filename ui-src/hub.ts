import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from "@modelcontextprotocol/ext-apps";

type BridgeMode = "lan" | "tunnel" | "local";

interface HubSnapshot {
  generatedAt: string;
  bridge: {
    running: boolean;
    mode: BridgeMode;
    host: string;
    port: number;
    lanIp: string | null;
    localUrl: string;
    lanUrl: string | null;
    activeUrl: string;
    tunnel: {
      active: boolean;
      status: "off" | "starting" | "connected" | "error";
      url: string | null;
      cloudflaredAvailable: boolean;
      error?: string | null;
    };
    sseClients: number;
    startedAt?: string | null;
  };
  antigravity: {
    lsConnected: boolean;
    lsAddress: string | null;
    brainReadable: boolean;
    sessionsCount: number;
    activeSwarmsCount: number;
    hostName: string;
  };
  pairing: {
    code: string;
    expiresAt: number;
    ttlSeconds: number;
    fingerprint: string;
    webUrl: string;
    deepLink: string;
    svg: string;
    mode: BridgeMode;
  } | null;
  devices: Array<{
    deviceId: string;
    deviceName: string;
    platform: string;
    pairedAt: string;
    lastSeenAt?: string | null;
    ip?: string | null;
  }>;
  activity: Array<{
    id: string;
    ts: string;
    severity: "info" | "success" | "warning" | "error";
    title: string;
    body: string;
    source?: string;
  }>;
  notice?: string | null;
}

const app = new App({ name: "Antigravity Mobile", version: "1.0.1" }, {});

const BRAND_LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="34" height="34" fill="none" aria-hidden="true">
  <defs>
    <linearGradient id="hb-bg" x1="16" y1="10" x2="112" y2="118" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#222228"/>
      <stop offset="52%" stop-color="#131317"/>
      <stop offset="100%" stop-color="#09090C"/>
    </linearGradient>
    <radialGradient id="hb-glow" cx="60" cy="80" r="48" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#10B981" stop-opacity="0.3"/>
      <stop offset="100%" stop-color="#10B981" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="hb-rim" x1="14" y1="10" x2="114" y2="118" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.24"/>
      <stop offset="100%" stop-color="#34D399" stop-opacity="0.38"/>
    </linearGradient>
  </defs>
  <rect x="4" y="4" width="120" height="120" rx="30" fill="url(#hb-bg)"/>
  <rect x="4" y="4" width="120" height="120" rx="30" fill="url(#hb-glow)"/>
  <rect x="5" y="5" width="118" height="118" rx="29" stroke="url(#hb-rim)" stroke-width="2"/>
  <path d="M57.5 32.8C58.6 30.4 61.4 30.4 62.5 32.8L89.6 90.4C90.7 92.8 89 95.5 86.3 95.5H77.4C75.9 95.5 74.6 94.6 74 93.2L60 62.6L46 93.2C45.4 94.6 44.1 95.5 42.6 95.5H33.7C31 95.5 29.3 92.8 30.4 90.4L57.5 32.8Z" fill="#FAFAFC"/>
  <circle cx="60" cy="83.5" r="10.8" fill="#10B981" fill-opacity="0.22"/>
  <circle cx="60" cy="83.5" r="6.5" fill="#34D399"/>
  <path d="M76 34.5A12.5 12.5 0 0 1 87.2 45.7" stroke="#34D399" stroke-width="4.2" stroke-linecap="round"/>
  <path d="M79.6 25.8A21.5 21.5 0 0 1 96.2 42.4" stroke="#10B981" stroke-opacity="0.58" stroke-width="3.8" stroke-linecap="round"/>
</svg>`;

let state: HubSnapshot | null = null;
let busy = false;
let canOpenLinks = false;
let customAlertText = "";
let countdownTimer: number | null = null;
let toastTimer: number | null = null;

const root = document.getElementById("root")!;
const toastEl = document.getElementById("toast")!;

function esc(val: unknown): string {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function toast(msg: string) {
  toastEl.textContent = msg;
  toastEl.classList.add("show");
  if (toastTimer) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toastEl.classList.remove("show"), 2600);
}

function formatRemaining(expiresAt: number): { label: string; expired: boolean; low: boolean } {
  const sec = Math.max(0, Math.floor((expiresAt - Date.now()) / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return {
    label: `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`,
    expired: sec <= 0,
    low: sec > 0 && sec <= 60,
  };
}

function relativeTime(iso?: string | null): string {
  if (!iso) return "just now";
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return iso;
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 10) return "just now";
  if (diffSec < 60) return `${diffSec}s ago`;
  const min = Math.floor(diffSec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  return `${Math.floor(hr / 24)}d ago`;
}

function sanitizeQrSvg(rawSvg: string): string {
  if (typeof rawSvg !== "string") return "";
  const trimmed = rawSvg.trim();
  if (!trimmed.startsWith("<svg") || !trimmed.endsWith("</svg>")) return "";
  if (/<script|on[a-z]+\s*=|javascript:|foreignObject/i.test(trimmed)) return "";
  return trimmed;
}

async function copyText(text: string, fallbackInputId?: string) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      toast("Copied to clipboard");
      return;
    }
  } catch {
    // Fallback below
  }
  if (fallbackInputId) {
    const input = document.getElementById(fallbackInputId) as HTMLInputElement | null;
    if (input) {
      input.focus();
      input.select();
      try {
        document.execCommand("copy");
        toast("Copied to clipboard");
        return;
      } catch {
        // Selected for manual Ctrl/Cmd+C
      }
      toast("Selected — press Cmd/Ctrl+C");
      return;
    }
  }
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.style.position = "fixed";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.select();
  try {
    document.execCommand("copy");
    toast("Copied to clipboard");
  } catch {
    toast("Copy failed — select text manually");
  } finally {
    document.body.removeChild(ta);
  }
}

async function callServer(name: string, args: Record<string, unknown>): Promise<HubSnapshot | null> {
  if (busy) return null;
  busy = true;
  render();
  try {
    const res: any = await app.callServerTool({ name, arguments: args });
    if (res?.isError) {
      const msg = res?.content?.[0]?.text || "Action failed";
      toast(msg);
      return null;
    }
    const sc = res?.structuredContent;
    if (sc && sc.bridge) {
      state = sc as HubSnapshot;
      return state;
    }
    return null;
  } catch (err: any) {
    toast(err?.message || "MCP call failed");
    return null;
  } finally {
    busy = false;
    render();
  }
}

function updateCountdownDom() {
  if (!state?.pairing) return;
  const badge = document.getElementById("qr-countdown");
  const overlay = document.getElementById("qr-expired-overlay");
  if (!badge) return;
  const rem = formatRemaining(state.pairing.expiresAt);
  badge.textContent = rem.expired ? "Expired" : `Expires in ${rem.label}`;
  badge.className = `badge ${rem.expired ? "danger" : rem.low ? "warn" : "ok"}`;
  if (overlay) {
    overlay.style.display = rem.expired ? "flex" : "none";
  }
}

function ensureCountdownTicker() {
  if (countdownTimer !== null) return;
  countdownTimer = window.setInterval(updateCountdownDom, 1000);
}

function render() {
  if (!state) {
    root.innerHTML = `<div class="empty">Starting Antigravity Mobile Hub...</div>`;
    return;
  }

  const { bridge, antigravity, pairing, devices, activity, notice } = state;
  const rem = pairing ? formatRemaining(pairing.expiresAt) : null;
  const safeSvg = pairing ? sanitizeQrSvg(pairing.svg) : "";
  const tunnelStatusLabel =
    bridge.tunnel.status === "connected"
      ? "Tunnel Live"
      : bridge.tunnel.status === "starting"
        ? "Starting..."
        : bridge.tunnel.status === "error"
          ? "Tunnel Error"
          : bridge.tunnel.cloudflaredAvailable
            ? "4G/5G HTTPS"
            : "Needs cloudflared";

  const dis = busy ? "disabled" : "";

  root.innerHTML = `
    <header class="topbar">
      <div class="brand">
        <div class="brand-icon" aria-hidden="true">${BRAND_LOGO_SVG}</div>
        <div>
          <h1 class="brand-title">Antigravity Mobile</h1>
          <div class="brand-sub">${esc(antigravity.hostName)} · ${esc(bridge.activeUrl || bridge.localUrl)}</div>
        </div>
      </div>
      <div class="top-actions">
        <button class="btn sm" data-act="refresh" ${dis}>Refresh</button>
        ${
          bridge.running
            ? `<button class="btn sm danger" data-act="stop-bridge" ${dis}>Stop Bridge</button>`
            : `<button class="btn sm primary" data-act="start-bridge" ${dis}>Start Bridge</button>`
        }
      </div>
    </header>

    ${notice ? `<div class="notice">${esc(notice)}</div>` : ""}

    <section class="status-strip" aria-label="System Status">
      <div class="pill-card">
        <div class="pill-head">
          <span class="dot ${bridge.running ? "ok" : "danger"}"></span>
          <span>Bridge</span>
        </div>
        <div class="pill-val">${bridge.running ? `Online · :${esc(bridge.port)}` : "Stopped"}</div>
      </div>
      <div class="pill-card">
        <div class="pill-head">
          <span class="dot ${antigravity.lsConnected ? "ok" : "warn"}"></span>
          <span>Antigravity LS</span>
        </div>
        <div class="pill-val">${antigravity.lsConnected ? `Connected (${antigravity.sessionsCount} sess · ${antigravity.activeSwarmsCount} swarms)` : `Read-Only · Run link-ls (${antigravity.sessionsCount})`}</div>
      </div>
      <div class="pill-card">
        <div class="pill-head">
          <span class="dot ${bridge.sseClients > 0 ? "info" : "warn"}"></span>
          <span>Mobile Clients</span>
        </div>
        <div class="pill-val">${bridge.sseClients} live · ${devices.length} paired</div>
      </div>
    </section>

    <div class="grid-main">
      <section class="card" aria-label="QR Pairing">
        <div class="card-head">
          <h2 class="card-title">Scan to Pair Android</h2>
          ${
            rem
              ? `<span id="qr-countdown" class="badge ${rem.expired ? "danger" : rem.low ? "warn" : "ok"}">${rem.expired ? "Expired" : `Expires in ${rem.label}`}</span>`
              : `<span class="badge">No active code</span>`
          }
        </div>

        <div class="mode-bar" role="tablist" aria-label="Connectivity Mode">
          <button class="mode-btn ${bridge.mode === "lan" ? "active" : ""}" data-act="set-mode" data-mode="lan" ${dis}>
            <span>Wi-Fi LAN</span>
            <span class="mode-sub">${esc(bridge.lanIp || "Same Wi-Fi")}</span>
          </button>
          <button class="mode-btn ${bridge.mode === "tunnel" ? "active" : ""}" data-act="set-mode" data-mode="tunnel" ${dis}>
            <span>Cloudflare Tunnel</span>
            <span class="mode-sub">${esc(tunnelStatusLabel)}</span>
          </button>
          <button class="mode-btn ${bridge.mode === "local" ? "active" : ""}" data-act="set-mode" data-mode="local" ${dis}>
            <span>Local / ADB</span>
            <span class="mode-sub">127.0.0.1</span>
          </button>
        </div>

        ${
          bridge.tunnel.error
            ? `<div class="notice">${esc(bridge.tunnel.error)}</div>`
            : ""
        }

        ${
          bridge.running && pairing
            ? `
            <div class="qr-stage">
              <div class="qr-frame" aria-label="QR Pairing Code">
                ${safeSvg || `<span style="color:#0f172a;font-size:11px">QR unavailable</span>`}
                <div id="qr-expired-overlay" class="qr-expired" style="display:${rem?.expired ? "flex" : "none"}">
                  <span>Pairing code expired</span>
                  <button class="btn primary sm" data-act="regenerate-qr" ${dis}>Generate Fresh QR</button>
                </div>
              </div>

              <div class="code-box">
                <div>
                  <div style="font-size:10px;color:var(--fg-3);text-transform:uppercase;letter-spacing:0.06em;">Manual Pairing Code (Single-Use)</div>
                  <div class="code-value" id="manual-code">${esc(pairing.code)}</div>
                </div>
                <button class="btn sm" data-act="copy-code" ${dis}>Copy</button>
              </div>

              <div class="url-row">
                <span class="badge accent">PWA</span>
                <input id="pwa-url-input" class="url-input" readonly value="${esc(pairing.webUrl)}" aria-label="Instant Android PWA URL" />
                <button class="btn sm" data-act="copy-web-url" ${dis}>Copy</button>
                ${canOpenLinks ? `<button class="btn sm" data-act="open-web-url" ${dis}>Open</button>` : ""}
              </div>

              <div class="url-row">
                <span class="badge">APK</span>
                <input id="deeplink-input" class="url-input" readonly value="${esc(pairing.deepLink)}" aria-label="Native Android Deep Link" />
                <button class="btn sm" data-act="copy-deeplink" ${dis}>Copy</button>
              </div>

              <div class="btn-row">
                <button class="btn primary" style="flex:1" data-act="regenerate-qr" ${dis}>Regenerate QR</button>
                <button class="btn" data-act="toggle-tunnel" ${dis}>${bridge.tunnel.active ? "Stop Tunnel" : "Start 4G/5G Tunnel"}</button>
              </div>

              <p class="hint">Scan with your Android camera for instant zero-install PWA, or scan inside the Antigravity Mobile Android app. Server FP: <code>${esc(pairing.fingerprint)}</code></p>
            </div>
            `
            : `
            <div class="empty">
              ${bridge.running ? "No active pairing code." : "Bridge is stopped. Start the bridge to generate a QR code."}
              <div style="margin-top:10px">
                <button class="btn primary sm" data-act="${bridge.running ? "regenerate-qr" : "start-bridge"}" ${dis}>
                  ${bridge.running ? "Generate QR Code" : "Start Bridge & Generate QR"}
                </button>
              </div>
            </div>
            `
        }
      </section>

      <div class="stack">
        <section class="card" aria-label="Paired Android Devices">
          <div class="card-head">
            <h2 class="card-title">Paired Devices <span class="badge">${devices.length}</span></h2>
            <span class="badge ok">SHA-256 Auth</span>
          </div>

          ${
            devices.length
              ? `<div class="device-list">
                  ${devices
                    .map(
                      (d) => `
                    <div class="device-row">
                      <div class="device-meta">
                        <div class="device-name">
                          <span>${esc(d.deviceName || "Android Device")}</span>
                          <span class="badge">${esc(d.platform || "android")}</span>
                        </div>
                        <div class="device-sub">id: ${esc(d.deviceId)} · paired ${esc(relativeTime(d.pairedAt))}${d.lastSeenAt ? ` · active ${esc(relativeTime(d.lastSeenAt))}` : ""}</div>
                      </div>
                      <button class="btn sm danger" data-act="revoke-device" data-id="${esc(d.deviceId)}" ${dis}>Revoke</button>
                    </div>`
                    )
                    .join("")}
                </div>`
              : `<div class="empty">No paired phones yet. Scan the QR code to link your Android device in one tap.</div>`
          }
        </section>

        <section class="card" aria-label="Phone Push Alerts and Activity">
          <div class="card-head">
            <h2 class="card-title">Live Alerts & Activity</h2>
            <button class="btn sm primary" data-act="send-test-alert" ${dis}>Send Test Alert</button>
          </div>

          <div class="alert-form">
            <input id="custom-alert-input" class="text-input" type="text" placeholder="Optional ping message to phone..." value="${esc(customAlertText)}" />
            <button class="btn sm" data-act="send-custom-alert" ${dis}>Ping</button>
          </div>

          ${
            activity.length
              ? `<div class="feed-list">
                  ${activity
                    .slice(0, 8)
                    .map(
                      (ev) => `
                    <div class="feed-item">
                      <span class="dot ${ev.severity === "success" ? "ok" : ev.severity === "warning" ? "warn" : ev.severity === "error" ? "danger" : "info"}" style="margin-top:4px"></span>
                      <div class="feed-body">
                        <div class="feed-title">${esc(ev.title)}</div>
                        <div class="feed-desc">${esc(ev.body)}</div>
                      </div>
                      <span class="feed-time">${esc(relativeTime(ev.ts))}</span>
                    </div>`
                    )
                    .join("")}
                </div>`
              : `<div class="empty">Activity feed is quiet. Pairings, turn-complete hook pings, and test alerts appear here live.</div>`
          }
        </section>
      </div>
    </div>
    <section class="card" aria-label="Antigravity Terms of Service and Acceptable Use" style="gap:6px;padding:10px 12px;">
      <div class="card-head">
        <span style="font-size:11.5px;font-weight:700;color:var(--fg-2);">Antigravity Terms of Service &amp; Acceptable Use</span>
        <span class="badge">Personal Companion</span>
      </div>
      <p class="hint">
        Strictly a personal single-user companion for accessing your own local Antigravity instance from your own Android phone. Do not share pairing URLs or tokens with others or operate as a multi-user proxy/reseller. Uses only officially documented Antigravity interfaces (ConversationService, GetAllPlugins, RefreshMcpServers, SEP-1865 MCP Apps, hooks.json, and read-only ~/.gemini/ inspection) while preserving 100% of native sandbox and approval guardrails.
      </p>
      <p class="hint">
        Unofficial open-source Android remote controller for Antigravity (MIT). Independent community project — not affiliated with or endorsed by Google LLC.
      </p>
    </section>
  `;

  ensureCountdownTicker();
}

root.addEventListener("input", (ev) => {
  const target = ev.target as HTMLInputElement;
  if (target.id === "custom-alert-input") {
    customAlertText = target.value;
  }
});

root.addEventListener("click", async (ev) => {
  const btn = (ev.target as HTMLElement).closest("[data-act]") as HTMLElement | null;
  if (!btn || busy) return;
  const act = btn.dataset.act;

  if (act === "refresh") {
    await callServer("agm_app_action", { action: "refresh_status" });
    toast("Status refreshed");
    return;
  }
  if (act === "start-bridge") {
    await callServer("agm_app_action", { action: "start_bridge" });
    toast("Bridge started");
    return;
  }
  if (act === "stop-bridge") {
    await callServer("agm_app_action", { action: "stop_bridge" });
    toast("Bridge stopped");
    return;
  }
  if (act === "regenerate-qr") {
    await callServer("agm_app_action", { action: "generate_qr", mode: state?.bridge.mode || "lan" });
    toast("Generated fresh 5-min QR code");
    return;
  }
  if (act === "toggle-tunnel") {
    const res = await callServer("agm_app_action", { action: "toggle_tunnel" });
    if (res?.bridge.tunnel.active) {
      toast("Cloudflare Tunnel live");
    } else if (res) {
      toast("Cloudflare Tunnel stopped");
    }
    return;
  }
  if (act === "set-mode" && btn.dataset.mode) {
    const mode = btn.dataset.mode as BridgeMode;
    await callServer("agm_app_action", { action: "generate_qr", mode });
    toast(`Switched to ${mode.toUpperCase()} mode`);
    return;
  }
  if (act === "revoke-device" && btn.dataset.id) {
    await callServer("agm_app_action", { action: "revoke_device", deviceId: btn.dataset.id });
    toast("Device revoked");
    return;
  }
  if (act === "send-test-alert") {
    await callServer("agm_app_action", { action: "send_test_alert" });
    toast("Test alert dispatched over SSE");
    return;
  }
  if (act === "send-custom-alert") {
    const body = customAlertText.trim() || "Ping from Antigravity Mobile Hub";
    customAlertText = "";
    await callServer("agm_app_action", {
      action: "send_test_alert",
      title: "Antigravity Ping",
      body,
      severity: "info",
    });
    toast("Ping dispatched to connected phones");
    return;
  }
  if (act === "copy-code" && state?.pairing) {
    await copyText(state.pairing.code);
    return;
  }
  if (act === "copy-web-url" && state?.pairing) {
    await copyText(state.pairing.webUrl, "pwa-url-input");
    return;
  }
  if (act === "copy-deeplink" && state?.pairing) {
    await copyText(state.pairing.deepLink, "deeplink-input");
    return;
  }
  if (act === "open-web-url" && state?.pairing && canOpenLinks) {
    try {
      await app.openLink({ url: state.pairing.webUrl });
    } catch {
      toast("Could not open link externally");
    }
  }
});

// Register ALL lifecycle handlers BEFORE app.connect() per SEP-1865 / Antigravity MCP App spec
app.ontoolinput = () => {
  if (!state) {
    root.innerHTML = `<div class="empty">Initializing Antigravity Mobile...</div>`;
  }
};

app.ontoolresult = (result: any) => {
  const sc = result?.structuredContent;
  if (sc && sc.bridge) {
    state = sc as HubSnapshot;
    render();
  }
};

app.onhostcontextchanged = (ctx: any) => {
  if (ctx?.theme) {
    applyDocumentTheme(ctx.theme);
    document.documentElement.dataset.theme = ctx.theme;
  }
  if (ctx?.styles?.variables) {
    applyHostStyleVariables(ctx.styles.variables);
  }
};

async function init() {
  try {
    await app.connect();
    const ctx: any = app.getHostContext();
    if (ctx?.theme) {
      applyDocumentTheme(ctx.theme);
      document.documentElement.dataset.theme = ctx.theme;
    }
    if (ctx?.styles?.variables) {
      applyHostStyleVariables(ctx.styles.variables);
    }
    const caps: any = app.getHostCapabilities();
    canOpenLinks = Boolean(caps?.openLinks);
    if (!state) {
      await callServer("agm_app_snapshot", { ensureRunning: true, ensureQr: true });
    }
  } catch (err) {
    root.innerHTML = `<div class="empty">Antigravity Mobile standalone preview (no MCP host connected).<br/><code>${esc(err)}</code></div>`;
  }
}

void init();
