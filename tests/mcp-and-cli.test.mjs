import test from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

function createMcpClient(dataDir) {
  const proc = spawn("sh", [
    path.join(ROOT, "bin", "agm-node"),
    path.join(ROOT, "server", "mcp-server.mjs"),
    `--data-dir=${dataDir}`,
  ], {
    env: {
      ...process.env,
      AGM_PLUGIN_ROOT: ROOT,
      AGM_PLUGIN_DATA: dataDir,
      AGM_DATA_DIR: dataDir,
      AGM_PORT: "0",
    },
    stdio: ["pipe", "pipe", "pipe"],
  });

  let buf = "";
  let stderr = "";
  let nextId = 1;
  const pending = new Map();

  proc.stdout.setEncoding("utf8");
  proc.stderr.setEncoding("utf8");
  proc.stderr.on("data", (chunk) => {
    stderr += chunk;
  });

  proc.stdout.on("data", (chunk) => {
    buf += chunk;
    let idx;
    while ((idx = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 1);
      if (!line) continue;
      const msg = JSON.parse(line);
      if (msg.id !== undefined && pending.has(msg.id)) {
        const { resolve } = pending.get(msg.id);
        pending.delete(msg.id);
        resolve(msg);
      }
    }
  });

  return {
    getStderr() {
      return stderr;
    },
    request(method, params = {}) {
      const id = nextId++;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(
          () => reject(new Error(`Timeout waiting for MCP ${method}. stderr:\n${stderr}`)),
          10000
        );
        pending.set(id, {
          resolve: (msg) => {
            clearTimeout(timer);
            resolve(msg);
          },
        });
        proc.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
      });
    },
    close() {
      return new Promise((done) => {
        if (proc.exitCode !== null) return done();
        proc.once("exit", () => done());
        proc.kill("SIGTERM");
        setTimeout(() => {
          if (proc.exitCode === null) proc.kill("SIGKILL");
          done();
        }, 3000).unref();
      });
    },
  };
}

