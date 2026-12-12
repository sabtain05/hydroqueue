import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const distDir = path.resolve("dist");
const targets = ["bootstrap.min.js", "replay.mjs", "bootstrap.mjs", "index.mjs", "index.cjs"];

for (const name of targets) {
  const filePath = path.join(distDir, name);
  if (!fs.existsSync(filePath)) continue;
  const raw = fs.readFileSync(filePath);
  const gzip = zlib.gzipSync(raw, { level: 9 });
  const brotli = zlib.brotliCompressSync(raw);
  console.log(
    `${name.padEnd(18)} raw=${raw.length}B  gzip=${gzip.length}B  brotli=${brotli.length}B`
  );
}
