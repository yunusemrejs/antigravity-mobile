import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  encodeQrMatrix,
  renderQrSvg,
  renderQrAscii,
  computeFormatBitsM,
  rsComputeRemainder,
  MAX_QR_BYTES,
} from "../server/qr-svg.mjs";

import {
  createPairingSession,
  exchangePairingCode,
  verifyDeviceToken,
  listDevices,
  revokeDevice,
  normalizePairingCode,
  resetRateLimiter,
  getServerFingerprint,
  verifyInternalSecret,
  getInternalSecret,
} from "../server/auth-pairing.mjs";

import { debugLog } from "../server/store.mjs";

function assertFinderPattern(matrix, top, left) {
  for (let r = 0; r < 7; r++) {
    for (let c = 0; c < 7; c++) {
      const onOuter = r === 0 || r === 6 || c === 0 || c === 6;
      const inCenter = r >= 2 && r <= 4 && c >= 2 && c <= 4;
      const expected = onOuter || inCenter;
      assert.equal(
        matrix[top + r][left + c],
        expected,
        `Finder mismatch at (${top + r},${left + c}) for origin (${top},${left})`
      );
    }
  }
}

function assertFinderSeparators(matrix) {
  const n = matrix.length;
  // Top-left separator (row 7 cols 0..7, col 7 rows 0..7)
  for (let i = 0; i < 8; i++) {
    assert.equal(matrix[7][i], false, `TL separator row 7 col ${i}`);
    assert.equal(matrix[i][7], false, `TL separator row ${i} col 7`);
  }
  // Top-right separator
  for (let i = 0; i < 8; i++) {
    assert.equal(matrix[7][n - 8 + i], false, `TR separator row 7 col ${n - 8 + i}`);
    assert.equal(matrix[i][n - 8], false, `TR separator row ${i} col ${n - 8}`);
  }
  // Bottom-left separator
  for (let i = 0; i < 8; i++) {
    assert.equal(matrix[n - 8][i], false, `BL separator row ${n - 8} col ${i}`);
    assert.equal(matrix[n - 8 + i][7], false, `BL separator row ${n - 8 + i} col 7`);
  }
}

test("QR encoder: valid matrix geometry, finder/separator/timing/dark/format bits for short & 200-char URLs", () => {
  const shortPayload = "https://192.168.1.42:18765/#pair=ABCD-EFGH&v=1&fp=0123456789abcdef&name=MacBook";
  const longUrl =
    "https://antigravity-mobile-preview-tunnel.trycloudflare.com/#pair=9K4M-7Q2W&v=1&fp=a1b2c3d4e5f60718&name=" +
    "Yunus-Antigravity-Workstation-Long-Hostname-Verification-Padding-0123456789abcdef0123456789";

  assert.ok(longUrl.length >= 190 && longUrl.length <= 210, `Expected ~200-char URL, got ${longUrl.length}`);
  assert.ok(MAX_QR_BYTES >= 200, `Expected MAX_QR_BYTES >= 200, got ${MAX_QR_BYTES}`);

  for (const payload of ["hello", shortPayload, longUrl]) {
    const qr = encodeQrMatrix(payload);
    assert.equal(qr.ecLevel, "M");
    assert.ok(qr.version >= 1 && qr.version <= 10, `Version out of range: ${qr.version}`);
    assert.equal(qr.size, 17 + 4 * qr.version);
    assert.equal(qr.matrix.length, qr.size);
    for (const row of qr.matrix) {
      assert.equal(row.length, qr.size);
    }

    // 3 finder patterns + white separators
    assertFinderPattern(qr.matrix, 0, 0);
    assertFinderPattern(qr.matrix, 0, qr.size - 7);
    assertFinderPattern(qr.matrix, qr.size - 7, 0);
    assertFinderSeparators(qr.matrix);

    // Timing patterns on row 6 and col 6 between separators
    for (let i = 8; i < qr.size - 8; i++) {
      const expected = i % 2 === 0;
      assert.equal(qr.matrix[6][i], expected, `Horizontal timing mismatch at col ${i}`);
      assert.equal(qr.matrix[i][6], expected, `Vertical timing mismatch at row ${i}`);
    }

    // Fixed dark module at (4 * version + 9, 8)
    assert.equal(qr.matrix[4 * qr.version + 9][8], true, "Fixed dark module must be dark");

    // Verify format info bits match computeFormatBitsM(qr.mask)
    const fmt = computeFormatBitsM(qr.mask);
    // Bit 14 (MSB) sits at (8,0) and (n-1, 8); bit 0 (LSB) sits at (0,8) and (8, n-1)
    assert.equal(qr.matrix[8][0], Boolean((fmt >>> 14) & 1), "Format MSB mismatch at (8,0)");
    assert.equal(qr.matrix[0][8], Boolean(fmt & 1), "Format LSB mismatch at (0,8)");
  }

  // Known ISO/IEC 18004 RS check: Version 1-M data length 16, EC length 10
  const rem = rsComputeRemainder(Uint8Array.from([32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236, 17, 236, 17]), 10);
  assert.equal(rem.length, 10);

  // Reject empty or oversized payloads
  assert.throws(() => encodeQrMatrix(""), /non-empty/i);
  assert.throws(() => encodeQrMatrix("x".repeat(MAX_QR_BYTES + 20)));
});

