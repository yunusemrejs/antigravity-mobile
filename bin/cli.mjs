#!/usr/bin/env node
/**
 * Antigravity Mobile — Zero-dependency Universal CLI
 *
 * Commands:
 *   install   [--target auto|all|antigravity|claude|codex|opencode|cursor|windsurf|gemini|copilot|agents]
 *             [--scope project|global] [--mode copy|symlink] [--force] [--dry-run]
 *   uninstall [--target auto|all|...] [--scope project|global] [--dry-run]
 *   detect
 *   doctor    [--port 18765]
 *   pair      [--lan|--tunnel|--local] [--port 18765]
 *   start     [--lan|--tunnel|--local] [--port 18765]
 *   status    [--port 18765]
 *   devices   [--all]
 *   revoke    <device-id>
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { getDataDir, readJsonSafe, getServerConfig } from "../server/store.mjs";
import { listDevices, revokeDevice } from "../server/auth-pairing.mjs";
import { renderQrAscii } from "../server/qr-svg.mjs";
import { detectLanIps, findCloudflaredBinary } from "../server/tunnel.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PKG_ROOT = path.resolve(__dirname, "..");
const HOME = os.homedir();
const SKILL_NAMES = ["antigravity-mobile", "remote-pair", "mobile-ops"];
const PLUGIN_ALLOWLIST = [
  "plugin.json",
  "mcp_config.json",
  "hooks.json",
  "README.md",
  "LICENSE",
  "THIRD_PARTY_NOTICES.md",
  "assets",
  "bin",
  "hooks",
  "rules",
  "server",
  "skills",
  "agents",
  "ui",
  "mobile-web",
];

function getPackageVersion() {
  const pkg = readJsonSafe(path.join(PKG_ROOT, "package.json"), {});
  return pkg?.version || "1.0.0";
}

function getHarnesses(cwd) {
  return [
    {
      id: "antigravity",
      label: "Google Antigravity",
      kind: "plugin-global",
      detectPaths: [
        path.join(HOME, ".gemini", "antigravity"),
        path.join(HOME, ".gemini", "config"),
        path.join(cwd, ".antigravity"),
      ],
      detectBins: ["agy"],
      globalDest: path.join(HOME, ".gemini", "config", "plugins", "antigravity-mobile"),
      projectDest: path.join(cwd, ".antigravity", "skills"),
    },
    {
      id: "claude",
      label: "Claude Code",
      kind: "skills",
      detectPaths: [path.join(HOME, ".claude"), path.join(cwd, ".claude")],
      detectBins: ["claude"],
      globalDest: path.join(HOME, ".claude", "skills"),
      projectDest: path.join(cwd, ".claude", "skills"),
    },
    {
      id: "codex",
      label: "OpenAI Codex",
      kind: "skills",
      detectPaths: [path.join(HOME, ".codex"), path.join(cwd, ".codex")],
      detectBins: ["codex"],
      globalDest: path.join(HOME, ".codex", "skills"),
      projectDest: path.join(cwd, ".codex", "skills"),
    },
    {
      id: "opencode",
      label: "OpenCode",
      kind: "skills",
      detectPaths: [path.join(HOME, ".config", "opencode"), path.join(cwd, ".opencode")],
      detectBins: ["opencode"],
      globalDest: path.join(HOME, ".config", "opencode", "skills"),
      projectDest: path.join(cwd, ".opencode", "skills"),
    },
    {
      id: "cursor",
      label: "Cursor",
      kind: "skills",
      detectPaths: [path.join(HOME, ".cursor"), path.join(cwd, ".cursor")],
      detectBins: ["cursor"],
      globalDest: path.join(HOME, ".cursor", "skills"),
      projectDest: path.join(cwd, ".cursor", "skills"),
    },
    {
      id: "windsurf",
      label: "Windsurf",
      kind: "skills",
      detectPaths: [path.join(HOME, ".codeium", "windsurf"), path.join(cwd, ".windsurf")],
      detectBins: ["windsurf"],
      globalDest: path.join(HOME, ".codeium", "windsurf", "skills"),
      projectDest: path.join(cwd, ".windsurf", "skills"),
    },
    {
      id: "gemini",
      label: "Gemini CLI",
      kind: "skills",
      detectPaths: [path.join(HOME, ".gemini"), path.join(cwd, ".gemini")],
      detectBins: ["gemini"],
      globalDest: path.join(HOME, ".gemini", "skills"),
      projectDest: path.join(cwd, ".gemini", "skills"),
    },
    {
      id: "copilot",
      label: "GitHub Copilot",
      kind: "skills",
      detectPaths: [path.join(HOME, ".copilot"), path.join(cwd, ".github")],
      detectBins: ["gh"],
      globalDest: path.join(HOME, ".copilot", "skills"),
      projectDest: path.join(cwd, ".github", "skills"),
    },
    {
      id: "agents",
      label: "Open .agents/ Standard",
      kind: "skills",
      detectPaths: [path.join(HOME, ".agents"), path.join(cwd, ".agents")],
      detectBins: [],
      globalDest: path.join(HOME, ".agents", "skills"),
      projectDest: path.join(cwd, ".agents", "skills"),
    },
  ];
}

function whichBinary(name) {
  const dirs = (process.env.PATH || "").split(path.delimiter).filter(Boolean);
  const extras = ["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin"];
  const seen = new Set();
  for (const dir of [...dirs, ...extras]) {
    if (seen.has(dir)) continue;
    seen.add(dir);
    const full = path.join(dir, process.platform === "win32" ? `${name}.exe` : name);
    try {
      fs.accessSync(full, fs.constants.X_OK);
      return full;
    } catch {
      // keep looking
    }
  }
  return null;
}

function isHarnessDetected(h) {
  if (h.detectPaths.some((p) => fs.existsSync(p))) return true;
  if (h.detectBins.some((b) => Boolean(whichBinary(b)))) return true;
  return false;
}

function isHarnessInstalled(h) {
  if (h.kind === "plugin-global" && fs.existsSync(path.join(h.globalDest, "plugin.json"))) {
    return "global (plugin)";
  }
  if (fs.existsSync(path.join(h.globalDest, "antigravity-mobile", "SKILL.md"))) {
    return "global (skills)";
  }
  if (fs.existsSync(path.join(h.projectDest, "antigravity-mobile", "SKILL.md"))) {
    return "project (skills)";
  }
  return "-";
}

function parseFlags(argv) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--") {
      positional.push(...argv.slice(i + 1));
      break;
    }
    if (arg.startsWith("--")) {
      const eq = arg.indexOf("=");
      if (eq !== -1) {
        flags[arg.slice(2, eq)] = arg.slice(eq + 1);
      } else {
        const key = arg.slice(2);
        const next = argv[i + 1];
        if (
          ["target", "scope", "mode", "port", "data-dir"].includes(key) &&
          next !== undefined &&
          !next.startsWith("-")
        ) {
          flags[key] = next;
          i++;
        } else {
          flags[key] = true;
        }
      }
    } else if (arg === "-h") {
      flags.help = true;
    } else if (arg === "-v") {
      flags.version = true;
    } else {
      positional.push(arg);
    }
  }
  return { positional, flags };
}

function printHelp() {
  const ver = getPackageVersion();
  console.log(`antigravity-mobile v${ver} — Zero-config QR mobile controller for Google Antigravity

Usage:
  antigravity-mobile <command> [options]

Commands:
  install     Install plugin/skills into detected or selected AI harnesses
              [--target auto|all|antigravity|claude|codex|opencode|cursor|windsurf|gemini|copilot|agents]
              [--scope global|project] [--mode copy|symlink] [--force] [--dry-run]
  uninstall   Remove installed plugin/skills from target harness(es)
              [--target auto|all|...] [--scope global|project] [--dry-run]
  detect      Show all 9 supported harnesses and detection/install status
  doctor      Run full environment, manifest, SKILL.md, binary, and Antigravity LS checks
  pair        Start bridge and print scannable ASCII QR code in terminal
              [--lan|--tunnel|--local] [--port 18765]
  start       Run the Antigravity Mobile bridge daemon
              [--lan|--tunnel|--local] [--port 18765]
  status      Inspect running bridge, LAN IP, tunnel availability, and LS status
  devices     List paired Android devices [--all]
  revoke      Revoke a paired device by ID: antigravity-mobile revoke <device-id>

Examples:
  npx antigravity-mobile install --target auto --scope global
  npx antigravity-mobile install --target all --scope project --dry-run
  npx antigravity-mobile pair --lan
  npx antigravity-mobile pair --tunnel
  npx antigravity-mobile doctor
`);
}

function copyRecursive(src, dest) {
  fs.cpSync(src, dest, { recursive: true, force: true });
}

function resolveTargets(targetFlag, harnesses) {
  const raw = String(targetFlag || "auto").toLowerCase().trim();
  if (raw === "all") return harnesses;
  if (raw === "auto") {
    const detected = harnesses.filter(isHarnessDetected);
    if (detected.length > 0) return detected;
    return harnesses.filter((h) => h.id === "antigravity" || h.id === "agents");
  }
  const ids = raw.split(",").map((s) => s.trim()).filter(Boolean);
  const byId = new Map(harnesses.map((h) => [h.id, h]));
  const out = [];
  for (const id of ids) {
    if (!byId.has(id)) {
      throw new Error(
        `Unknown target "${id}". Valid targets: auto, all, ${harnesses.map((h) => h.id).join(", ")}`
      );
    }
    out.push(byId.get(id));
  }
  return out;
}

async function refreshAntigravityMcp() {
  const csrf = process.env.ANTIGRAVITY_CSRF_TOKEN;
  if (!csrf) return false;
  const addr = process.env.ANTIGRAVITY_LS_ADDRESS || "localhost:5387";
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1500);
  try {
    const res = await fetch(
      `http://${addr}/exa.language_server_pb.LanguageServerService/RefreshMcpServers`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-codeium-csrf-token": csrf,
        },
        body: JSON.stringify({ serverName: "antigravity-mobile_mobile" }),
        signal: controller.signal,
      }
    );
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function cmdInstall(flags) {
  const cwd = process.cwd();
  const harnesses = getHarnesses(cwd);
  const scope = String(flags.scope || "global").toLowerCase();
  if (scope !== "global" && scope !== "project") {
    throw new Error(`Invalid --scope "${scope}". Use "global" or "project".`);
  }
  const mode = String(flags.mode || "copy").toLowerCase();
  if (mode !== "copy" && mode !== "symlink") {
    throw new Error(`Invalid --mode "${mode}". Use "copy" or "symlink".`);
  }
  const force = Boolean(flags.force);
  const dryRun = Boolean(flags["dry-run"]);
  const targets = resolveTargets(flags.target, harnesses);

  console.log(
    `${dryRun ? "[DRY-RUN] " : ""}Installing antigravity-mobile (scope=${scope}, mode=${mode}, targets=${targets.map((t) => t.id).join(",")})`
  );

  let changed = 0;
  let antigravityGlobalInstalled = false;

  for (const h of targets) {
    if (h.id === "antigravity" && scope === "global") {
      const dest = h.globalDest;
      const exists = fs.existsSync(dest);
      if (exists && !force && !dryRun) {
        console.log(`  [skip] ${h.label}: ${dest} already exists (pass --force to overwrite)`);
        continue;
      }
      if (dryRun) {
        console.log(
          `  [plan] ${h.label} (${mode}): ${dest} <- runtime plugin bundle (${PLUGIN_ALLOWLIST.length} allowlisted entries, zero node_modules)`
        );
        changed++;
        continue;
      }
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      if (exists) fs.rmSync(dest, { recursive: true, force: true });
      if (mode === "symlink") {
        fs.symlinkSync(PKG_ROOT, dest);
      } else {
        fs.mkdirSync(dest, { recursive: true });
        for (const item of PLUGIN_ALLOWLIST) {
          const src = path.join(PKG_ROOT, item);
          if (fs.existsSync(src)) {
            copyRecursive(src, path.join(dest, item));
          }
        }
        for (const exe of ["bin/agm-node", "bin/cli.mjs"]) {
          const p = path.join(dest, exe);
          if (fs.existsSync(p)) {
            try {
              fs.chmodSync(p, 0o755);
            } catch {
              // ignore on non-POSIX
            }
          }
        }
      }
      console.log(`  [ok]   ${h.label}: installed plugin bundle -> ${dest}`);
      antigravityGlobalInstalled = true;
      changed++;
      continue;
    }

    const baseDest = scope === "global" ? h.globalDest : h.projectDest;
    for (const skillName of SKILL_NAMES) {
      const srcSkill = path.join(PKG_ROOT, "skills", skillName);
      if (!fs.existsSync(srcSkill)) continue;
      const destSkill = path.join(baseDest, skillName);
      const exists = fs.existsSync(destSkill);
      if (exists && !force && !dryRun) {
        console.log(`  [skip] ${h.label} (${skillName}): ${destSkill} exists (use --force)`);
        continue;
      }
      if (dryRun) {
        console.log(`  [plan] ${h.label} (${mode}): ${destSkill} <- skills/${skillName}`);
        changed++;
        continue;
      }
      fs.mkdirSync(baseDest, { recursive: true });
      if (exists) fs.rmSync(destSkill, { recursive: true, force: true });
      if (mode === "symlink") {
        fs.symlinkSync(srcSkill, destSkill);
      } else {
        copyRecursive(srcSkill, destSkill);
      }
      console.log(`  [ok]   ${h.label}: installed skill ${skillName} -> ${destSkill}`);
      changed++;
    }
  }

  if (antigravityGlobalInstalled && !dryRun) {
    const refreshed = await refreshAntigravityMcp();
    if (refreshed) {
      console.log("  [ok]   Triggered Antigravity RefreshMcpServers (antigravity-mobile_mobile)");
    }
  }

  console.log(
    dryRun
      ? `Dry-run complete (${changed} planned operation(s); no files written).`
      : `Install complete (${changed} target operation(s) applied).`
  );
}

function cmdUninstall(flags) {
  const cwd = process.cwd();
  const harnesses = getHarnesses(cwd);
  const scope = String(flags.scope || "global").toLowerCase();
  if (scope !== "global" && scope !== "project") {
    throw new Error(`Invalid --scope "${scope}". Use "global" or "project".`);
  }
  const dryRun = Boolean(flags["dry-run"]);
  const targets = resolveTargets(flags.target || "all", harnesses);
  let removed = 0;

  for (const h of targets) {
    if (h.id === "antigravity" && scope === "global") {
      if (fs.existsSync(h.globalDest)) {
        if (dryRun) {
          console.log(`  [plan] remove ${h.globalDest}`);
        } else {
          fs.rmSync(h.globalDest, { recursive: true, force: true });
          console.log(`  [ok]   removed ${h.globalDest}`);
        }
        removed++;
      }
      continue;
    }
    const baseDest = scope === "global" ? h.globalDest : h.projectDest;
    for (const skillName of SKILL_NAMES) {
      const destSkill = path.join(baseDest, skillName);
      if (fs.existsSync(destSkill)) {
        if (dryRun) {
          console.log(`  [plan] remove ${destSkill}`);
        } else {
          fs.rmSync(destSkill, { recursive: true, force: true });
          console.log(`  [ok]   removed ${destSkill}`);
        }
        removed++;
      }
    }
  }

  console.log(
    dryRun
      ? `Dry-run uninstall complete (${removed} item(s) would be removed).`
      : `Uninstall complete (${removed} item(s) removed).`
  );
}

function cmdDetect() {
  const cwd = process.cwd();
  const harnesses = getHarnesses(cwd);
  const pad = (s, n) => String(s).padEnd(n, " ");

  console.log(
    `${pad("TARGET", 13)} ${pad("HARNESS", 24)} ${pad("DETECTED", 10)} ${pad("INSTALLED", 18)} GLOBAL PATH`
  );
  console.log("-".repeat(104));
  let detectedCount = 0;
  for (const h of harnesses) {
    const det = isHarnessDetected(h);
    if (det) detectedCount++;
    const inst = isHarnessInstalled(h);
    const shortGlobal = h.globalDest.replace(HOME, "~");
    console.log(
      `${pad(h.id, 13)} ${pad(h.label, 24)} ${pad(det ? "yes" : "no", 10)} ${pad(inst, 18)} ${shortGlobal}`
    );
  }
  console.log(`\nDetected ${detectedCount}/${harnesses.length} harnesses on this machine.`);
}

async function probeUrl(url, timeoutMs = 1000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    const text = await res.text();
    return { ok: res.ok, status: res.status, text };
  } catch (err) {
    return { ok: false, status: 0, error: err?.message || String(err) };
  } finally {
    clearTimeout(timer);
  }
}

async function cmdDoctor(flags) {
  const port = Number(flags.port || process.env.AGM_PORT || 18765);
  const dataDir = getDataDir(flags["data-dir"]);
  let failures = 0;

  const report = (level, name, detail) => {
    if (level === "FAIL") failures++;
    console.log(`[${level.padEnd(4, " ")}] ${name.padEnd(28, " ")} ${detail}`);
  };

  // 1. Node version
  const major = Number(process.versions.node.split(".")[0]);
  report(major >= 18 ? "PASS" : "FAIL", "Node.js Runtime", `v${process.versions.node} (requires >=18)`);

  // 2. plugin.json
  const pj = readJsonSafe(path.join(PKG_ROOT, "plugin.json"), null);
  const allowedFields = new Set([
    "name",
    "displayName",
    "version",
    "description",
    "author",
    "homepage",
    "repository",
    "logo",
    "suggestedPrompts",
    "disabled",
  ]);
  const unknownFields = pj ? Object.keys(pj).filter((k) => !allowedFields.has(k)) : ["missing"];
  report(
    pj && pj.name === "antigravity-mobile" && unknownFields.length === 0 ? "PASS" : "FAIL",
    "plugin.json",
    pj
      ? unknownFields.length
        ? `Unknown fields: ${unknownFields.join(", ")}`
        : `${pj.name} v${pj.version}`
      : "Missing or invalid JSON"
  );

  // 3. mcp_config.json
  const mcp = readJsonSafe(path.join(PKG_ROOT, "mcp_config.json"), null);
  const srv = mcp?.mcpServers?.mobile;
  const badCmd = typeof srv?.command === "string" && srv.command.includes("${PLUGIN_ROOT}");
  report(
    srv && !badCmd ? "PASS" : "FAIL",
    "mcp_config.json",
    srv
      ? badCmd
        ? "command contains ${PLUGIN_ROOT}"
        : `server=mobile command=${srv.command}`
      : "Missing mcpServers.mobile"
  );

  // 4. Primary SKILL.md < 200 lines & frontmatter
  const skillPath = path.join(PKG_ROOT, "skills", "antigravity-mobile", "SKILL.md");
  if (fs.existsSync(skillPath)) {
    const raw = fs.readFileSync(skillPath, "utf8");
    const lines = raw.split(/\r?\n/).length;
    const hasFm = /^---\r?\n[\s\S]*?\r?\n---/.test(raw);
    report(
      hasFm && lines < 200 ? "PASS" : "FAIL",
      "skills/antigravity-mobile",
      `${lines} lines (<200 required), frontmatter=${hasFm ? "ok" : "missing"}`
    );
  } else {
    report("FAIL", "skills/antigravity-mobile", "Missing SKILL.md");
  }

  // 5. Compiled MCP App UI
  const hubPath = path.join(PKG_ROOT, "ui", "hub.html");
  if (fs.existsSync(hubPath)) {
    const kb = (fs.statSync(hubPath).size / 1024).toFixed(1);
    report("PASS", "MCP App UI (ui/hub.html)", `${kb} KB compiled bundle`);
  } else {
    report("FAIL", "MCP App UI (ui/hub.html)", "Missing — run `npm run build:ui`");
  }

  // 6. Optional system binaries
  const cf = findCloudflaredBinary();
  report(cf ? "PASS" : "INFO", "cloudflared (4G/5G tunnel)", cf || "Not installed (LAN mode still works; brew install cloudflared)");

  const adb = whichBinary("adb");
  report(adb ? "PASS" : "INFO", "adb (Android USB)", adb || "Not installed (optional; needed only for USB APK install)");

  const javaBin = whichBinary("java");
  let javaNote = "Not installed (optional; needed only to build Android APK)";
  if (javaBin) {
    const ver = spawnSync(javaBin, ["-version"], { encoding: "utf8", timeout: 2000 });
    const firstLine = `${ver.stderr || ver.stdout || ""}`.split(/\r?\n/)[0]?.trim();
    javaNote = firstLine ? `${javaBin} (${firstLine})` : javaBin;
  }
  report(javaBin ? "PASS" : "INFO", "java (Android Gradle)", javaNote);

  // 7. Antigravity LS health + brain directory
  const lsAddr = process.env.ANTIGRAVITY_LS_ADDRESS || "localhost:5387";
  const lsHealth = await probeUrl(`http://${lsAddr}/healthz`, 900);
  report(
    lsHealth.ok ? "PASS" : "INFO",
    "Antigravity LS /healthz",
    lsHealth.ok
      ? `Online at ${lsAddr} (CSRF env: ${process.env.ANTIGRAVITY_CSRF_TOKEN ? "present" : "not set"})`
      : `Unreachable at ${lsAddr} (bridge degrades cleanly to local brain read-only)`
  );

  const brainDir = path.join(HOME, ".gemini", "antigravity", "brain");
  report(
    fs.existsSync(brainDir) ? "PASS" : "INFO",
    "Antigravity Brain Dir",
    fs.existsSync(brainDir) ? brainDir : `Not found (${brainDir})`
  );

  // 8. Local Bridge health & devices
  const bridgeHealth = await probeUrl(`http://127.0.0.1:${port}/api/v1/health`, 700);
  const activeDevices = listDevices(dataDir).filter((d) => !d.revoked);
  report(
    bridgeHealth.ok ? "PASS" : "INFO",
    `Local Bridge (:${port})`,
    bridgeHealth.ok
      ? `Running (${activeDevices.length} paired device(s))`
      : `Not running (${activeDevices.length} paired device(s); run \`antigravity-mobile pair --lan\`)`
  );

  console.log(`\nDoctor summary: ${failures === 0 ? "ALL REQUIRED CHECKS PASSED" : `${failures} required check(s) failed`}`);
  if (failures > 0) process.exit(1);
}

async function cmdStatus(flags) {
  const port = Number(flags.port || process.env.AGM_PORT || 18765);
  const dataDir = getDataDir(flags["data-dir"]);
  const cfg = getServerConfig(dataDir);
  const lanInfo = detectLanIps();
  const lanList = (lanInfo?.interfaces || []).map((i) => `${i.address} (${i.name})`);
  const cf = findCloudflaredBinary();
  const devices = listDevices(dataDir);
  const activeDevices = devices.filter((d) => !d.revoked);
  const runtime = readJsonSafe(path.join(dataDir, "bridge-runtime.json"), null);
  const effectivePort = Number(flags.port || process.env.AGM_PORT || runtime?.port || port);
  const bridgeHealth = await probeUrl(`http://127.0.0.1:${effectivePort}/api/v1/health`, 800);
  const lsAddr = process.env.ANTIGRAVITY_LS_ADDRESS || "localhost:5387";
  const lsHealth = await probeUrl(`http://${lsAddr}/healthz`, 800);

  let parsedHealth = null;
  if (bridgeHealth.ok) {
    try {
      parsedHealth = JSON.parse(bridgeHealth.text);
    } catch {
      parsedHealth = null;
    }
  }

  console.log(`Antigravity Mobile Status`);
  console.log(`  Host:           ${cfg.hostName}`);
  console.log(`  Data Dir:       ${dataDir}`);
  console.log(`  Bridge (:${effectivePort}): ${bridgeHealth.ok ? "ONLINE" : "STOPPED"}`);
  if (runtime?.tunnelUrl) {
    console.log(`  Tunnel URL:     ${runtime.tunnelUrl}`);
  }
  if (parsedHealth?.uptimeSec !== undefined) {
    console.log(`  Uptime:         ${parsedHealth.uptimeSec}s`);
  }
  console.log(`  LAN IPs:        ${lanList.length ? lanList.join(", ") : "none detected"}`);
  console.log(`  cloudflared:    ${cf || "not installed"}`);
  console.log(`  Antigravity LS: ${lsHealth.ok ? `ONLINE (${lsAddr})` : `offline (${lsAddr})`}`);
  console.log(`  Paired Devices: ${activeDevices.length} active (${devices.length} total)`);
}

function cmdDevices(flags) {
  const dataDir = getDataDir(flags["data-dir"]);
  const all = Boolean(flags.all);
  const devices = listDevices(dataDir).filter((d) => all || !d.revoked);
  if (devices.length === 0) {
    console.log("No paired devices found. Run `antigravity-mobile pair --lan` to pair a phone.");
    return;
  }
  const pad = (s, n) => String(s ?? "").padEnd(n, " ");
  console.log(`${pad("DEVICE ID", 22)} ${pad("NAME", 22)} ${pad("PLATFORM", 16)} ${pad("STATUS", 10)} LAST SEEN`);
  console.log("-".repeat(94));
  for (const d of devices) {
    console.log(
      `${pad(d.deviceId, 22)} ${pad(d.deviceName, 22)} ${pad(d.platform, 16)} ${pad(d.revoked ? "revoked" : "active", 10)} ${d.lastSeenAt || d.pairedAt}`
    );
  }
}

function cmdRevoke(positional, flags) {
  const deviceId = positional[1];
  if (!deviceId) {
    throw new Error("Usage: antigravity-mobile revoke <device-id>");
  }
  const dataDir = getDataDir(flags["data-dir"]);
  const res = revokeDevice(deviceId, dataDir);
  if (!res.ok) {
    throw new Error(res.error || `Failed to revoke device ${deviceId}`);
  }
  console.log(`Revoked device ${deviceId} at ${res.revokedAt}. Its Bearer token is immediately invalid.`);
}

async function cmdBridgeRun(modeCmd, flags) {
  const port = Number(flags.port || process.env.AGM_PORT || 18765);
  const dataDir = getDataDir(flags["data-dir"]);
  const useTunnel = Boolean(flags.tunnel);
  const useLan = Boolean(flags.lan) && !useTunnel;
  // Safe loopback-only default; LAN (0.0.0.0) and Cloudflare Tunnel require explicit opt-in flags.
  const mode = useTunnel ? "tunnel" : useLan ? "lan" : "local";
  const host = mode === "lan" ? "0.0.0.0" : "127.0.0.1";

  const { startBridgeServer } = await import("../server/bridge-http.mjs");
  const bridge = await startBridgeServer({
    port,
    host,
    lan: useLan,
    tunnel: useTunnel,
    dataDir,
  });

  const info = bridge.getStatus();
  const actualPort = info.port || port;
  const lanUrl = info.lanUrl || null;
  const localUrl = info.localUrl || `http://127.0.0.1:${actualPort}`;
  const tunnelUrl = info.tunnel?.url || null;
  const primaryUrl = mode === "tunnel" && tunnelUrl ? tunnelUrl : mode === "lan" && lanUrl ? lanUrl : localUrl;

  console.log(`Antigravity Mobile Bridge listening on ${info.host}:${actualPort} (mode=${mode})`);
  console.log(`  Local URL:  ${localUrl}`);
  if (lanUrl && info.lanEnabled) console.log(`  LAN URL:    ${lanUrl}`);
  if (tunnelUrl) console.log(`  Tunnel URL: ${tunnelUrl}`);
  if (mode === "tunnel" && !tunnelUrl) {
    console.log(`  Warning:    Cloudflare Tunnel unavailable (${info.tunnel?.lastError || "check cloudflared"}); fell back to ${primaryUrl}`);
  }

  if (modeCmd === "pair") {
    const pairing = bridge.createPairing({ mode });
    console.log("\nScan this QR code with your Android camera (instant PWA) or Antigravity Mobile app:\n");
    console.log(pairing.qrAscii || renderQrAscii(pairing.webUrl));
    console.log(`\n  Manual Code:  ${pairing.code} (single-use, expires in ${pairing.ttlSec}s)`);
    console.log(`  PWA URL:      ${pairing.webUrl}`);
    console.log(`  Android Link: ${pairing.deepLinkUrl}`);
    console.log(`  Server FP:    ${pairing.fingerprint}`);
  }

  console.log("\nPress Ctrl+C to stop the bridge.");

  let shuttingDown = false;
  const shutdown = async () => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log("\nShutting down Antigravity Mobile bridge...");
    try {
      if (typeof bridge.close === "function") await bridge.close();
      else if (typeof bridge.stop === "function") await bridge.stop();
    } catch {
      // ignore
    }
    process.exit(0);
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

async function main() {
  const { positional, flags } = parseFlags(process.argv.slice(2));
  const cmd = positional[0];

  if (flags.version) {
    console.log(getPackageVersion());
    return;
  }
  if (flags.help || !cmd || cmd === "help") {
    printHelp();
    return;
  }

  switch (cmd) {
    case "install":
      await cmdInstall(flags);
      break;
    case "uninstall":
      cmdUninstall(flags);
      break;
    case "detect":
      cmdDetect();
      break;
    case "doctor":
      await cmdDoctor(flags);
      break;
    case "status":
      await cmdStatus(flags);
      break;
    case "devices":
      cmdDevices(flags);
      break;
    case "revoke":
      cmdRevoke(positional, flags);
      break;
    case "pair":
      await cmdBridgeRun("pair", flags);
      break;
    case "start":
      await cmdBridgeRun("start", flags);
      break;
    default:
      throw new Error(`Unknown command "${cmd}". Run \`antigravity-mobile --help\` for usage.`);
  }
}

main().catch((err) => {
  console.error(`Error: ${err?.message || err}`);
  process.exit(1);
});
