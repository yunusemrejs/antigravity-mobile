#!/usr/bin/env node
// Antigravity Mobile — Stop lifecycle hook.
// Inspects the completed turn's transcript tail, extracts a clean human summary + project name,
// detects whether the model ended with a question/approval request vs clean completion or error,
// and pushes a rich actionable notification to the local bridge (1s timeout, strictly fail-soft).
// Must ALWAYS print valid JSON ({}) to stdout and exit 0 on any failure.
import fs from "node:fs";
import path from "node:path";
import { getDataDir, readJsonSafe, debugLog } from "../server/store.mjs";
import { getInternalSecret } from "../server/auth-pairing.mjs";

async function readStdinJson() {
  if (process.stdin.isTTY) return {};
  try {
    const chunks = [];
    for await (const chunk of process.stdin) {
      chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
    }
    const raw = Buffer.concat(chunks).toString("utf8").trim();
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function readTailText(filePath, maxBytes = 32 * 1024) {
  if (!filePath || !fs.existsSync(filePath)) return "";
  try {
    const st = fs.statSync(filePath);
    if (!st.isFile() || st.size === 0) return "";
    const start = Math.max(0, st.size - maxBytes);
    const len = st.size - start;
    const fd = fs.openSync(filePath, "r");
    try {
      const buf = Buffer.allocUnsafe(len);
      fs.readSync(fd, buf, 0, len, start);
      return buf.toString("utf8");
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return "";
  }
}

function extractLastAssistantReply(transcriptPath) {
  const tail = readTailText(transcriptPath);
  if (!tail) return "";
  const lines = tail.split("\n").filter(Boolean);
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    try {
      const row = JSON.parse(lines[i]);
      const type = String(row?.type || row?.role || "").toUpperCase();
      if (type === "PLANNER_RESPONSE" || type === "ASSISTANT") {
        const text = String(row?.response || row?.text || row?.content || "").trim();
        if (text) return text;
      }
    } catch {
      // Skip partial first line from tail slice
    }
  }
  return "";
}

function stripMarkdownSnippet(raw, maxLen = 220) {
  const clean = String(raw || "")
    .replace(/```[\s\S]*?```/g, " [code] ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/#+\s+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return clean.length > maxLen ? `${clean.slice(0, maxLen - 1)}…` : clean;
}

function looksLikeQuestion(text) {
  const clean = String(text || "").trim();
  if (!clean) return false;
  const tail = clean.slice(-360);
  if (/\?\s*$/.test(clean)) return true;
  return /(onayl[ıi]yor\s+musun|ister\s+misin|devam\s+edeyim\s+mi|hangisini|hangi\s+se[çc]enek|tercih\s+edersin|would\s+you\s+like|shall\s+i\s+|do\s+you\s+want\s+me\s+to|please\s+confirm|ready\s+to\s+proceed|approve\s+or|let\s+me\s+know\s+which)/i.test(
    tail
  );
}

async function main() {
  let dataDir;
  try {
    dataDir = getDataDir();
    const input = await readStdinJson();
    const termReason = String(input.terminationReason || "").toUpperCase();
    // Do not spam mobile notifications when the user manually clicked Cancel on desktop
    if (termReason === "USER_CANCELED") {
      return;
    }

    const conversationId =
      typeof input.conversationId === "string"
        ? input.conversationId
        : typeof input.conversation_id === "string"
          ? input.conversation_id
          : null;
    const workspacePaths = Array.isArray(input.workspacePaths) ? input.workspacePaths : [];
    const projectName = workspacePaths[0]
      ? path.basename(String(workspacePaths[0]))
      : input.cwd
        ? path.basename(String(input.cwd))
        : null;
    const sessionTitle =
      typeof input.lastUserInput === "string" && input.lastUserInput.trim()
        ? input.lastUserInput.trim().slice(0, 72)
        : null;

    const hasError = Boolean(input.error) || termReason === "ERROR";
    const errMsg =
      typeof input.error === "string"
        ? input.error
        : typeof input.error?.message === "string"
          ? input.error.message
          : "";

    const lastReply = !hasError ? extractLastAssistantReply(input.transcriptPath) : "";
    const isQuestion = !hasError && looksLikeQuestion(lastReply);
    const snippet = stripMarkdownSnippet(hasError ? errMsg : lastReply, 220);

    const runtime =
      readJsonSafe(path.join(dataDir, "bridge-runtime.json"), null) ||
      readJsonSafe(path.join(dataDir, "bridge-state.json"), null) ||
      {};
    const cfg = readJsonSafe(path.join(dataDir, "server-config.json"), {}) || {};
    const port = Number(process.env.AGM_PORT || runtime.port || cfg.port || 18765);
    const secret = getInternalSecret(dataDir);

    const titlePrefix = hasError
      ? "Turn Error"
      : isQuestion
        ? "Input Needed"
        : "Session Finished";
    const title = projectName ? `${titlePrefix} · ${projectName}` : `Antigravity ${titlePrefix}`;
    const body = snippet
      ? snippet
      : hasError
        ? "A turn finished with an error."
        : isQuestion
          ? "Antigravity is waiting for your answer or confirmation."
          : sessionTitle
            ? `Finished: ${sessionTitle}`
            : "Antigravity finished its current turn.";

    const payload = {
      title,
      body,
      severity: hasError ? "error" : isQuestion ? "warning" : "success",
      kind: hasError ? "error" : isQuestion ? "question" : "completed",
      actionable: isQuestion,
      options: isQuestion ? ["Approve & Continue", "Pause here"] : [],
      projectName,
      sessionTitle,
      conversationId,
      source: "hook:stop",
    };

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1000);
    try {
      await fetch(`http://127.0.0.1:${port}/api/v1/internal/notify`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-agm-internal-secret": secret,
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
    } catch {
      // Fail-soft: bridge may not be running
    } finally {
      clearTimeout(timer);
    }
  } catch (err) {
    if (dataDir) {
      debugLog(dataDir, "hook-stop", err?.message || String(err));
    }
  } finally {
    process.stdout.write("{}\n");
  }
}

main().catch(() => {
  process.stdout.write("{}\n");
});
