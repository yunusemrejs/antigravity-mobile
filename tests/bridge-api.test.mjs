import test from "node:test";
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createPairingSession, getInternalSecret } from "../server/auth-pairing.mjs";
import { startBridgeServer } from "../server/bridge-http.mjs";
import { createAntigravityClient } from "../server/antigravity-client.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

function spawnBridge(dataDir) {
  return new Promise((resolve, reject) => {
    const proc = spawn(
      process.execPath,
      [path.join(ROOT, "server", "bridge-http.mjs"), "--port=0", `--data-dir=${dataDir}`],
      {
        env: {
          ...process.env,
          AGM_DATA_DIR: dataDir,
          // Use a sentinel CSRF token in isolated env so we can verify it never leaks in HTTP responses
          ANTIGRAVITY_CSRF_TOKEN: process.env.ANTIGRAVITY_CSRF_TOKEN || "sentinel_csrf_never_leak_99887766",
        },
        stdio: ["ignore", "pipe", "pipe"],
      }
    );

    let out = "";
    let err = "";
    const timer = setTimeout(() => {
      proc.kill("SIGKILL");
      reject(new Error(`Timed out waiting for bridge startup.\nstdout: ${out}\nstderr: ${err}`));
    }, 10000);

    proc.stdout.setEncoding("utf8");
    proc.stderr.setEncoding("utf8");

    proc.stdout.on("data", (chunk) => {
      out += chunk;
      const m = /listening on ([^:\s]+):(\d+)/i.exec(out);
      if (m) {
        clearTimeout(timer);
        const host = m[1];
        const port = Number(m[2]);
        resolve({
          proc,
          host,
          port,
          baseUrl: `http://127.0.0.1:${port}`,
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
        });
      }
    });

    proc.stderr.on("data", (chunk) => {
      err += chunk;
    });

    proc.once("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`Bridge exited prematurely with code ${code}.\nstdout: ${out}\nstderr: ${err}`));
    });
  });
}

function sendRawHttp(port, rawRequest) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host: "127.0.0.1", port }, () => {
      socket.write(rawRequest);
    });
    let data = "";
    socket.setEncoding("utf8");
    socket.on("data", (chunk) => {
      data += chunk;
    });
    socket.on("end", () => resolve(data));
    socket.on("error", reject);
    setTimeout(() => {
      socket.destroy();
      resolve(data);
    }, 3000).unref();
  });
}

