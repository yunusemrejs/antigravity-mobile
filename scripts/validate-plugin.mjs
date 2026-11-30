#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

const ALLOWED_PLUGIN_FIELDS = new Set([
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

const FLAT_HOOK_EVENTS = ["SessionStart", "PreInvocation", "PostInvocation", "Stop"];
const GROUPED_HOOK_EVENTS = ["PreToolUse", "PostToolUse"];
const ALL_HOOK_EVENTS = new Set([...FLAT_HOOK_EVENTS, ...GROUPED_HOOK_EVENTS]);

const errors = [];
const warnings = [];

function check(cond, msg) {
  if (!cond) errors.push(msg);
}

function readJson(relPath) {
  const full = path.join(ROOT, relPath);
  if (!fs.existsSync(full)) {
    errors.push(`Missing ${relPath}`);
    return null;
  }
  try {
    return JSON.parse(fs.readFileSync(full, "utf8"));
  } catch (err) {
    errors.push(`Invalid JSON in ${relPath}: ${err.message}`);
    return null;
  }
}

// 1. Validate plugin.json strictly against Antigravity manifest rules
const pj = readJson("plugin.json");
if (pj) {
  for (const key of Object.keys(pj)) {
    check(
      ALLOWED_PLUGIN_FIELDS.has(key),
      `Unknown top-level field in plugin.json: "${key}" (Antigravity silently discards unknown fields)`
    );
  }
  check(
    /^[a-z0-9][a-z0-9-]*$/.test(pj.name || ""),
    `plugin.json name must be lowercase kebab-case, got "${pj.name}"`
  );
  check(pj.name === "antigravity-mobile", `plugin.json name must be "antigravity-mobile", got "${pj.name}"`);
  check(typeof pj.description === "string" && pj.description.trim().length > 20, "plugin.json description is too short");
  check(typeof pj.version === "string" && /^\d+\.\d+\.\d+/.test(pj.version), `plugin.json version must be semver, got "${pj.version}"`);
  if (pj.logo) {
    check(!pj.logo.startsWith("/") && !/^https?:/.test(pj.logo), "plugin.json logo must be a relative path");
    check(fs.existsSync(path.join(ROOT, pj.logo)), `plugin.json logo file missing: ${pj.logo}`);
  } else {
    warnings.push("plugin.json has no logo field");
  }
  if (pj.suggestedPrompts !== undefined) {
    check(
      Array.isArray(pj.suggestedPrompts) && pj.suggestedPrompts.length <= 3,
      "plugin.json suggestedPrompts must be an array of at most 3 entries"
    );
  }
}

// 2. Validate package.json (zero runtime deps, MIT, CLI bin)
const pkg = readJson("package.json");
if (pkg) {
  check(pkg.name === "antigravity-mobile", `package.json name must be "antigravity-mobile", got "${pkg.name}"`);
  check(pkg.license === "MIT", `package.json license must be "MIT", got "${pkg.license}"`);
  const runtimeDeps = Object.keys(pkg.dependencies || {});
  check(runtimeDeps.length === 0, `package.json must have zero runtime dependencies, found: ${runtimeDeps.join(", ")}`);
  const binPath = typeof pkg.bin === "string" ? pkg.bin : pkg.bin?.["antigravity-mobile"];
  check(Boolean(binPath), 'package.json missing bin["antigravity-mobile"]');
  if (binPath) {
    check(fs.existsSync(path.join(ROOT, binPath)), `package.json bin target missing: ${binPath}`);
  }
  if (Array.isArray(pkg.files)) {
    check(
      pkg.files.includes("THIRD_PARTY_NOTICES.md"),
      'package.json files[] must include "THIRD_PARTY_NOTICES.md"'
    );
  }
}

// 3. Validate mcp_config.json (no ${PLUGIN_ROOT} in command!)
const mcp = readJson("mcp_config.json");
if (mcp) {
  check(mcp.mcpServers && typeof mcp.mcpServers === "object", "mcp_config.json missing mcpServers object");
  const serverEntries = Object.entries(mcp.mcpServers || {});
  check(serverEntries.length >= 1, "mcp_config.json must declare at least one MCP server");
  for (const [srvName, srv] of serverEntries) {
    check(typeof srv.command === "string" && srv.command.length > 0, `mcpServers.${srvName}.command must be a non-empty string`);
    if (typeof srv.command === "string") {
      check(
        !srv.command.includes("${PLUGIN_ROOT}") && !srv.command.includes("${PLUGIN_DATA}"),
        `mcpServers.${srvName}.command must not contain \${PLUGIN_ROOT} or \${PLUGIN_DATA} (Antigravity expands variables in args/env, use "sh" as command)`
      );
    }
    check(Array.isArray(srv.args) && srv.args.length >= 2, `mcpServers.${srvName}.args must list launcher and server script`);
  }
}

// 4. Validate hooks.json strictly against Antigravity flat/grouped schema
const hooks = readJson("hooks.json");
if (hooks) {
  check(typeof hooks === "object" && !Array.isArray(hooks), "hooks.json must be a JSON object");
  const topKeys = Object.keys(hooks);
  check(topKeys.length >= 1, "hooks.json must contain at least one named hook group");
  for (const [hookName, spec] of Object.entries(hooks)) {
    check(
      !ALL_HOOK_EVENTS.has(hookName),
      `hooks.json top-level key "${hookName}" looks like a bare event name; Antigravity requires a named hook wrapper object`
    );
    if (!spec || typeof spec !== "object" || Array.isArray(spec)) {
      errors.push(`hooks.json.${hookName} must be an object`);
      continue;
    }
    for (const [field, val] of Object.entries(spec)) {
      if (field === "enabled") {
        check(typeof val === "boolean", `hooks.json.${hookName}.enabled must be boolean`);
        continue;
      }
      if (FLAT_HOOK_EVENTS.includes(field)) {
        check(Array.isArray(val), `hooks.json.${hookName}.${field} must be a flat array`);
        if (Array.isArray(val)) {
          for (const h of val) {
            check(
              h && typeof h === "object" && typeof h.command === "string" && !h.hooks,
              `hooks.json.${hookName}.${field} handler must be a flat { command } object (no matcher/hooks wrapper)`
            );
          }
        }
      } else if (GROUPED_HOOK_EVENTS.includes(field)) {
        check(Array.isArray(val), `hooks.json.${hookName}.${field} must be a grouped array`);
        if (Array.isArray(val)) {
          for (const g of val) {
            check(
              g && typeof g === "object" && typeof g.matcher === "string" && Array.isArray(g.hooks),
              `hooks.json.${hookName}.${field} entry must have matcher (string) and hooks (array)`
            );
            if (Array.isArray(g?.hooks)) {
              for (const h of g.hooks) {
                check(
                  h && typeof h === "object" && typeof h.command === "string",
                  `hooks.json.${hookName}.${field} inner hook missing command string`
                );
              }
            }
          }
        }
      } else {
        errors.push(`hooks.json.${hookName} has unknown event/field "${field}"`);
      }
    }
  }
}

// 5. Validate rules/AGENTS.md (<24KB, no YAML frontmatter)
const rulesPath = path.join(ROOT, "rules", "AGENTS.md");
check(fs.existsSync(rulesPath), "Missing rules/AGENTS.md");
if (fs.existsSync(rulesPath)) {
  const raw = fs.readFileSync(rulesPath, "utf8");
  check(!/^---\r?\n/.test(raw), "rules/AGENTS.md must NOT contain YAML frontmatter");
  const bytes = Buffer.byteLength(raw, "utf8");
  check(bytes > 50 && bytes < 24000, `rules/AGENTS.md size must be between 50B and 24KB, got ${bytes}B`);
}

// 6. Validate skills (including primary skills/antigravity-mobile/SKILL.md <200 lines)
const skillsDir = path.join(ROOT, "skills");
check(fs.existsSync(skillsDir), "Missing skills/ directory");
let skillCount = 0;
const primarySkillPath = path.join(skillsDir, "antigravity-mobile", "SKILL.md");
check(fs.existsSync(primarySkillPath), "Missing primary skill skills/antigravity-mobile/SKILL.md");

if (fs.existsSync(skillsDir)) {
  for (const ent of fs.readdirSync(skillsDir, { withFileTypes: true })) {
    if (!ent.isDirectory()) continue;
    const mdPath = path.join(skillsDir, ent.name, "SKILL.md");
    check(fs.existsSync(mdPath), `Missing SKILL.md in skills/${ent.name}`);
    if (!fs.existsSync(mdPath)) continue;
    skillCount++;
    const raw = fs.readFileSync(mdPath, "utf8");
    const lines = raw.split(/\r?\n/);
    const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(raw);
    check(Boolean(fm), `skills/${ent.name}/SKILL.md missing YAML frontmatter`);
    if (fm) {
      const frontmatter = fm[1];
      const nameMatch = /^name:\s*(.+)$/m.exec(frontmatter);
      check(Boolean(nameMatch), `skills/${ent.name}/SKILL.md missing frontmatter name`);
      if (nameMatch) {
        const cleanName = nameMatch[1].trim().replace(/^["']|["']$/g, "");
        check(cleanName === ent.name, `skills/${ent.name}/SKILL.md name "${cleanName}" !== folder "${ent.name}"`);
      }
      check(/^description:/m.test(frontmatter), `skills/${ent.name}/SKILL.md missing frontmatter description`);

      if (ent.name === "antigravity-mobile") {
        check(
          lines.length < 200,
          `skills/antigravity-mobile/SKILL.md must be strictly <200 lines, got ${lines.length} lines`
        );
        check(
          /^license:\s*["']?MIT["']?\s*$/m.test(frontmatter),
          "skills/antigravity-mobile/SKILL.md frontmatter missing `license: MIT`"
        );
        check(
          /^\s*author:\s*["']?Yunus Emre Kara["']?\s*$/m.test(frontmatter),
          "skills/antigravity-mobile/SKILL.md frontmatter missing `author: Yunus Emre Kara`"
        );
      }
    }
    if (/\b(AskUserQuestion|ToolSearch|CLAUDE_PLUGIN_ROOT)\b/.test(raw)) {
      errors.push(`skills/${ent.name}/SKILL.md contains Claude Code-only identifier`);
    }
  }
}
check(skillCount >= 1, `Expected >=1 skills, found ${skillCount}`);

// 7. Validate agents/*.md frontmatter
const agentsDir = path.join(ROOT, "agents");
check(fs.existsSync(agentsDir), "Missing agents/ directory");
let agentCount = 0;
if (fs.existsSync(agentsDir)) {
  for (const name of fs.readdirSync(agentsDir)) {
    if (!name.endsWith(".md")) continue;
    agentCount++;
    const raw = fs.readFileSync(path.join(agentsDir, name), "utf8");
    const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(raw);
    check(Boolean(fm), `agents/${name} missing YAML frontmatter`);
    if (fm) {
      check(/^name:/m.test(fm[1]), `agents/${name} missing frontmatter name`);
      check(/^description:/m.test(fm[1]), `agents/${name} missing frontmatter description`);
    }
  }
}
check(agentCount >= 1, `Expected >=1 agents, found ${agentCount}`);

// 8. Validate compiled MCP App bundle ui/hub.html
const uiPath = path.join(ROOT, "ui", "hub.html");
check(fs.existsSync(uiPath), "Missing compiled ui/hub.html (run npm run build:ui)");
if (fs.existsSync(uiPath)) {
  const html = fs.readFileSync(uiPath, "utf8");
  const bytes = Buffer.byteLength(html, "utf8");
  check(bytes > 3000 && bytes < 10 * 1024 * 1024, `ui/hub.html size invalid: ${bytes} bytes`);
  check(!/<!--__[A-Z0-9_]*BUNDLE__-->/.test(html), "ui/hub.html still contains unreplaced bundle placeholder");
  check(html.includes("<script") && html.includes("</html>"), "ui/hub.html missing expected HTML/script wrapper");
}

// 9. Validate mobile-web PWA files & manifest.webmanifest
const manifest = readJson("mobile-web/manifest.webmanifest");
if (manifest) {
  check(typeof manifest.name === "string" && manifest.name.length > 0, "mobile-web/manifest.webmanifest missing name");
  check(typeof manifest.short_name === "string" && manifest.short_name.length > 0, "mobile-web/manifest.webmanifest missing short_name");
  check(typeof manifest.start_url === "string" && manifest.start_url.length > 0, "mobile-web/manifest.webmanifest missing start_url");
  check(typeof manifest.display === "string" && manifest.display.length > 0, "mobile-web/manifest.webmanifest missing display");
  check(Array.isArray(manifest.icons) && manifest.icons.length >= 1, "mobile-web/manifest.webmanifest missing icons[]");
  for (const icon of manifest.icons || []) {
    if (icon?.src) {
      const iconRel = icon.src.replace(/^\/+/, "");
      const iconPath = path.join(ROOT, "mobile-web", iconRel);
      check(fs.existsSync(iconPath), `mobile-web/manifest.webmanifest icon missing: ${icon.src}`);
    }
  }
}
for (const rel of ["mobile-web/index.html", "mobile-web/app.js", "mobile-web/styles.css", "mobile-web/sw.js"]) {
  check(fs.existsSync(path.join(ROOT, rel)), `Missing ${rel}`);
}

// 10. Validate android/app/src/main/AndroidManifest.xml
const androidManifestPath = path.join(ROOT, "android", "app", "src", "main", "AndroidManifest.xml");
check(fs.existsSync(androidManifestPath), "Missing android/app/src/main/AndroidManifest.xml");
if (fs.existsSync(androidManifestPath)) {
  const xml = fs.readFileSync(androidManifestPath, "utf8");
  check(xml.includes("<manifest") && xml.includes("</manifest>"), "AndroidManifest.xml missing <manifest> root element");
  check(xml.includes("android.permission.INTERNET"), "AndroidManifest.xml missing android.permission.INTERNET");
  check(xml.includes("android.permission.CAMERA"), "AndroidManifest.xml missing android.permission.CAMERA");
  check(xml.includes("agmobile"), "AndroidManifest.xml missing agmobile deep-link scheme");
}

// 11. Validate executable bit on bin/agm-node & existence of bin/cli.mjs
const agmNode = path.join(ROOT, "bin", "agm-node");
check(fs.existsSync(agmNode), "Missing bin/agm-node");
if (fs.existsSync(agmNode)) {
  const mode = fs.statSync(agmNode).mode;
  check((mode & 0o111) !== 0, "bin/agm-node is not executable (chmod +x)");
}
check(fs.existsSync(path.join(ROOT, "bin", "cli.mjs")), "Missing bin/cli.mjs");

// 12. Validate LICENSE, THIRD_PARTY_NOTICES.md, CITATION.cff, llms.txt, README.md
const licensePath = path.join(ROOT, "LICENSE");
check(fs.existsSync(licensePath), "Missing LICENSE");
if (fs.existsSync(licensePath)) {
  const raw = fs.readFileSync(licensePath, "utf8");
  check(raw.includes("MIT License"), "LICENSE must contain MIT License header");
  check(
    raw.includes("Copyright (c) 2026 Yunus Emre Kara"),
    'LICENSE missing exact "Copyright (c) 2026 Yunus Emre Kara" notice'
  );
}

const noticesPath = path.join(ROOT, "THIRD_PARTY_NOTICES.md");
check(fs.existsSync(noticesPath), "Missing THIRD_PARTY_NOTICES.md");
if (fs.existsSync(noticesPath)) {
  const raw = fs.readFileSync(noticesPath, "utf8");
  check(raw.includes("@modelcontextprotocol/ext-apps"), "THIRD_PARTY_NOTICES.md missing @modelcontextprotocol/ext-apps attribution");
  check(/zxing/i.test(raw), "THIRD_PARTY_NOTICES.md missing Apache-2.0 ZXing Core attribution");
}

const citationPath = path.join(ROOT, "CITATION.cff");
check(fs.existsSync(citationPath), "Missing CITATION.cff");
if (fs.existsSync(citationPath)) {
  const raw = fs.readFileSync(citationPath, "utf8");
  check(raw.includes("cff-version:"), "CITATION.cff missing cff-version");
  check(raw.includes("Yunus Emre") || raw.includes("Kara"), "CITATION.cff missing author Yunus Emre Kara");
  check(raw.includes("antigravity-mobile"), "CITATION.cff missing repository/title antigravity-mobile");
  check(/license:\s*MIT/m.test(raw), "CITATION.cff missing license: MIT");
}

const llmsPath = path.join(ROOT, "llms.txt");
check(fs.existsSync(llmsPath), "Missing llms.txt");
if (fs.existsSync(llmsPath)) {
  const raw = fs.readFileSync(llmsPath, "utf8");
  check(raw.trim().startsWith("# "), "llms.txt should start with an H1 (# ...) heading per llmstxt.org");
  check(raw.includes("yunusemrejs/antigravity-mobile"), "llms.txt missing yunusemrejs/antigravity-mobile links");
}

const readmePath = path.join(ROOT, "README.md");
check(fs.existsSync(readmePath), "Missing README.md");
if (fs.existsSync(readmePath)) {
  const raw = fs.readFileSync(readmePath, "utf8");
  check(
    /not affiliated/i.test(raw) && /Google LLC/i.test(raw) && /trademark/i.test(raw),
    "README.md missing mandatory non-affiliation & trademark disclaimer"
  );
}

// 13. Validate Android package ID hygiene (reverse-GitHub domain, no proprietary ML Kit)
const androidGradlePath = path.join(ROOT, "android", "app", "build.gradle.kts");
if (fs.existsSync(androidGradlePath)) {
  const gradle = fs.readFileSync(androidGradlePath, "utf8");
  check(
    gradle.includes("io.github.yunusemrejs.antigravitymobile"),
    "android/app/build.gradle.kts must use applicationId/namespace io.github.yunusemrejs.antigravitymobile"
  );
}

// 14. Automated Legal, IP, Antigravity ToS & Hygiene Scan across all repo files
const FORBIDDEN_HOST_PATH = ["/", "Users", "/", "pg"].join("");
const FORBIDDEN_MLKIT = ["com", "google", "mlkit"].join(".");
const FORBIDDEN_OLD_PKG = ["dev", "yunusemre", "antigravitymobile"].join(".");
const FORBIDDEN_TOS_RPCS = [
  ["GetMcp", "ServerStates"].join(""),
  ["Jetbox", "WriteState"].join(""),
  ["Delete", "Plugin"].join(""),
  ["Install", "Customization"].join(""),
];
const FORBIDDEN_PROXY_ROUTE = ["", "v1", "chat", "completions"].join("/");
const GEMINI_CONFIG_JSON = [".gem" + "ini", "con" + "fig", "con" + "fig.json"].join("/");
const SECRET_PATTERNS = [
  { label: "secret key (sk_*)", re: new RegExp(`(?<![A-Za-z0-9_])(${["sk", "_"].join("")}[A-Za-z0-9]{16,}|${["sk", "-"].join("")}[A-Za-z0-9]{20,})`) },
  { label: "GitHub PAT (ghp_*)", re: new RegExp(`(?<![A-Za-z0-9_])${["ghp", "_"].join("")}[A-Za-z0-9]{20,}`) },
  { label: "PAT (uo_pat_*)", re: new RegExp(`(?<![A-Za-z0-9_])${["uo", "pat", ""].join("_")}[A-Za-z0-9_-]{8,}`) },
  { label: "Google API key (AIza*)", re: new RegExp(`(?<![A-Za-z0-9_])${["AI", "za"].join("")}[0-9A-Za-z_-]{30,}`) },
];
const LIVE_CSRF = process.env.ANTIGRAVITY_CSRF_TOKEN && process.env.ANTIGRAVITY_CSRF_TOKEN.length >= 12
  ? process.env.ANTIGRAVITY_CSRF_TOKEN
  : null;

const SKIP_DIRS = new Set([".git", "node_modules", ".gradle", "build"]);
const BINARY_EXTS = new Set([".png", ".jpg", ".jpeg", ".webp", ".ico", ".jar", ".apk", ".aab", ".zip", ".gz", ".woff", ".woff2"]);
const DOC_EXTS = new Set([".md", ".txt", ".cff"]);

function scanDirForHygiene(dir) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(ent.name)) continue;
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      scanDirForHygiene(full);
      continue;
    }
    const ext = path.extname(ent.name).toLowerCase();
    if (BINARY_EXTS.has(ext)) continue;
    const rel = path.relative(ROOT, full);
    const isDoc = DOC_EXTS.has(ext);
    let content;
    try {
      content = fs.readFileSync(full, "utf8");
    } catch {
      continue;
    }
    if (content.includes(FORBIDDEN_HOST_PATH)) {
      errors.push(`Hygiene violation: personal host path found in ${rel}`);
    }
    if (content.includes(FORBIDDEN_MLKIT)) {
      errors.push(`Legal violation: proprietary ML Kit reference found in ${rel} (must use Apache-2.0 ZXing Core)`);
    }
    if (content.includes(FORBIDDEN_OLD_PKG)) {
      errors.push(`Package hygiene violation: legacy unowned package ID found in ${rel} (must use io.github.yunusemrejs.antigravitymobile)`);
    }
    // Antigravity ToS compliance checks (strict on all code/config/script files; also ban undocumented RPCs in docs unless explicitly prohibited)
    for (const rpc of FORBIDDEN_TOS_RPCS) {
      if (content.includes(rpc)) {
        if (!isDoc || rpc === FORBIDDEN_TOS_RPCS[0]) {
          errors.push(`ToS violation: prohibited/undocumented Antigravity RPC "${rpc}" found in ${rel}`);
        }
      }
    }
    if (content.includes(FORBIDDEN_PROXY_ROUTE) && !isDoc) {
      errors.push(`ToS violation: prohibited raw LLM proxy route "${FORBIDDEN_PROXY_ROUTE}" found in ${rel}`);
    }
    const geminiDirLit = ['"', ".", "gem", "ini", '"'].join("");
    const configJsonLit = ['"', "con", "fig", ".", "json", '"'].join("");
    const writeCallRe = new RegExp(
      ["write" + "File", "write" + "Json", "append" + "File", "createWrite" + "Stream", "open" + "Sync\\([^)]*[\"']w"].join("|")
    );
    if (
      !isDoc &&
      (content.includes(GEMINI_CONFIG_JSON) || (content.includes(geminiDirLit) && content.includes(configJsonLit))) &&
      writeCallRe.test(content)
    ) {
      errors.push(`ToS violation: possible write to ~/${GEMINI_CONFIG_JSON} found in ${rel}`);
    }
    for (const pat of SECRET_PATTERNS) {
      if (pat.re.test(content)) {
        errors.push(`Security violation: possible leaked ${pat.label} found in ${rel}`);
      }
    }
    if (LIVE_CSRF && content.includes(LIVE_CSRF)) {
      errors.push(`Security violation: raw live ANTIGRAVITY_CSRF_TOKEN found in ${rel}`);
    }
  }
}
scanDirForHygiene(ROOT);

if (warnings.length) {
  for (const w of warnings) console.warn(`WARN: ${w}`);
}

if (errors.length) {
  console.error(`Validation FAILED (${errors.length} error(s)):`);
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}

console.log(
  `Validation PASSED: plugin.json, package.json, mcp_config.json, hooks.json, rules/AGENTS.md, ${skillCount} skills, ${agentCount} agents, ui/hub.html, mobile-web PWA, AndroidManifest.xml, LICENSE, THIRD_PARTY_NOTICES.md, CITATION.cff, llms.txt, legal & hygiene scan.`
);