test("QR renderers: well-formed SVG with quiet zone and uniform-width ASCII output", () => {
  const url = "https://demo.trycloudflare.com/#pair=2345-6789&v=1&fp=deadbeef01234567&name=Host";
  const qr = encodeQrMatrix(url);

  const svg = renderQrSvg(qr, { margin: 4, title: 'Pair <"Host"> & Phone' });
  assert.ok(svg.startsWith("<svg "));
  assert.ok(svg.endsWith("</svg>"));
  assert.ok(!svg.includes("NaN") && !svg.includes("undefined"));

  const expectedViewBox = `viewBox="0 0 ${qr.size + 8} ${qr.size + 8}"`;
  assert.ok(svg.includes(expectedViewBox), `Expected ${expectedViewBox} (4-module quiet zone)`);
  assert.ok(svg.includes('<rect width="'), "SVG missing light background rect");
  assert.ok(svg.includes('<path fill="'), "SVG missing dark modules path");
  // XML-escaped title (no raw angle brackets)
  assert.ok(svg.includes("&lt;&quot;Host&quot;&gt; &amp; Phone"), "SVG title must be XML-escaped");

  const ascii = renderQrAscii(qr);
  const lines = ascii.split("\n");
  assert.ok(lines.length >= 12);
  const width = [...lines[0]].length;
  assert.equal(width, qr.size + 4, "Default 2-module quiet zone on each side");
  for (const line of lines) {
    assert.equal([...line].length, width, "Every ASCII QR line must have identical visual width");
  }
});