test("Live HTTP Bridge API: auth, all /api/v1 endpoints, path traversal, delete guard, SSE live notify, revoke -> 401", async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "agm-bridge-test-"));
  const bridge = await spawnBridge(dataDir);
  const csrfSentinel = process.env.ANTIGRAVITY_CSRF_TOKEN || "sentinel_csrf_never_leak_99887766";

  try {
    // Default bind MUST be loopback 127.0.0.1 when --lan is not passed
    assert.equal(bridge.host, "127.0.0.1", "Bridge must default to loopback-only 127.0.0.1");

    // 1. Public /api/v1/health + security headers
    const healthRes = await fetch(`${bridge.baseUrl}/api/v1/health`);
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.headers.get("x-content-type-options"), "nosniff");
    assert.equal(healthRes.headers.get("x-frame-options"), "DENY");
    const healthText = await healthRes.text();
    assert.ok(!healthText.includes(csrfSentinel), "CSRF token leaked in /api/v1/health");
    const health = JSON.parse(healthText);
    assert.equal(health.ok, true);
    assert.equal(health.service, "antigravity-mobile");
    assert.match(health.fingerprint, /^[0-9a-f]{16}$/);

    // 2. Unauthenticated 401 rejection on protected endpoints
    for (const p of ["/api/v1/overview", "/api/v1/sessions", "/api/v1/swarms", "/api/v1/devices", "/api/v1/stream"]) {
      const r = await fetch(`${bridge.baseUrl}${p}`);
      assert.equal(r.status, 401, `Expected 401 on unauthenticated GET ${p}, got ${r.status}`);
    }

    // 3. Path traversal rejection (raw TCP + URL-encoded)
    const rawTraversal = await sendRawHttp(
      bridge.port,
      `GET /../../etc/passwd HTTP/1.1\r\nHost: 127.0.0.1:${bridge.port}\r\nConnection: close\r\n\r\n`
    );
    const statusLine = rawTraversal.split("\r\n")[0] || "";
    assert.match(statusLine, /^HTTP\/1\.1 (400|403|404)\b/, `Raw path traversal returned unexpected status: ${statusLine}`);
    assert.ok(!rawTraversal.includes("root:x:0:0") && !rawTraversal.includes("root:*:0:0"), "Path traversal leaked /etc/passwd!");

    const encTraversal = await sendRawHttp(
      bridge.port,
      `GET /%2e%2e/%2e%2e/etc/passwd HTTP/1.1\r\nHost: 127.0.0.1:${bridge.port}\r\nConnection: close\r\n\r\n`
    );
    const encStatusLine = encTraversal.split("\r\n")[0] || "";
    assert.match(encStatusLine, /^HTTP\/1\.1 (400|403|404)\b/, `Encoded traversal status: ${encStatusLine}`);
    assert.ok(!encTraversal.includes("root:*:0:0") && !encTraversal.includes("root:x:0:0"));

    const mixedTraversal = await sendRawHttp(
      bridge.port,
      `GET /..%2f..%2fetc/passwd HTTP/1.1\r\nHost: 127.0.0.1:${bridge.port}\r\nConnection: close\r\n\r\n`
    );
    const mixedStatusLine = mixedTraversal.split("\r\n")[0] || "";
    assert.match(mixedStatusLine, /^HTTP\/1\.1 (400|403|404)\b/, `Mixed traversal status: ${mixedStatusLine}`);
    assert.ok(!mixedTraversal.includes("root:*:0:0") && !mixedTraversal.includes("root:x:0:0"));

    // 4. Pairing exchange via HTTP
    const pairSession = createPairingSession({
      baseUrl: bridge.baseUrl,
      hostName: "BridgeTestHost",
      dataDir,
    });
    const exRes = await fetch(`${bridge.baseUrl}/api/v1/pair/exchange`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        code: pairSession.code,
        deviceName: "Pixel 9 Test",
        platform: "android-pwa",
      }),
    });
    assert.equal(exRes.status, 200);
    const exData = await exRes.json();
    assert.equal(exData.ok, true);
    assert.ok(exData.deviceId);
    assert.ok(exData.token);

    // Replay over HTTP must fail with 401
    const replayRes = await fetch(`${bridge.baseUrl}/api/v1/pair/exchange`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: pairSession.code, deviceName: "Replay", platform: "android" }),
    });
    assert.equal(replayRes.status, 401);

    const authHeaders = { Authorization: `Bearer ${exData.token}` };

    // 5. All authenticated read endpoints (verify exact structured JSON & zero secret leakage)
    const endpointChecks = [
      ["/api/v1/overview", (j) => assert.ok(typeof j === "object" && j !== null && ("hostName" in j || "counts" in j || "sessions" in j))],
      ["/api/v1/sessions", (j) => assert.ok(Array.isArray(j.sessions), "/api/v1/sessions must return sessions[]")],
      ["/api/v1/swarms", (j) => assert.ok(Array.isArray(j.swarms), "/api/v1/swarms must return swarms[]")],
      ["/api/v1/projects", (j) => assert.ok(Array.isArray(j.projects), "/api/v1/projects must return projects[]")],
      ["/api/v1/agents", (j) => assert.ok(Array.isArray(j.agents), "/api/v1/agents must return agents[]")],
      ["/api/v1/plugins", (j) => assert.ok(Array.isArray(j.plugins), "/api/v1/plugins must return plugins[]")],
      ["/api/v1/mcp", (j) => assert.ok(Array.isArray(j.servers), "/api/v1/mcp must return servers[]")],
      ["/api/v1/devices", (j) => assert.ok(Array.isArray(j.devices), "/api/v1/devices must return devices[]")],
      ["/api/v1/alerts", (j) => assert.ok(Array.isArray(j.alerts), "/api/v1/alerts must return alerts[]")],
    ];
    for (const [ep, verifyShape] of endpointChecks) {
      const r = await fetch(`${bridge.baseUrl}${ep}`, { headers: authHeaders });
      assert.equal(r.status, 200, `Authenticated GET ${ep} failed with ${r.status}`);
      const txt = await r.text();
      assert.ok(!txt.includes(csrfSentinel), `CSRF token leaked in ${ep}!`);
      assert.ok(!txt.includes(exData.token), `Raw Bearer token leaked in ${ep}!`);
      const json = JSON.parse(txt);
      verifyShape(json);
    }

    // Verify /api/v1/devices lists our device cleanly without tokenHash
    const devsRes = await fetch(`${bridge.baseUrl}/api/v1/devices`, { headers: authHeaders });
    const devsJson = await devsRes.json();
    const myDev = devsJson.devices.find((d) => d.deviceId === exData.deviceId);
    assert.ok(myDev, "Paired device missing from /api/v1/devices");
    assert.equal("tokenHash" in myDev, false);
    assert.equal("token" in myDev, false);

    // 5b. Verify ETag / 304 Not Modified & Gzip compression on warm cached endpoint
    const ov1 = await fetch(`${bridge.baseUrl}/api/v1/overview`, { headers: authHeaders });
    const etag = ov1.headers.get("etag");
    assert.ok(etag, "/api/v1/overview must emit an ETag header");
    const ov304 = await fetch(`${bridge.baseUrl}/api/v1/overview`, {
      headers: { ...authHeaders, "If-None-Match": etag },
    });
    assert.equal(ov304.status, 304, "Conditional GET with matching ETag must return 304");
    // Verify Gzip on static /app.js (always >1KB even on clean CI runners with 0 local sessions)
    const gzCheck = await new Promise((resolve, reject) => {
      const req = http.get(
        `${bridge.baseUrl}/app.js`,
        { headers: { "Accept-Encoding": "gzip" } },
        (res) => {
          const chunks = [];
          res.on("data", (c) => chunks.push(c));
          res.on("end", () =>
            resolve({
              status: res.statusCode,
              encoding: res.headers["content-encoding"],
              bytes: Buffer.concat(chunks).length,
            })
          );
        }
      );
      req.on("error", reject);
    });
    assert.equal(gzCheck.status, 200);
    assert.equal(gzCheck.encoding, "gzip", "/app.js (>1KB) must compress with gzip when requested");
    assert.ok(gzCheck.bytes > 0);

    // 6. DELETE /api/v1/sessions/x without X-Confirm-Delete: true -> 400 or 403
    const delNoConfirm = await fetch(`${bridge.baseUrl}/api/v1/sessions/nonexistent-session-x`, {
      method: "DELETE",
      headers: authHeaders,
    });
    assert.ok(
      delNoConfirm.status === 400 || delNoConfirm.status === 403,
      `DELETE session without X-Confirm-Delete must return 400/403, got ${delNoConfirm.status}`
    );

    // 7. Internal notify rejects wrong secret with 401
    const badNotify = await fetch(`${bridge.baseUrl}/api/v1/internal/notify`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-agm-internal-secret": "bad-secret-value-00000000",
      },
      body: JSON.stringify({ title: "Spoof", body: "Nope" }),
    });
    assert.equal(badNotify.status, 401);

    // 8. Real SSE /api/v1/stream receives live event when /api/v1/internal/notify fires!
    const internalSecret = getInternalSecret(dataDir);
    const alertMarker = `Turn complete marker ${Date.now()}`;

    const receivedAlert = await new Promise((resolve, reject) => {
      const sseReq = http.get(
        `${bridge.baseUrl}/api/v1/stream?token=${encodeURIComponent(exData.token)}`,
        (res) => {
          assert.equal(res.statusCode, 200);
          assert.match(res.headers["content-type"] || "", /text\/event-stream/i);
          res.setEncoding("utf8");

          let buffer = "";
          let notifyFired = false;
          const timer = setTimeout(() => {
            sseReq.destroy();
            reject(new Error(`Timed out waiting for SSE alert event. Buffer:\n${buffer}`));
          }, 8000);

          const fireNotify = () => {
            if (notifyFired) return;
            notifyFired = true;
            fetch(`${bridge.baseUrl}/api/v1/internal/notify`, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "x-agm-internal-secret": internalSecret,
              },
              body: JSON.stringify({
                title: "Build Finished",
                body: alertMarker,
                severity: "success",
                source: "test",
              }),
            }).catch((err) => {
              clearTimeout(timer);
              sseReq.destroy();
              reject(err);
            });
          };

          res.on("data", (chunk) => {
            buffer += chunk;
            if (!notifyFired && buffer.includes("retry:")) {
              // Give stream registration a brief tick then trigger internal notify
              setTimeout(fireNotify, 50);
            }
            const blocks = buffer.split("\n\n");
            buffer = blocks.pop() || "";
            for (const block of blocks) {
              const eventMatch = /^event:\s*(.+)$/m.exec(block);
              const dataMatch = /^data:\s*(.+)$/m.exec(block);
              if (eventMatch && eventMatch[1].trim() === "alert" && dataMatch) {
                const parsed = JSON.parse(dataMatch[1]);
                if (parsed.body === alertMarker) {
                  clearTimeout(timer);
                  sseReq.destroy();
                  resolve(parsed);
                }
              }
            }
          });
        }
      );
      sseReq.on("error", (err) => {
        if (err.code !== "ECONNRESET") reject(err);
      });
    });

    assert.equal(receivedAlert.title, "Build Finished");
    assert.equal(receivedAlert.body, alertMarker);
    assert.equal(receivedAlert.severity, "success");

    // 9. Revoke device via DELETE /api/v1/devices/:id -> subsequent call gets 401
    const revokeRes = await fetch(`${bridge.baseUrl}/api/v1/devices/${exData.deviceId}`, {
      method: "DELETE",
      headers: authHeaders,
    });
    assert.equal(revokeRes.status, 200);
    const revokeJson = await revokeRes.json();
    assert.equal(revokeJson.ok, true);

    const afterRevoke = await fetch(`${bridge.baseUrl}/api/v1/overview`, { headers: authHeaders });
    assert.equal(afterRevoke.status, 401, "Revoked device token must receive 401 immediately");
  } finally {
    await bridge.close();
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});

