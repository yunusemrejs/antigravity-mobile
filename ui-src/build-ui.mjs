import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");

const extraDirs = (process.env.AGM_NODE_MODULES || "")
  .split(path.delimiter)
  .map((entry) => entry.trim())
  .filter(Boolean);

const candidateNodeModules = [
  path.join(root, "node_modules"),
  ...extraDirs,
].filter((dir) => fs.existsSync(dir));

async function loadEsbuild() {
  for (const nmDir of candidateNodeModules) {
    const pkgEntry = path.join(nmDir, "esbuild", "lib", "main.js");
    if (fs.existsSync(pkgEntry)) {
      return await import(pathToFileURL(pkgEntry).href);
    }
  }
  return await import("esbuild");
}

const esbuild = await loadEsbuild();

const res = await esbuild.build({
  entryPoints: [path.join(__dirname, "hub.ts")],
  bundle: true,
  minify: true,
  format: "iife",
  target: ["es2022"],
  write: false,
  platform: "browser",
  nodePaths: candidateNodeModules,
});

const jsCode = res.outputFiles[0].text;
const template = fs.readFileSync(path.join(__dirname, "hub.html"), "utf8");
if (!template.includes("<!--__HUB_BUNDLE__-->")) {
  throw new Error("ui-src/hub.html missing <!--__HUB_BUNDLE__--> placeholder");
}
const finalHtml = template.replace(
  "<!--__HUB_BUNDLE__-->",
  () => `<script>\n${jsCode}\n</script>`
);

fs.mkdirSync(path.join(root, "ui"), { recursive: true });
const outPath = path.join(root, "ui", "hub.html");
fs.writeFileSync(outPath, finalHtml, "utf8");
console.log(
  `Built ${outPath} (${(Buffer.byteLength(finalHtml, "utf8") / 1024).toFixed(1)} KB)`
);
