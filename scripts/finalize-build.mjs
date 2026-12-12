import fs from "node:fs";
import path from "node:path";

const distDir = path.resolve("dist");
const esmDir = path.join(distDir, "esm");
const cjsDir = path.join(distDir, "cjs");

function rewriteImports(content, ext) {
  return content.replace(/(from\s+["']\.\/[^"']+)\.js(["'])/g, `$1.${ext}$2`).replace(
    /(require\(["']\.\/[^"']+)\.js(["']\))/g,
    `$1.${ext}$2`
  );
}

for (const file of fs.readdirSync(esmDir)) {
  if (!file.endsWith(".js")) continue;
  const srcPath = path.join(esmDir, file);
  const destPath = path.join(distDir, file.replace(/\.js$/, ".mjs"));
  const content = rewriteImports(fs.readFileSync(srcPath, "utf8"), "mjs");
  fs.writeFileSync(destPath, content, "utf8");
}

for (const file of fs.readdirSync(cjsDir)) {
  if (!file.endsWith(".js")) continue;
  const srcPath = path.join(cjsDir, file);
  const destPath = path.join(distDir, file.replace(/\.js$/, ".cjs"));
  const content = rewriteImports(fs.readFileSync(srcPath, "utf8"), "cjs");
  fs.writeFileSync(destPath, content, "utf8");
}

for (const file of fs.readdirSync(distDir)) {
  if (!file.endsWith(".d.ts")) continue;
  const filePath = path.join(distDir, file);
  const content = fs.readFileSync(filePath, "utf8").replace(/(from\s+["']\.\/[^"']+)\.js(["'])/g, "$1.js$2");
  fs.writeFileSync(filePath, content, "utf8");
}

fs.rmSync(esmDir, { recursive: true, force: true });
fs.rmSync(cjsDir, { recursive: true, force: true });

const bootstrapMod = await import(new URL("../dist/bootstrap.mjs", import.meta.url));
fs.writeFileSync(path.join(distDir, "bootstrap.min.js"), bootstrapMod.BOOTSTRAP_SCRIPT, "utf8");