test("Live stdio MCP server: initialize, tools/list entrypoints & visibility, resources/read MCP App, agm_pair_device & agm_bridge_status", async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "agm-mcp-test-"));
  const client = createMcpClient(dataDir);

  try {
    // 1. initialize
    const init = await client.request("initialize", { protocolVersion: "2025-03-26" });
    assert.ok(init.result, `initialize failed: ${JSON.stringify(init)}`);
    assert.ok(init.result.serverInfo?.name);
    assert.ok(init.result.capabilities?.tools);
    assert.ok(init.result.capabilities?.resources);

    // 2. tools/list: verify agm_open_mobile_hub entrypoints (aux_pane + global) & visibility:["app"] tools
    const toolsRes = await client.request("tools/list");
    const tools = toolsRes.result?.tools || [];
    assert.ok(tools.length >= 8, `Expected >=8 MCP tools, found ${tools.length}`);

    const openHub = tools.find((t) => t.name === "agm_open_mobile_hub");
    assert.ok(openHub, "Missing agm_open_mobile_hub tool");
    assert.equal(openHub._meta?.ui?.resourceUri, "ui://antigravity-mobile/hub.html");
    const entrypoints = openHub._meta?.["com.google.antigravity/ui"]?.entrypoints || [];
    const epTypes = entrypoints.map((e) => e.type).sort();
    assert.deepEqual(epTypes, ["aux_pane", "global"], `Expected aux_pane+global entrypoints, got ${JSON.stringify(entrypoints)}`);

    for (const appOnlyName of ["agm_app_snapshot", "agm_app_action"]) {
      const t = tools.find((x) => x.name === appOnlyName);
      assert.ok(t, `Missing app-only tool ${appOnlyName}`);
      assert.deepEqual(t._meta?.ui?.visibility, ["app"], `${appOnlyName} must set _meta.ui.visibility = ["app"]`);
    }

    for (const requiredName of ["agm_pair_device", "agm_bridge_status", "agm_list_devices", "agm_revoke_device", "agm_notify_phone"]) {
      assert.ok(tools.some((t) => t.name === requiredName), `Missing required tool ${requiredName}`);
    }

    // 3. resources/list & resources/read ui://antigravity-mobile/hub.html
    const resList = await client.request("resources/list");
    const hubRes = (resList.result?.resources || []).find((r) => r.uri === "ui://antigravity-mobile/hub.html");
    assert.ok(hubRes, "Missing ui://antigravity-mobile/hub.html resource");
    assert.equal(hubRes.mimeType, "text/html;profile=mcp-app");

    const resRead = await client.request("resources/read", { uri: "ui://antigravity-mobile/hub.html" });
    const doc = resRead.result?.contents?.[0];
    assert.ok(doc, "resources/read returned empty contents");
    assert.equal(doc.mimeType, "text/html;profile=mcp-app");
    assert.ok(doc.text.length > 3000 && doc.text.length < 10 * 1024 * 1024);
    assert.ok(doc.text.includes("<script") && doc.text.includes("</html>"));

    // 4. agm_pair_device returns real <svg QR + agmobile:// deep-link URI
    const pairCall = await client.request("tools/call", {
      name: "agm_pair_device",
      arguments: { mode: "local", port: 0 },
    });
    assert.ok(!pairCall.result?.isError, `agm_pair_device errored: ${JSON.stringify(pairCall.result)}`);
    const pairJsonStr = JSON.stringify(pairCall.result);
    assert.ok(pairJsonStr.includes("<svg"), "agm_pair_device must include real <svg QR markup");
    assert.ok(pairJsonStr.includes("agmobile://"), "agm_pair_device must include agmobile:// deep-link URI");
    assert.match(pairJsonStr, /[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}/, "agm_pair_device must include 8-char pairing code");

    // 5. agm_bridge_status returns live running status
    const statusCall = await client.request("tools/call", {
      name: "agm_bridge_status",
      arguments: {},
    });
    assert.ok(!statusCall.result?.isError, `agm_bridge_status errored: ${JSON.stringify(statusCall.result)}`);
    assert.ok(statusCall.result?.structuredContent, "agm_bridge_status should return structuredContent");

    // 6. agm_open_mobile_hub works with empty {} args (entrypoint contract)
    const openCall = await client.request("tools/call", {
      name: "agm_open_mobile_hub",
      arguments: {},
    });
    assert.ok(!openCall.result?.isError, `agm_open_mobile_hub({}) errored: ${JSON.stringify(openCall.result)}`);
  } finally {
    await client.close();
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});

test("Hooks CLI smoke tests: valid JSON, empty stdin, and malformed stdin always return valid JSON and exit 0", () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "agm-hooks-test-"));
  try {
    const hookFiles = [
      path.join(ROOT, "hooks", "session-start.mjs"),
      path.join(ROOT, "hooks", "stop.mjs"),
    ];
    const inputs = [
      { label: "valid JSON", stdin: JSON.stringify({ conversationId: "test-conv-123" }) },
      { label: "malformed stdin", stdin: "{not valid json at all!!!" },
      { label: "empty stdin", stdin: "" },
    ];

    for (const hookFile of hookFiles) {
      for (const tc of inputs) {
        const res = spawnSync("sh", [path.join(ROOT, "bin", "agm-node"), hookFile], {
          input: tc.stdin,
          encoding: "utf8",
          timeout: 6000,
          env: {
            ...process.env,
            AGM_DATA_DIR: dataDir,
            AGM_PORT: "1", // unreachable port to verify fast fail-soft
          },
        });
        assert.equal(res.status, 0, `${path.basename(hookFile)} (${tc.label}) exited ${res.status}: ${res.stderr}`);
        const out = (res.stdout || "").trim();
        let parsed;
        assert.doesNotThrow(() => {
          parsed = JSON.parse(out);
        }, `${path.basename(hookFile)} (${tc.label}) printed non-JSON stdout: ${out}`);
        assert.equal(typeof parsed, "object");
        if (tc.label === "malformed stdin") {
          assert.deepEqual(parsed, {}, `${path.basename(hookFile)} on malformed stdin must return {}`);
        }
      }
    }
  } finally {
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});

