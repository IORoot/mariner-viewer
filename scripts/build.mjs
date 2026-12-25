/** Builds dist/mariner-viewer.js, one classic script with everything in it, and reports its size. */
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { brotliCompressSync, gzipSync } from "node:zlib";
import { build } from "esbuild";

const at = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));

const outfile = at("dist/mariner-viewer.js");

await build({
  entryPoints: [at("src/mariner-viewer.js")],
  outfile,
  bundle: true,
  minify: true,
  format: "iife",
  platform: "browser",
  target: "es2022",
  charset: "utf8",
  legalComments: "eof",
  logLevel: "warning",
});

const script = await readFile(outfile);
const kB = (bytes) => `${(bytes / 1000).toFixed(1)} kB`;
console.log(`dist/mariner-viewer.js  ${kB(script.length)} (${script.length} bytes)`);
console.log(`  gzip    ${kB(gzipSync(script, { level: 9 }).length)}`);
console.log(`  brotli  ${kB(brotliCompressSync(script).length)}`);