test("Root-cause #23 invariants: project session filter, >300KB intact transcript + merged continuations, safe workspace-path prompting", async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "agm-rc23-data-"));
  const fakeHome = fs.mkdtempSync(path.join(os.tmpdir(), "agm-rc23-home-"));
  const appDataDir = path.join(fakeHome, ".gemini", "antigravity");
  const brainDir = path.join(appDataDir, "brain");
  const wsPath = path.join(fakeHome, "workspace", "alpha-app");
  const betaPath = path.join(fakeHome, "workspace", "beta-other");
  fs.mkdirSync(wsPath, { recursive: true });
  fs.mkdirSync(betaPath, { recursive: true });

  // Seed a >300KB transcript for sess-alpha-1 plus a linked continuation cont-alpha-2
  const sess1Dir = path.join(brainDir, "sess-alpha-1", ".system_generated", "logs");
  const sess2Dir = path.join(brainDir, "cont-alpha-2", ".system_generated", "logs");
  const sess3Dir = path.join(brainDir, "sess-beta-9", ".system_generated", "logs");
  fs.mkdirSync(sess1Dir, { recursive: true });
  fs.mkdirSync(sess2Dir, { recursive: true });
  fs.mkdirSync(sess3Dir, { recursive: true });

  const padLine = (idx) =>
    JSON.stringify({
      type: "PLANNER_RESPONSE",
      status: "DONE",
      response: `Assistant turn ${idx}: ` + "x".repeat(4500),
    });
  const lines1 = [
    JSON.stringify({
      type: "USER_INPUT",
      status: "DONE",
      content: `Active Workspaces:\n- ${wsPath}\n<USER_REQUEST>First message in alpha-app</USER_REQUEST>`,
    }),
  ];
  // 80 * ~4.6KB = ~370KB (>256KB old cap!)
  for (let i = 1; i <= 80; i++) lines1.push(padLine(i));
  lines1.push(
    JSON.stringify({
      type: "USER_INPUT",
      status: "DONE",
      content: "<USER_REQUEST>Final turn before continuation</USER_REQUEST>",
    }),
    JSON.stringify({
      type: "PLANNER_RESPONSE",
      status: "DONE",
      response: "Final reply in parent session.",
    })
  );
  fs.writeFileSync(path.join(sess1Dir, "transcript.jsonl"), lines1.join("\n") + "\n", "utf8");

  const lines2 = [
    JSON.stringify({
      type: "USER_INPUT",
      status: "DONE",
      content: "<USER_REQUEST>Follow-up from phone</USER_REQUEST>",
    }),
    JSON.stringify({
      type: "PLANNER_RESPONSE",
      status: "DONE",
      response: "Merged continuation response!",
    }),
  ];
  fs.writeFileSync(path.join(sess2Dir, "transcript.jsonl"), lines2.join("\n") + "\n", "utf8");
  fs.writeFileSync(
    path.join(sess3Dir, "transcript.jsonl"),
    JSON.stringify({
      type: "USER_INPUT",
      status: "DONE",
      content: `Active Workspaces:\n- ${betaPath}\n<USER_REQUEST>Hello beta</USER_REQUEST>`,
    }) + "\n",
    "utf8"
  );

  // Mock loopback Antigravity Language Server ConversationService (real protobuf JSON shape)
  const createBodies = [];
  const conversations = [
    {
      id: "sess-alpha-1",
      metadata: { createTime: "2026-11-29T10:00:00Z", tags: ["workspace:alpha-app"] },
      annotations: { title: "Alpha App Feature", tags: ["workspace:alpha-app"] },
      state: { runState: "RUN_STATE_IDLE", updateTime: "2026-11-29T10:05:00Z" },
    },
    {
      id: "cont-alpha-2",
      metadata: { createTime: "2026-11-29T10:06:00Z", tags: ["mobile", "continue:sess-alpha-1", "workspace:alpha-app"] },
      annotations: { title: "Continue: Alpha App Feature", tags: ["mobile", "continue:sess-alpha-1"] },
      state: { runState: "RUN_STATE_IDLE", updateTime: "2026-11-29T10:07:00Z" },
    },
    {
      id: "sess-beta-9",
      metadata: { createTime: "2026-11-29T09:00:00Z", tags: ["workspace:beta-other"] },
      annotations: { title: "Beta Unrelated", tags: ["workspace:beta-other"] },
      state: { runState: "RUN_STATE_IDLE", updateTime: "2026-11-29T09:01:00Z" },
    },
  ];

  const mockLs = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {};
    res.setHeader("Content-Type", "application/json");
    if (req.url === "/product.v1.ConversationService/ListConversations") {
      res.end(JSON.stringify({ conversations }));
      return;
    }
    if (req.url === "/product.v1.ConversationService/GetConversation") {
      const found = conversations.find((c) => c.id === body.conversationId);
      res.end(JSON.stringify({ conversation: found || null }));
      return;
    }
    if (req.url === "/product.v1.ConversationService/CreateConversation") {
      createBodies.push(body);
      const id = `created-${createBodies.length}`;
      const now = new Date().toISOString();
      const conv = {
        id,
        metadata: { createTime: now, tags: body.tags || [] },
        annotations: { title: body.title || "Mobile Chat", tags: body.tags || [] },
        state: { runState: "RUN_STATE_RUNNING", updateTime: now },
      };
      conversations.unshift(conv);
      res.end(JSON.stringify({ conversation: conv }));
      return;
    }
    res.end(JSON.stringify({}));
  });

  await new Promise((r) => mockLs.listen(0, "127.0.0.1", r));
  const lsPort = mockLs.address().port;

  const client = createAntigravityClient({
    dataDir,
    homeDir: fakeHome,
    appDataDir,
    lsAddress: `127.0.0.1:${lsPort}`,
    csrfToken: "mock_csrf_token_rc23",
    workspacePath: wsPath,
  });

  const bridge = await startBridgeServer({
    port: 0,
    dataDir,
    client,
  });

  try {
    const pair = bridge.createPairing({ mode: "local" });
    const ex = await fetch(`${bridge.localUrl}/api/v1/pair/exchange`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: pair.code, deviceName: "RC23Phone", platform: "android" }),
    }).then((r) => r.json());
    const auth = { Authorization: `Bearer ${ex.token}` };

    // 1. GET /api/v1/projects keeps projectId null (never a /... path) and includes sessionsPreview
    const projRes = await fetch(`${bridge.localUrl}/api/v1/projects`, { headers: auth }).then((r) => r.json());
    const alphaProj = projRes.projects.find((p) => p.name === "alpha-app");
    assert.ok(alphaProj, "alpha-app project missing from /api/v1/projects");
    assert.ok(
      alphaProj.projectId === null || (!alphaProj.projectId.startsWith("/") && !alphaProj.projectId.includes("/")),
      `Filesystem path must NEVER be returned as projectId, got: ${alphaProj.projectId}`
    );
    assert.ok(Array.isArray(alphaProj.recentSessionIds) && alphaProj.recentSessionIds.includes("sess-alpha-1"));

    // 2. GET /api/v1/sessions?project= matches by both project name AND workspace path
    const byName = await fetch(`${bridge.localUrl}/api/v1/sessions?project=alpha-app`, { headers: auth }).then((r) => r.json());
    assert.ok(byName.sessions.some((s) => s.id === "sess-alpha-1"));
    assert.ok(!byName.sessions.some((s) => s.id === "sess-beta-9"), "Unrelated project leaked into filtered sessions");

    const byPath = await fetch(
      `${bridge.localUrl}/api/v1/sessions?project=${encodeURIComponent(wsPath)}`,
      { headers: auth }
    ).then((r) => r.json());
    assert.ok(byPath.sessions.some((s) => s.id === "sess-alpha-1"));
    assert.ok(!byPath.sessions.some((s) => s.id === "sess-beta-9"));

    // 3. GET /api/v1/sessions/sess-alpha-1 returns intact >300KB transcript AND merged continuation
    const detail = await fetch(`${bridge.localUrl}/api/v1/sessions/sess-alpha-1?maxEvents=200`, {
      headers: auth,
    }).then((r) => r.json());
    assert.equal(detail.ok, true);
    assert.ok(detail.events.some((e) => e.text.includes("First message in alpha-app")), "Missing start of >300KB transcript");
    assert.ok(detail.events.some((e) => e.text.includes("Final reply in parent session")), "Missing end of >300KB transcript");
    assert.ok(detail.events.some((e) => e.text.includes("Merged continuation response!")), "Missing merged continuation event");
    assert.equal(detail.activeConversationId, "cont-alpha-2");

    // 4. POST /api/v1/sessions with workspace-path passed in projectId NEVER forwards path as projectId to LS
    const createRes = await fetch(`${bridge.localUrl}/api/v1/sessions`, {
      method: "POST",
      headers: { ...auth, "Content-Type": "application/json" },
      body: JSON.stringify({ projectId: wsPath, title: "Workspace Test", prompt: "Run status" }),
    });
    assert.equal(createRes.status, 201);
    assert.equal(createBodies.length, 1);
    assert.equal(createBodies[0].projectId, undefined, "Filesystem path MUST NOT be sent as projectId to CreateConversation");
    assert.ok(createBodies[0].tags.includes("workspace:alpha-app"));

    // 5. POST /api/v1/sessions/sess-alpha-1/prompt sends follow-up safely without path-as-projectId
    const promptRes = await fetch(`${bridge.localUrl}/api/v1/sessions/sess-alpha-1/prompt`, {
      method: "POST",
      headers: { ...auth, "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: "Check git diff", model: "flash" }),
    });
    assert.equal(promptRes.status, 201);
    const promptJson = await promptRes.json();
    assert.equal(promptJson.ok, true);
    assert.equal(promptJson.delivered, true);
    assert.ok(promptJson.conversationId);
    assert.equal(createBodies[1].projectId, undefined, "Follow-up prompt must not forward filesystem path as projectId");

    // 6. Swarm timestamps (mtimeMs) and integer metrics must ALWAYS serialize as JSON integers (never APFS floats)
    const swarmDir = path.join(fakeHome, ".gemini", "antigravity", "brain", "sess-alpha-1", ".system_generated", "swarm");
    fs.mkdirSync(swarmDir, { recursive: true });
    fs.writeFileSync(
      path.join(swarmDir, "members.json"),
      JSON.stringify({ title: "Float Check Swarm", members: { coordinator: { role: "coordinator", state: "waiting", last_read_seq: 2 } } }),
      "utf8"
    );
    fs.writeFileSync(
      path.join(swarmDir, "board.jsonl"),
      JSON.stringify({ seq: 1, agent: "coordinator", text: "Ready", time: "2026-11-30T00:30:23.021Z" }) + "\n",
      "utf8"
    );
    // Force a sub-millisecond mtime to reproduce macOS APFS statSync().mtimeMs fractional numbers
    const fracSec = 1795998623.02175;
    fs.utimesSync(path.join(swarmDir, "board.jsonl"), fracSec, fracSec);

    function assertNoFloatNumbers(val, jsonPath = "$") {
      if (typeof val === "number") {
        assert.ok(Number.isInteger(val), `Expected JSON integer at ${jsonPath}, got float ${val}`);
      } else if (Array.isArray(val)) {
        val.forEach((v, idx) => assertNoFloatNumbers(v, `${jsonPath}[${idx}]`));
      } else if (val && typeof val === "object") {
        for (const [k, v] of Object.entries(val)) assertNoFloatNumbers(v, `${jsonPath}.${k}`);
      }
    }

    for (const ep of [
      "/api/v1/overview?fresh=1",
      "/api/v1/models",
      "/api/v1/swarms",
      "/api/v1/swarms/sess-alpha-1",
      "/api/v1/sessions/sess-alpha-1?maxEvents=50",
    ]) {
      const payload = await fetch(`${bridge.localUrl}${ep}`, { headers: auth }).then((r) => r.json());
      assertNoFloatNumbers(payload, ep);
    }

    // 7. GET /api/v1/models exposes real Antigravity catalog + effort tiers and POST /api/v1/sessions resolves model+effort
    const modelsPayload = await fetch(`${bridge.localUrl}/api/v1/models`, { headers: auth }).then((r) => r.json());
    assert.ok(Array.isArray(modelsPayload.models) && modelsPayload.models.some((m) => m.id === "gemini-4-neon"));
    assert.ok(modelsPayload.models.some((m) => m.id === "claude-opus-5-5"));
    assert.ok(modelsPayload.models.find((m) => m.id === "gemini-4-neon").efforts.includes("xhigh"));

    const effortSessionRes = await fetch(`${bridge.localUrl}/api/v1/sessions`, {
      method: "POST",
      headers: { ...auth, "Content-Type": "application/json" },
      body: JSON.stringify({ model: "claude-opus-5-5", effort: "xhigh", prompt: "Audit architecture" }),
    });
    assert.equal(effortSessionRes.status, 201);
    assert.equal(
      createBodies[createBodies.length - 1].model,
      "claude-opus-5-5-high",
      "Unsupported xhigh effort on claude-opus-5-5 must clamp cleanly to high"
    );

    // 8. File-by-file Git diff viewer: modified + untracked + sensitive .env masking + traversal block
    execFileSync("git", ["-C", wsPath, "init", "-q"]);
    execFileSync("git", ["-C", wsPath, "config", "core.excludesfile", "/dev/null"]);
    execFileSync("git", ["-C", wsPath, "config", "user.email", "dev@example.com"]);
    execFileSync("git", ["-C", wsPath, "config", "user.name", "Dev"]);
    fs.writeFileSync(path.join(wsPath, "app.js"), "export const v = 1;\nconsole.log(v);\n", "utf8");
    execFileSync("git", ["-C", wsPath, "add", "app.js"]);
    execFileSync("git", ["-C", wsPath, "commit", "-q", "-m", "initial"]);
    // Mutate tracked file, add untracked file, add sensitive .env
    fs.writeFileSync(path.join(wsPath, "app.js"), "export const v = 2;\nexport const ok = true;\nconsole.log(v);\n", "utf8");
    fs.writeFileSync(path.join(wsPath, "new-helper.js"), "export function sum(a, b) {\n  return a + b;\n}\n", "utf8");
    fs.writeFileSync(path.join(wsPath, ".env"), "API_SECRET=super-secret-value-12345\n", "utf8");

    const projDiffList = await fetch(`${bridge.localUrl}/api/v1/projects/diff?project=alpha-app`, { headers: auth }).then((r) => r.json());
    assert.equal(projDiffList.ok, true);
    assert.equal(projDiffList.isGit, true);
    assert.ok(projDiffList.totalFiles >= 3);
    assertNoFloatNumbers(projDiffList, "/api/v1/projects/diff");
    const modEntry = projDiffList.files.find((f) => f.path === "app.js");
    const newEntry = projDiffList.files.find((f) => f.path === "new-helper.js");
    const envEntry = projDiffList.files.find((f) => f.path === ".env");
    assert.equal(modEntry?.status, "M");
    assert.equal(modEntry?.additions, 2);
    assert.equal(modEntry?.deletions, 1);
    assert.equal(newEntry?.status, "U");
    assert.equal(newEntry?.additions, 3);
    assert.equal(envEntry?.sensitive, true);

    // Fetch single tracked file diff via session endpoint
    const sessFileDiff = await fetch(
      `${bridge.localUrl}/api/v1/sessions/sess-alpha-1/diff?file=${encodeURIComponent("app.js")}`,
      { headers: auth }
    ).then((r) => r.json());
    assert.equal(sessFileDiff.ok, true);
    assert.match(sessFileDiff.diff, /-export const v = 1;/);
    assert.match(sessFileDiff.diff, /\+export const v = 2;/);
    assert.match(sessFileDiff.diff, /\+export const ok = true;/);

    // Fetch untracked file diff
    const newFileDiff = await fetch(
      `${bridge.localUrl}/api/v1/projects/diff?project=alpha-app&file=${encodeURIComponent("new-helper.js")}`,
      { headers: auth }
    ).then((r) => r.json());
    assert.equal(newFileDiff.ok, true);
    assert.equal(newFileDiff.status, "U");
    assert.match(newFileDiff.diff, /\+export function sum/);

    // Sensitive .env diff must NEVER expose content
    const envFileDiff = await fetch(
      `${bridge.localUrl}/api/v1/projects/diff?project=alpha-app&file=${encodeURIComponent(".env")}`,
      { headers: auth }
    ).then((r) => r.json());
    assert.equal(envFileDiff.ok, true);
    assert.equal(envFileDiff.sensitive, true);
    assert.equal(envFileDiff.diff, "");
    assert.ok(!JSON.stringify(envFileDiff).includes("super-secret-value-12345"));

    // Negative trust-boundary tests: path traversal (400) & unknown workspace (404)
    const travRes = await fetch(
      `${bridge.localUrl}/api/v1/projects/diff?project=alpha-app&file=${encodeURIComponent("../etc/passwd")}`,
      { headers: auth }
    );
    assert.equal(travRes.status, 400);
    const unknownProjRes = await fetch(
      `${bridge.localUrl}/api/v1/projects/diff?project=${encodeURIComponent("/etc")}`,
      { headers: auth }
    );
    assert.equal(unknownProjRes.status, 404);

    // Cursor pagination & mtime cache on GET /api/v1/sessions/:id?maxEvents=&before=
    const latestPage = await fetch(
      `${bridge.localUrl}/api/v1/sessions/sess-alpha-1?maxEvents=10`,
      { headers: auth }
    ).then((r) => r.json());
    assert.equal(latestPage.ok, true);
    assert.equal(latestPage.events.length, 10);
    assert.ok(latestPage.totalEvents >= 80, `Expected >=80 totalEvents, got ${latestPage.totalEvents}`);
    assert.equal(latestPage.hasMore, true);
    assert.equal(latestPage.oldestIndex, latestPage.totalEvents - 10);
    assert.match(latestPage.events[latestPage.events.length - 1].text, /Merged continuation response!/);

    const olderPage = await fetch(
      `${bridge.localUrl}/api/v1/sessions/sess-alpha-1?maxEvents=10&before=${latestPage.oldestIndex}`,
      { headers: auth }
    ).then((r) => r.json());
    assert.equal(olderPage.ok, true);
    assert.equal(olderPage.events.length, 10);
    assert.equal(olderPage.oldestIndex, latestPage.oldestIndex - 10);
    assert.equal(olderPage.hasMore, true);
    assertNoFloatNumbers(olderPage, "/api/v1/sessions/sess-alpha-1?before=");
  } finally {
    await bridge.close();
    await new Promise((r) => mockLs.close(r));
    fs.rmSync(dataDir, { recursive: true, force: true });
    fs.rmSync(fakeHome, { recursive: true, force: true });
  }
});