test("Universal CLI (bin/cli.mjs): --help, detect, doctor, install --target all --scope project --dry-run", () => {
  const cli = path.join(ROOT, "bin", "cli.mjs");

  const help = spawnSync(process.execPath, [cli, "--help"], { encoding: "utf8", timeout: 8000 });
  assert.equal(help.status, 0, `cli --help failed: ${help.stderr}`);
  for (const cmd of ["install", "detect", "doctor", "pair", "start", "status", "devices", "revoke", "uninstall"]) {
    assert.ok(help.stdout.includes(cmd), `cli --help missing command "${cmd}"`);
  }

  const detect = spawnSync(process.execPath, [cli, "detect"], { encoding: "utf8", timeout: 8000 });
  assert.equal(detect.status, 0, `cli detect failed: ${detect.stderr}`);
  assert.ok(/antigravity/i.test(detect.stdout), "cli detect output missing Antigravity");

  const doctor = spawnSync(process.execPath, [cli, "doctor"], { encoding: "utf8", timeout: 10000 });
  assert.equal(doctor.status, 0, `cli doctor failed (status ${doctor.status}):\n${doctor.stdout}\n${doctor.stderr}`);
  assert.ok(doctor.stdout.length > 20, "cli doctor printed empty output");

  const tmpProject = fs.mkdtempSync(path.join(os.tmpdir(), "agm-cli-dryrun-"));
  try {
    const dryRun = spawnSync(
      process.execPath,
      [cli, "install", "--target", "all", "--scope", "project", "--dry-run"],
      { cwd: tmpProject, encoding: "utf8", timeout: 8000 }
    );
    assert.equal(dryRun.status, 0, `cli install --dry-run failed: ${dryRun.stderr}\n${dryRun.stdout}`);
    assert.ok(/dry[- ]?run|would/i.test(dryRun.stdout), `Expected dry-run notice in output:\n${dryRun.stdout}`);
    assert.deepEqual(fs.readdirSync(tmpProject), [], "install --dry-run must NOT create any files in target project");
  } finally {
    fs.rmSync(tmpProject, { recursive: true, force: true });
  }
});

test("npm pack --dry-run: clean runtime package with zero node_modules and required plugin assets", () => {
  const pack = spawnSync("npm", ["pack", "--dry-run", "--json"], {
    cwd: ROOT,
    encoding: "utf8",
    timeout: 15000,
  });
  assert.equal(pack.status, 0, `npm pack --dry-run failed: ${pack.stderr}`);
  const parsed = JSON.parse(pack.stdout);
  const files = (parsed[0]?.files || []).map((f) => f.path);

  const requiredFiles = [
    "plugin.json",
    "mcp_config.json",
    "hooks.json",
    "ui/hub.html",
    "mobile-web/index.html",
    "bin/cli.mjs",
    "bin/agm-node",
    "server/mcp-server.mjs",
    "server/bridge-http.mjs",
    "skills/antigravity-mobile/SKILL.md",
    "LICENSE",
    "THIRD_PARTY_NOTICES.md",
    "README.md",
  ];
  for (const reqFile of requiredFiles) {
    assert.ok(files.includes(reqFile), `npm pack tarball missing required file: ${reqFile}`);
  }
  for (const f of files) {
    assert.ok(!f.startsWith("node_modules/"), `npm pack must NOT bundle node_modules: ${f}`);
    assert.ok(!f.startsWith("android/"), `npm pack should not bloat npm tarball with android/ sources: ${f}`);
  }
});