test("Pairing & Auth: single-use, replay rejection, expiry, rate limit (429), hashed-only disk storage, revocation", async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "agm-auth-test-"));
  try {
    resetRateLimiter(dataDir);

    // Crockford Base32 normalization (O->0, I/L->1, case/hyphen insensitive)
    assert.equal(normalizePairingCode("ab0o-1ilz"), "AB00111Z");
    assert.equal(normalizePairingCode("bad"), null);
    assert.equal(normalizePairingCode("UUUU-UUUU"), null); // U is excluded from Crockford Base32

    // 1. Create pairing session & inspect URLs
    const session = createPairingSession({
      baseUrl: "https://bridge.example.test",
      hostName: "DevMac",
      dataDir,
    });
    assert.match(session.code, /^[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/);
    assert.match(session.fingerprint, /^[0-9a-f]{16}$/);
    assert.equal(session.fingerprint, getServerFingerprint(dataDir));
    assert.ok(
      session.webUrl.startsWith(`https://bridge.example.test/#pair=${session.code}&v=1&fp=${session.fingerprint}&name=DevMac`),
      `Unexpected webUrl: ${session.webUrl}`
    );
    assert.ok(
      session.deepLinkUrl.startsWith(
        `agmobile://pair?url=${encodeURIComponent("https://bridge.example.test")}&code=${session.code}&v=1&fp=${session.fingerprint}&name=DevMac`
      ),
      `Unexpected deepLinkUrl: ${session.deepLinkUrl}`
    );

    // 2. Successful single-use exchange
    const ex = exchangePairingCode({
      code: session.code,
      deviceName: "Pixel 9 Pro",
      platform: "android",
      ip: "10.0.0.10",
      dataDir,
    });
    assert.equal(ex.ok, true);
    assert.equal(ex.status, 200);
    assert.ok(ex.deviceId.startsWith("dev_"));
    assert.ok(ex.token.startsWith("agm_") && ex.token.length >= 44, "Expected >=256-bit Bearer token");
    assert.ok(ex.pairedAt);

    // 3. Replay rejection on the same code
    const replay = exchangePairingCode({
      code: session.code,
      deviceName: "Attacker Phone",
      platform: "android",
      ip: "10.0.0.11",
      dataDir,
    });
    assert.equal(replay.ok, false);
    assert.equal(replay.status, 401);
    assert.match(replay.error, /already been used/i);

    // 4. Expiry rejection
    const shortLived = createPairingSession({
      baseUrl: "http://127.0.0.1:18765",
      hostName: "DevMac",
      ttlMs: 15,
      dataDir,
    });
    await new Promise((r) => setTimeout(r, 40));
    const expired = exchangePairingCode({
      code: shortLived.code,
      deviceName: "Late Phone",
      platform: "android",
      ip: "10.0.0.12",
      dataDir,
    });
    assert.equal(expired.ok, false);
    assert.equal(expired.status, 401);
    assert.match(expired.error, /expired/i);

    // 5. Rate-limiting (>8 attempts per IP -> 9th gets 429)
    const attackerIp = "198.51.100.77";
    for (let i = 1; i <= 8; i++) {
      const attempt = exchangePairingCode({
        code: "ZZZZ-ZZZZ",
        deviceName: "Bruteforce",
        ip: attackerIp,
        dataDir,
      });
      assert.equal(attempt.ok, false);
      assert.equal(attempt.status, 401, `Attempt ${i} should return 401 before limit`);
    }
    const ninth = exchangePairingCode({
      code: "ZZZZ-ZZZZ",
      deviceName: "Bruteforce",
      ip: attackerIp,
      dataDir,
    });
    assert.equal(ninth.ok, false);
    assert.equal(ninth.status, 429, "9th bad attempt must be rate-limited with 429");
    assert.ok(ninth.retryAfterSec >= 1);

    // 6. Verify token (both Bearer header and raw) + reject tampered token
    const verified = verifyDeviceToken(`Bearer ${ex.token}`, dataDir);
    assert.ok(verified);
    assert.equal(verified.deviceId, ex.deviceId);
    assert.equal(verified.tokenHash, undefined, "Sanitized device must not expose tokenHash");

    const tampered = ex.token.slice(0, -2) + (ex.token.endsWith("AA") ? "BB" : "AA");
    assert.equal(verifyDeviceToken(`Bearer ${tampered}`, dataDir), null);
    assert.equal(verifyDeviceToken("", dataDir), null);

    // 7. Write a log line containing the token to verify redaction AND scan ALL files on disk
    debugLog(dataDir, "test", `Leaked header Authorization: Bearer ${ex.token}`);
    const files = fs.readdirSync(dataDir);
    assert.ok(files.includes("devices.json"), "devices.json must exist on disk");
    for (const file of files) {
      const full = path.join(dataDir, file);
      if (!fs.statSync(full).isFile()) continue;
      const raw = fs.readFileSync(full, "utf8");
      assert.ok(!raw.includes(ex.token), `SECURITY BREACH: raw Bearer token found on disk in ${file}!`);
      assert.ok(!raw.includes(session.rawCode), `SECURITY BREACH: raw pairing code found on disk in ${file}!`);
    }

    // 8. List devices (sanitized) & Revoke device -> immediate token rejection
    const devs = listDevices(dataDir);
    assert.equal(devs.length, 1);
    assert.equal(devs[0].deviceId, ex.deviceId);
    assert.equal(devs[0].revoked, false);
    assert.equal("token" in devs[0], false);
    assert.equal("tokenHash" in devs[0], false);

    assert.throws(() => revokeDevice("../etc/passwd", dataDir), /Invalid deviceId/i);

    const rev = revokeDevice(ex.deviceId, dataDir);
    assert.equal(rev.ok, true);
    assert.equal(verifyDeviceToken(`Bearer ${ex.token}`, dataDir), null, "Revoked token must be rejected immediately");

    // 9. Internal notify secret constant-time verification
    const secret = getInternalSecret(dataDir);
    assert.equal(verifyInternalSecret(secret, dataDir), true);
    assert.equal(verifyInternalSecret("wrong-secret-000000000000", dataDir), false);

    // 10. Personal single-user companion cap (default MAX_PAIRED_DEVICES = 3 -> 4th gets 403)
    const capDir = fs.mkdtempSync(path.join(os.tmpdir(), "agm-cap-test-"));
    try {
      resetRateLimiter(capDir);
      const pairedIds = [];
      for (let i = 1; i <= 3; i++) {
        const s = createPairingSession({ baseUrl: "http://127.0.0.1:18765", hostName: "CapHost", dataDir: capDir });
        const r = exchangePairingCode({ code: s.code, deviceName: `Phone ${i}`, platform: "android", ip: `10.0.1.${i}`, dataDir: capDir });
        assert.equal(r.ok, true, `Device ${i} should pair cleanly`);
        pairedIds.push(r.deviceId);
      }
      const fourthSession = createPairingSession({ baseUrl: "http://127.0.0.1:18765", hostName: "CapHost", dataDir: capDir });
      const fourth = exchangePairingCode({ code: fourthSession.code, deviceName: "Phone 4", platform: "android", ip: "10.0.1.4", dataDir: capDir });
      assert.equal(fourth.ok, false);
      assert.equal(fourth.status, 403, "4th device must be rejected with 403 under default MAX_PAIRED_DEVICES=3");
      assert.equal(fourth.code, "DEVICE_LIMIT_REACHED");

      // After revoking one device, pairing succeeds again
      assert.equal(revokeDevice(pairedIds[0], capDir).ok, true);
      const retrySession = createPairingSession({ baseUrl: "http://127.0.0.1:18765", hostName: "CapHost", dataDir: capDir });
      const retry = exchangePairingCode({ code: retrySession.code, deviceName: "Phone 4 Retry", platform: "android", ip: "10.0.1.5", dataDir: capDir });
      assert.equal(retry.ok, true);
    } finally {
      fs.rmSync(capDir, { recursive: true, force: true });
    }
  } finally {
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});