test("interactive notifications: live PreToolUse approval-wait, ask_question answer, fail-soft skip & hooks smoke", async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "agm-notif-data-"));
  const fakeHome = fs.mkdtempSync(path.join(os.tmpdir(), "agm-notif-home-"));
  const appDataDir = path.join(fakeHome, ".gemini", "antigravity");
  fs.mkdirSync(path.join(appDataDir, "brain"), { recursive: true });

  const createBodies = [];
  const mockLs = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {};
    res.setHeader("Content-Type", "application/json");
    if (req.url.endsWith("/CreateConversation")) {
      createBodies.push(body);
      res.end(
        JSON.stringify({
          conversation: {
            id: `cont-${createBodies.length}`,
            annotations: { title: body.title || "Answer", tags: body.tags || [] },
            state: { runState: "RUN_STATE_RUNNING", updateTime: new Date().toISOString() },
          },
        })
      );
      return;
    }
    res.end(JSON.stringify({ conversations: [] }));
  });
  await new Promise((r) => mockLs.listen(0, "127.0.0.1", r));

  const client = createAntigravityClient({
    dataDir,
    homeDir: fakeHome,
    appDataDir,
    lsAddress: `127.0.0.1:${mockLs.address().port}`,
    csrfToken: "mock_csrf_notif_test",
  });
  const bridge = await startBridgeServer({ port: 0, dataDir, client });

  try {
    const pair = bridge.createPairing({ mode: "local" });
    const ex = await fetch(`${bridge.localUrl}/api/v1/pair/exchange`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: pair.code, deviceName: "NotifPhone", platform: "android-native" }),
    }).then((r) => r.json());
    const auth = { Authorization: `Bearer ${ex.token}` };
    const internalHeaders = {
      "Content-Type": "application/json",
      "x-agm-internal-secret": bridge.internalSecret,
    };

    // 1. Negative-input boundary: wrong internal secret rejected with 401
    const badSecretRes = await fetch(`${bridge.localUrl}/api/v1/internal/approval-wait`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-agm-internal-secret": "wrong_secret" },
      body: JSON.stringify({ title: "Approve", commandPreview: "rm -rf /tmp/x" }),
    });
    assert.equal(badSecretRes.status, 401);

    // 2. Fail-soft when 0 SSE clients are connected -> returns immediately with decision: "ask"
    const skipStart = Date.now();
    const skipRes = await fetch(`${bridge.localUrl}/api/v1/internal/approval-wait`, {
      method: "POST",
      headers: internalHeaders,
      body: JSON.stringify({
        title: "Approve command",
        commandPreview: "git push origin main",
        requireConnected: true,
        timeoutMs: 15000,
      }),
    }).then((r) => r.json());
    assert.equal(skipRes.ok, true);
    assert.equal(skipRes.skipped, true);
    assert.equal(skipRes.decision, "ask");
    assert.ok(Date.now() - skipStart < 1500, "Must fail-soft immediately when no phone is connected");

    // 3. Connect live SSE stream and verify real-time blocking approval -> mobile allow -> alert_resolved
    const sseAbort = new AbortController();
    const sseEvents = [];
    const sseRes = await fetch(`${bridge.localUrl}/api/v1/stream`, {
      headers: auth,
      signal: sseAbort.signal,
    });
    assert.equal(sseRes.status, 200);
    const sseReader = sseRes.body.getReader();
    const sseDecoder = new TextDecoder();
    let sseBuf = "";
    const readLoop = (async () => {
      try {
        while (true) {
          const { value, done } = await sseReader.read();
          if (done) break;
          sseBuf += sseDecoder.decode(value, { stream: true });
          const frames = sseBuf.split("\n\n");
          sseBuf = frames.pop() || "";
          for (const frame of frames) {
            const evMatch = frame.match(/^event:\s*(.+)$/m);
            const dataMatch = frame.match(/^data:\s*(.+)$/m);
            if (evMatch && dataMatch) {
              try {
                sseEvents.push({ event: evMatch[1].trim(), data: JSON.parse(dataMatch[1]) });
              } catch {
                // ignore malformed frame
              }
            }
          }
        }
      } catch {
        // aborted on cleanup
      }
    })();

    // Wait briefly until SSE client registers (`overview` event received)
    for (let i = 0; i < 40 && !sseEvents.some((e) => e.event === "overview"); i += 1) {
      await new Promise((r) => setTimeout(r, 25));
    }
    assert.ok(sseEvents.some((e) => e.event === "overview"), "SSE client did not receive initial overview event");

    // Kick off blocking PreToolUse approval-wait with a synthetic token to verify redaction
    const syntheticPat = ["ghp", "1234567890abcdefghijklmnop123456"].join("_");
    const waitPromise = fetch(`${bridge.localUrl}/api/v1/internal/approval-wait`, {
      method: "POST",
      headers: internalHeaders,
      body: JSON.stringify({
        title: "Approve command · demo-repo",
        body: "Antigravity wants to push to origin.",
        conversationId: "conv-live-1",
        projectName: "demo-repo",
        toolName: "run_command",
        commandPreview: `TOKEN=${syntheticPat} git push origin main`,
        timeoutMs: 10000,
      }),
    }).then((r) => r.json());

    // Wait for SSE `alert` event with kind === "approval"
    for (let i = 0; i < 40 && !sseEvents.some((e) => e.event === "alert" && e.data.kind === "approval"); i += 1) {
      await new Promise((r) => setTimeout(r, 25));
    }
    const approvalEvent = sseEvents.find((e) => e.event === "alert" && e.data.kind === "approval");
    assert.ok(approvalEvent, "Phone did not receive live SSE approval alert");
    assert.equal(approvalEvent.data.actionable, true);
    assert.equal(approvalEvent.data.status, "pending");
    assert.ok(
      !approvalEvent.data.commandPreview.includes(syntheticPat),
      "GitHub token must be redacted from commandPreview"
    );

    // Phone approves remotely!
    const respondRes = await fetch(
      `${bridge.localUrl}/api/v1/alerts/${encodeURIComponent(approvalEvent.data.id)}/respond`,
      {
        method: "POST",
        headers: { ...auth, "Content-Type": "application/json" },
        body: JSON.stringify({ decision: "allow" }),
      }
    ).then((r) => r.json());
    assert.equal(respondRes.ok, true);
    assert.equal(respondRes.decision, "allow");
    assert.equal(respondRes.deliveryMode, "hook_direct");

    // Blocking PreToolUse HTTP call unblocks immediately with allow!
    const waitResult = await waitPromise;
    assert.equal(waitResult.ok, true);
    assert.equal(waitResult.decision, "allow");

    // Verify SSE `alert_resolved` broadcast
    for (let i = 0; i < 40 && !sseEvents.some((e) => e.event === "alert_resolved" && e.data.id === approvalEvent.data.id); i += 1) {
      await new Promise((r) => setTimeout(r, 25));
    }
    const resolvedEvt = sseEvents.find((e) => e.event === "alert_resolved" && e.data.id === approvalEvent.data.id);
    assert.ok(resolvedEvt, "SSE alert_resolved event was not broadcast");
    assert.equal(resolvedEvt.data.status, "resolved");

    // 4. Non-blocking ask_question alert -> phone picks option -> dispatches cleanly
    const qNotify = await fetch(`${bridge.localUrl}/api/v1/internal/notify`, {
      method: "POST",
      headers: internalHeaders,
      body: JSON.stringify({
        title: "Question · demo-repo",
        body: "Which mode should we deploy?",
        severity: "warning",
        kind: "question",
        actionable: true,
        status: "pending",
        conversationId: "conv-live-1",
        projectName: "demo-repo",
        toolName: "ask_question",
        options: ["LAN Wi-Fi", "Cloudflare Tunnel"],
      }),
    }).then((r) => r.json());
    assert.equal(qNotify.ok, true);
    assert.equal(qNotify.alert.kind, "question");
    assert.deepEqual(qNotify.alert.options, ["LAN Wi-Fi", "Cloudflare Tunnel"]);

    const qRespond = await fetch(
      `${bridge.localUrl}/api/v1/alerts/${encodeURIComponent(qNotify.alert.id)}/respond`,
      {
        method: "POST",
        headers: { ...auth, "Content-Type": "application/json" },
        body: JSON.stringify({ decision: "answer", answer: "LAN Wi-Fi" }),
      }
    ).then((r) => r.json());
    assert.equal(qRespond.ok, true);
    assert.equal(qRespond.answer, "LAN Wi-Fi");
    assert.equal(qRespond.alert.status, "resolved");
    assert.equal(qRespond.deliveryMode, "continuation_conversation");
    assert.ok(createBodies.some((b) => JSON.stringify(b).includes("LAN Wi-Fi")));

    sseAbort.abort();
    await readLoop;

    // 5. Subprocess smoke tests for hooks/pre-tool-use.mjs and hooks/stop.mjs (async spawn so in-process bridge responds live)
    const hookEnv = { ...process.env, AGM_DATA_DIR: dataDir };
    const runHookAsync = (scriptName, stdinPayload) =>
      new Promise((resolve, reject) => {
        const proc = spawn(process.execPath, [path.join(ROOT, "hooks", scriptName)], {
          env: hookEnv,
          stdio: ["pipe", "pipe", "pipe"],
        });
        let out = "";
        let err = "";
        proc.stdout.on("data", (d) => { out += d.toString("utf8"); });
        proc.stderr.on("data", (d) => { err += d.toString("utf8"); });
        proc.on("error", reject);
        proc.on("close", (code) => {
          if (code !== 0) reject(new Error(`${scriptName} exited ${code}: ${err}`));
          else resolve(out);
        });
        proc.stdin.end(JSON.stringify(stdinPayload));
      });

    const harmlessOut = await runHookAsync("pre-tool-use.mjs", {
      conversationId: "conv-hook-1",
      toolCall: { name: "run_command", args: { CommandLine: "ls -la" } },
    });
    assert.deepEqual(JSON.parse(harmlessOut.trim()), { decision: "allow" });

    const askHookOut = await runHookAsync("pre-tool-use.mjs", {
      conversationId: "conv-hook-1",
      workspacePaths: ["/tmp/demo-repo"],
      toolCall: {
        name: "ask_question",
        args: { questions: [{ question: "Proceed with staging deploy?", options: ["Yes", "Hold"] }] },
      },
    });
    assert.deepEqual(JSON.parse(askHookOut.trim()), { decision: "allow" });

    const transcriptFile = path.join(dataDir, "sample-transcript.jsonl");
    fs.writeFileSync(
      transcriptFile,
      JSON.stringify({ role: "assistant", text: "Completed **all 12 tests** cleanly without regressions." }) + "\n",
      "utf8"
    );
    const stopOut = await runHookAsync("stop.mjs", {
      conversationId: "conv-hook-1",
      workspacePaths: ["/tmp/demo-repo"],
      transcriptPath: transcriptFile,
      terminationReason: "STOP",
    });
    assert.deepEqual(JSON.parse(stopOut.trim()), {});

    // 6. Dynamic in-memory LS context linking (/api/v1/internal/ls-context) -> transitions lsConnected=true
    const linkRes = await fetch(`${bridge.localUrl}/api/v1/internal/ls-context`, {
      method: "POST",
      headers: internalHeaders,
      body: JSON.stringify({
        lsAddress: `127.0.0.1:${mockLs.address().port}`,
        csrfToken: "dynamic_csrf_token_test_1234",
        projectId: "proj-linked-1",
      }),
    }).then((r) => r.json());
    assert.equal(linkRes.ok, true);
    assert.equal(linkRes.lsConfigured, true);
    assert.equal(linkRes.lsConnected, true);

    // Negative check: non-loopback LS address must be rejected with 400
    const badLink = await fetch(`${bridge.localUrl}/api/v1/internal/ls-context`, {
      method: "POST",
      headers: internalHeaders,
      body: JSON.stringify({ lsAddress: "8.8.8.8:5387", csrfToken: "dynamic_csrf_token_test_1234" }),
    });
    assert.equal(badLink.status, 400);

    // Verify hooks posted both alerts cleanly into bridge store
    const alertsAfterHooks = await fetch(`${bridge.localUrl}/api/v1/alerts`, { headers: auth }).then((r) => r.json());
    assert.ok(
      alertsAfterHooks.alerts.some((a) => a.kind === "question" && a.body.includes("Proceed with staging deploy?")),
      "ask_question hook alert missing"
    );
    assert.ok(
      alertsAfterHooks.alerts.some((a) => a.kind === "completed" && a.body.includes("Completed all 12 tests cleanly")),
      "stop hook completion alert missing"
    );

    // 7. Creating a session WITHOUT selecting a project must NOT inherit linked projectId
    const createdBodies = [];
    mockLs.removeAllListeners("request");
    mockLs.on("request", (req, res) => {
      let body = "";
      req.on("data", (c) => (body += c));
      req.on("end", () => {
        const parsed = body ? JSON.parse(body) : {};
        res.setHeader("Content-Type", "application/json");
        if (req.url.endsWith("/CreateConversation")) {
          createdBodies.push(parsed);
          res.end(JSON.stringify({
            conversation: {
              id: "conv-no-proj-1",
              metadata: {
                createTime: new Date().toISOString(),
                projectId: parsed.projectId || "outside-of-project",
                tags: parsed.tags || ["mobile"],
              },
              annotations: { title: parsed.title || "No Project Chat" },
              state: { runState: "RUN_STATE_IDLE", updateTime: new Date().toISOString() },
            },
          }));
          return;
        }
        res.end(JSON.stringify({ conversations: [] }));
      });
    });

    const noProjRes = await fetch(`${bridge.localUrl}/api/v1/sessions`, {
      method: "POST",
      headers: { ...auth, "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: "General question with no project selected" }),
    }).then((r) => r.json());
    assert.equal(noProjRes.ok, true);
    assert.equal(createdBodies.length, 1);
    assert.equal(createdBodies[0].projectId, undefined, "Project-less chat must NOT inherit default/linked projectId");
    assert.equal(noProjRes.session.projectId, null, "outside-of-project sentinel must normalize to projectId=null");
    assert.equal(noProjRes.session.projectName, "general", "outside-of-project sentinel must normalize to projectName=general");

    // 8. Real-time SSE push when PC writes to transcript.jsonl or internal notify fires
    const liveSseAbort = new AbortController();
    const liveSseRes = await fetch(`${bridge.localUrl}/api/v1/stream`, {
      headers: { Authorization: `Bearer ${ex.token}` },
      signal: liveSseAbort.signal,
    });
    assert.equal(liveSseRes.status, 200);
    const liveReader = liveSseRes.body.getReader();
    const liveDecoder = new TextDecoder();
    let liveSseBuf = "";
    let gotTranscriptPush = false;
    let gotNotifySessionPush = false;

    const liveReadLoop = (async () => {
      try {
        while (true) {
          const { done, value } = await liveReader.read();
          if (done) break;
          liveSseBuf += liveDecoder.decode(value, { stream: true });
          const frames = liveSseBuf.split("\n\n");
          liveSseBuf = frames.pop() || "";
          for (const frame of frames) {
            if (frame.includes("event: session_update") && frame.includes("conv-live-watch")) {
              if (frame.includes("transcript_updated")) gotTranscriptPush = true;
              if (frame.includes('"action":"updated"')) gotNotifySessionPush = true;
            }
          }
          if (gotTranscriptPush && gotNotifySessionPush) break;
        }
      } catch {
        // aborted cleanly
      }
    })();

    // Give fs.watch a brief moment to attach, then append a PC assistant reply to transcript.jsonl
    await new Promise((r) => setTimeout(r, 150));
    const liveLogDir = path.join(fakeHome, ".gemini", "antigravity", "brain", "conv-live-watch", ".system_generated", "logs");
    fs.mkdirSync(liveLogDir, { recursive: true });
    fs.writeFileSync(
      path.join(liveLogDir, "transcript.jsonl"),
      JSON.stringify({ step_index: 1, type: "PLANNER_RESPONSE", response: "Fast PC reply", status: "DONE" }) + "\n",
      "utf8"
    );
    await fetch(`${bridge.localUrl}/api/v1/internal/notify`, {
      method: "POST",
      headers: internalHeaders,
      body: JSON.stringify({
        title: "Session Finished",
        body: "Fast PC reply",
        kind: "completed",
        conversationId: "conv-live-watch",
      }),
    });

    await Promise.race([liveReadLoop, new Promise((r) => setTimeout(r, 2000))]);
    liveSseAbort.abort();
    assert.equal(gotNotifySessionPush, true, "internal/notify must push immediate session_update SSE for conversationId");
    assert.equal(gotTranscriptPush, true, "brain transcript.jsonl write must push debounced transcript_updated SSE");

    // 9. Weak-5G Resilience: SSE Last-Event-ID replay + idempotent alert respond retry
    const missedAlertRes = await fetch(`${bridge.localUrl}/api/v1/internal/notify`, {
      method: "POST",
      headers: internalHeaders,
      body: JSON.stringify({
        title: "Missed During 5G Dip",
        body: "Run migrations on staging?",
        kind: "question",
        actionable: true,
        options: ["Yes", "No"],
        conversationId: "conv-5g-replay",
      }),
    }).then((r) => r.json());
    assert.equal(missedAlertRes.ok, true);
    const missedAlertId = missedAlertRes.alert.id;

    // Reconnect SSE with Last-Event-ID: 1 -> must replay missed alert immediately
    const replayAbort = new AbortController();
    const replayRes = await fetch(`${bridge.localUrl}/api/v1/stream`, {
      headers: { Authorization: `Bearer ${ex.token}`, "Last-Event-ID": "1" },
      signal: replayAbort.signal,
    });
    assert.equal(replayRes.status, 200);
    const replayReader = replayRes.body.getReader();
    const replayDecoder = new TextDecoder();
    let replayBuf = "";
    let gotReplayedAlert = false;
    const replayLoop = (async () => {
      try {
        while (true) {
          const { done, value } = await replayReader.read();
          if (done) break;
          replayBuf += replayDecoder.decode(value, { stream: true });
          if (replayBuf.includes(missedAlertId) && replayBuf.includes("Missed During 5G Dip")) {
            gotReplayedAlert = true;
            break;
          }
        }
      } catch {
        // aborted cleanly
      }
    })();
    await Promise.race([replayLoop, new Promise((r) => setTimeout(r, 1500))]);
    replayAbort.abort();
    assert.equal(gotReplayedAlert, true, "SSE Last-Event-ID must replay alerts emitted while client was disconnected");

    // Respond twice to the same alertId (simulating flaky-5G retry after dropped HTTP response)
    const firstResp = await fetch(`${bridge.localUrl}/api/v1/alerts/${encodeURIComponent(missedAlertId)}/respond`, {
      method: "POST",
      headers: { ...auth, "Content-Type": "application/json" },
      body: JSON.stringify({ decision: "answer", answer: "Yes" }),
    }).then((r) => r.json());
    assert.equal(firstResp.ok, true);

    const retryResp = await fetch(`${bridge.localUrl}/api/v1/alerts/${encodeURIComponent(missedAlertId)}/respond`, {
      method: "POST",
      headers: { ...auth, "Content-Type": "application/json" },
      body: JSON.stringify({ decision: "answer", answer: "Yes" }),
    }).then((r) => r.json());
    assert.equal(retryResp.ok, true);
    assert.equal(retryResp.alreadyResolved, true, "Duplicate retry on already-resolved alert must return alreadyResolved=true cleanly");
  } finally {
    await bridge.close();
    await new Promise((r) => mockLs.close(r));
    fs.rmSync(dataDir, { recursive: true, force: true });
    fs.rmSync(fakeHome, { recursive: true, force: true });
  }
});

