#!/usr/bin/env node
// Antigravity Mobile — PreToolUse lifecycle hook for ask_question & high-impact run_command approvals.
// 1. On `ask_question`: pushes the exact question + selectable options to Android immediately (non-blocking).
// 2. On high-impact `run_command` (when a mobile client is actively connected via SSE): sends a live
//    Approve / Deny notification to Android and returns {"decision":"allow"|"deny"|"ask"}.
// Always fail-soft: exits 0 with valid JSON ({}) if bridge is offline, no phone is connected, or any error occurs.
import path from "node:path";
import { getDataDir, readJsonSafe, debugLog } from "../server/store.mjs";
import { getInternalSecret } from "../server/auth-pairing.mjs";

const HIGH_IMPACT_COMMAND_RE =
  /\b(rm\s+-[a-z]*[rf]|git\s+push|git\s+reset\s+--hard|git\s+clean\s+-[a-z]*f|npm\s+publish|yarn\s+publish|pnpm\s+publish|docker\s+(rm|rmi|system\s+prune)|kubectl\s+delete|terraform\s+(apply|destroy)|drop\s+(table|database)|truncate\s+table|sudo\s+|chmod\s+-R|chown\s+-R|mkfs\.|dd\s+if=)/i;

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

function getBridgeConnection(dataDir) {
  const runtime =
    readJsonSafe(path.join(dataDir, "bridge-runtime.json"), null) ||
    readJsonSafe(path.join(dataDir, "bridge-state.json"), null) ||
    {};
  const cfg = readJsonSafe(path.join(dataDir, "server-config.json"), {}) || {};
  const port = Number(process.env.AGM_PORT || runtime.port || cfg.port || 18765);
  const secret = getInternalSecret(dataDir);
  return { port, secret };
}

function extractAskQuestionPayload(args, projectName) {
  const qs = Array.isArray(args?.questions) ? args.questions : [];
  const first = qs[0] && typeof qs[0] === "object" ? qs[0] : null;
  const questionText = first?.question
    ? String(first.question).trim()
    : typeof args?.question === "string"
      ? args.question.trim()
      : "Antigravity is asking for your input.";
  const options = Array.isArray(first?.options)
    ? first.options.map((o) => String(o || "").trim()).filter(Boolean).slice(0, 6)
    : [];
  const extraCount = qs.length > 1 ? ` (+${qs.length - 1} more)` : "";
  return {
    title: projectName ? `Question · ${projectName}` : "Antigravity Question",
    body: `${questionText}${extraCount}`.slice(0, 600),
    options,
  };
}

async function main() {
  // Antigravity PreToolUse requires an explicit `decision` field ("allow"|"deny"|"ask"|"force_ask");
  // omitting it ({}) causes Antigravity to deny the tool call.
  let output = { decision: "allow" };
  let dataDir;
  try {
    dataDir = getDataDir();
    const input = await readStdinJson();
    const toolName = String(input?.toolCall?.name || "").trim().toLowerCase();
    const toolArgs = input?.toolCall?.args && typeof input.toolCall.args === "object" ? input.toolCall.args : {};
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

    if (toolName === "ask_question") {
      const { port, secret } = getBridgeConnection(dataDir);
      const q = extractAskQuestionPayload(toolArgs, projectName);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 900);
      try {
        await fetch(`http://127.0.0.1:${port}/api/v1/internal/notify`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-agm-internal-secret": secret,
          },
          body: JSON.stringify({
            title: q.title,
            body: q.body,
            severity: "warning",
            kind: "question",
            actionable: true,
            options: q.options,
            toolName: "ask_question",
            projectName,
            sessionTitle,
            conversationId,
            source: "hook:ask_question",
          }),
          signal: controller.signal,
        });
      } catch {
        // Fail-soft if bridge isn't running
      } finally {
        clearTimeout(timer);
      }
      return;
    }

    if (toolName === "run_command") {
      const cmdLine = String(toolArgs.CommandLine || toolArgs.commandLine || toolArgs.command || "").trim();
      if (!cmdLine || !HIGH_IMPACT_COMMAND_RE.test(cmdLine)) {
        return; // Fast-path exit (<2ms) for normal read/test/build commands
      }

      // Never auto-allow high-impact commands without an explicit remote approval
      output = { decision: "ask" };

      const { port, secret } = getBridgeConnection(dataDir);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 50_000);
      try {
        const res = await fetch(`http://127.0.0.1:${port}/api/v1/internal/approval-wait`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-agm-internal-secret": secret,
          },
          body: JSON.stringify({
            title: projectName ? `Approve Command · ${projectName}` : "Approve Command",
            body: `Antigravity wants to run:\n${cmdLine.slice(0, 240)}`,
            toolName: "run_command",
            commandPreview: cmdLine.slice(0, 260),
            options: ["Approve", "Deny"],
            projectName,
            sessionTitle,
            conversationId,
            timeoutMs: 45_000,
            requireConnected: true,
            source: "hook:pre_tool_use",
          }),
          signal: controller.signal,
        });
        if (res.ok) {
          const data = await res.json();
          if (!data?.skipped && (data?.decision === "allow" || data?.decision === "deny")) {
            output = {
              decision: data.decision,
              reason: data.reason || `Remote decision (${data.decision}) via Antigravity Mobile.`,
            };
          }
        }
      } catch {
        // Fail-soft: fall back to normal desktop prompt ("ask")
      } finally {
        clearTimeout(timer);
      }
    }
  } catch (err) {
    if (dataDir) {
      debugLog(dataDir, "hook-pre-tool-use", err?.message || String(err));
    }
  } finally {
    process.stdout.write(`${JSON.stringify(output)}\n`);
  }
}

main().catch(() => {
  process.stdout.write(`${JSON.stringify({ decision: "allow" })}\n`);
});