test("v1.0.4: PC-exact pbtxt chat titles without LS + safe /api/v1/files & /api/v1/files/raw viewer endpoints", async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "agm-v104-data-"));
  const fakeHome = fs.mkdtempSync(path.join(os.tmpdir(), "agm-v104-home-"));
  const appDataDir = path.join(fakeHome, ".gemini", "antigravity");
  const brainDir = path.join(appDataDir, "brain");
  const annDir = path.join(appDataDir, "annotations");
  const projDir = path.join(fakeHome, "Desktop", "demo-proj");
  const sshDir = path.join(fakeHome, ".ssh");
  fs.mkdirSync(path.join(brainDir, "sess-pbtxt-1", ".system_generated", "logs"), { recursive: true });
  fs.mkdirSync(annDir, { recursive: true });
  fs.mkdirSync(projDir, { recursive: true });
  fs.mkdirSync(sshDir, { recursive: true });

  // Disk-only session whose first user prompt differs from the exact PC title in annotations/<id>.pbtxt
  fs.writeFileSync(
    path.join(brainDir, "sess-pbtxt-1", ".system_generated", "logs", "transcript.jsonl"),
    JSON.stringify({
      type: "USER_INPUT",
      status: "DONE",
      timestamp: "2026-12-01T10:00:00Z",
      content: `Active Workspaces:\n- ${projDir}\n<USER_REQUEST>bir daha kontrol et</USER_REQUEST>`,
    }) + "\n",
    "utf8"
  );
  // Real protobuf text format with octal UTF-8 escape (\303\274 -> ü) + pinned flag
  fs.writeFileSync(
    path.join(annDir, "sess-pbtxt-1.pbtxt"),
    'title:"Buildpartner Plugin Antigravity S\\303\\274r\\303\\274m\\303\\274"  pinned:true  starred:true  last_user_view_time:{seconds:1796120000 nanos:0}\n',
    "utf8"
  );

  // Sample Python file, valid 1x1 PNG, sensitive files, and an outside-$HOME symlink
  const pyFile = path.join(projDir, "qwen35_msl_kernels.py");
  fs.writeFileSync(pyFile, "import mlx.core as mx\n\ndef fused_kernel(x):\n    return x * 2\n", "utf8");

  const pngBytes = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2dIAAAAASUVORK5CYII=",
    "base64"
  );
  const pngFile = path.join(projDir, "preview.png");
  fs.writeFileSync(pngFile, pngBytes);

  const envFile = path.join(projDir, ".env");
  fs.writeFileSync(envFile, "API_KEY=super_secret_value\n", "utf8");

  const sshKey = path.join(sshDir, "id_rsa");
  fs.writeFileSync(sshKey, "-----BEGIN OPENSSH PRIVATE KEY-----\nfake\n", "utf8");

  const escapeSymlink = path.join(projDir, "escape_passwd.txt");
  try {
    fs.symlinkSync("/etc/passwd", escapeSymlink);
  } catch {
    // Ignore on platforms where symlink creation is restricted
  }

  const client = createAntigravityClient({
    dataDir,
    homeDir: fakeHome,
    appDataDir,
    lsAddress: "127.0.0.1:1",
    csrfToken: "offline_test_token",
    workspacePath: projDir,
  });

  const bridge = await startBridgeServer({
    port: 0,
    dataDir,
    client,
  });

  try {
    const pair = bridge.createPairing({ mode: "local" });
    const ex = await fetch(`${bridge.localUrl}/api/v1/pair/exchange`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: pair.code, deviceName: "ViewerPhone", platform: "android" }),
    }).then((r) => r.json());
    const auth = { Authorization: `Bearer ${ex.token}` };

    // 1. Offline-LS session title MUST match exact PC annotation title (with decoded UTF-8 octal escapes)
    const sessionsRes = await fetch(`${bridge.localUrl}/api/v1/sessions`, { headers: auth }).then((r) => r.json());
    const pbSession = sessionsRes.sessions.find((s) => s.id === "sess-pbtxt-1");
    assert.ok(pbSession, "Disk session must be listed even when LS is offline");
    assert.equal(pbSession.title, "Buildpartner Plugin Antigravity Sürümü");
    assert.equal(pbSession.pinned, true);
    assert.equal(pbSession.starred, true);

    // 2. GET /api/v1/files with file:// URL + #L3-L4 line anchor
    const fileUrl = `file://${pyFile}#L3-L4`;
    const pyRes = await fetch(`${bridge.localUrl}/api/v1/files?path=${encodeURIComponent(fileUrl)}`, { headers: auth });
    assert.equal(pyRes.status, 200);
    const pyJson = await pyRes.json();
    assert.equal(pyJson.ok, true);
    assert.equal(pyJson.kind, "text");
    assert.equal(pyJson.name, "qwen35_msl_kernels.py");
    assert.equal(pyJson.language, "python");
    assert.equal(pyJson.startLine, 3);
    assert.equal(pyJson.endLine, 4);
    assert.ok(pyJson.content.includes("def fused_kernel(x):"));

    // 3. GET /api/v1/files for image returns metadata + rawUrl; GET /api/v1/files/raw streams PNG bytes
    const imgMetaRes = await fetch(`${bridge.localUrl}/api/v1/files?path=${encodeURIComponent(pngFile)}`, { headers: auth });
    assert.equal(imgMetaRes.status, 200);
    const imgMeta = await imgMetaRes.json();
    assert.equal(imgMeta.kind, "image");
    assert.equal(imgMeta.mimeType, "image/png");
    assert.ok(imgMeta.rawUrl && imgMeta.rawUrl.startsWith("/api/v1/files/raw?"));

    const rawBearerRes = await fetch(`${bridge.localUrl}${imgMeta.rawUrl}`, { headers: auth });
    assert.equal(rawBearerRes.status, 200);
    assert.equal(rawBearerRes.headers.get("content-type"), "image/png");
    assert.equal(rawBearerRes.headers.get("x-content-type-options"), "nosniff");
    assert.deepEqual(Buffer.from(await rawBearerRes.arrayBuffer()), pngBytes);

    // Also works with ?token= for <img> tags in PWA
    const rawTokenRes = await fetch(
      `${bridge.localUrl}${imgMeta.rawUrl}&token=${encodeURIComponent(ex.token)}`
    );
    assert.equal(rawTokenRes.status, 200);
    assert.deepEqual(Buffer.from(await rawTokenRes.arrayBuffer()), pngBytes);

    // 4. Negative security boundary checks
    const envBlocked = await fetch(`${bridge.localUrl}/api/v1/files?path=${encodeURIComponent(envFile)}`, { headers: auth });
    assert.equal(envBlocked.status, 403, ".env must be blocked by /api/v1/files");

    const sshBlocked = await fetch(`${bridge.localUrl}/api/v1/files?path=${encodeURIComponent(sshKey)}`, { headers: auth });
    assert.equal(sshBlocked.status, 403, "~/.ssh keys must be blocked by /api/v1/files");

    const outsideBlocked = await fetch(`${bridge.localUrl}/api/v1/files?path=${encodeURIComponent("/etc/passwd")}`, { headers: auth });
    assert.equal(outsideBlocked.status, 403, "Paths outside $HOME must be blocked");

    if (fs.existsSync(escapeSymlink)) {
      const symlinkBlocked = await fetch(
        `${bridge.localUrl}/api/v1/files?path=${encodeURIComponent(escapeSymlink)}`,
        { headers: auth }
      );
      assert.equal(symlinkBlocked.status, 403, "Symlinks escaping $HOME must be blocked");
    }

    const rawNonImage = await fetch(`${bridge.localUrl}/api/v1/files/raw?path=${encodeURIComponent(pyFile)}`, { headers: auth });
    assert.equal(rawNonImage.status, 415, "/api/v1/files/raw must reject non-image files with 415");

    const rawEnvBlocked = await fetch(`${bridge.localUrl}/api/v1/files/raw?path=${encodeURIComponent(envFile)}`, { headers: auth });
    assert.equal(rawEnvBlocked.status, 403, "/api/v1/files/raw must reject sensitive files with 403");
  } finally {
    await bridge.close();
    fs.rmSync(dataDir, { recursive: true, force: true });
    fs.rmSync(fakeHome, { recursive: true, force: true });
  }
});
