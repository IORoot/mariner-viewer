/** Builds dist/mariner-viewer.js, one classic script with everything in it, and reports its size. */
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { brotliCompressSync, gzipSync } from "node:zlib";
import { build } from "esbuild";

const at = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));

/** The library's pointer to its font, a file its npm package doesn't ship. It sits in whichever dist chunk holds the labels, so every dist module is searched. */
const FONT_REFERENCE = 'new URL("../fonts/departure-mono-latin-400-normal.woff2", import.meta.url).href';

const embedFont = {
  name: "embed-font",
  setup({ onLoad, onEnd }) {
    let embedded = false;
    onLoad({ filter: /[\\/]mariner-js[\\/]dist[\\/][^\\/]+\.mjs$/ }, async ({ path }) => {
      const source = await readFile(path, "utf8");
      if (!source.includes(FONT_REFERENCE)) return;
      embedded = true;
      const font = await readFile(at("src/font/departure-mono-latin-400-normal.woff2"));
      const data = `"data:font/woff2;base64,${font.toString("base64")}"`;
      return { contents: source.replace(FONT_REFERENCE, () => data), loader: "js" };
    });
    onEnd(() => {
      if (!embedded)
        return { errors: [{ text: `The font reference to rewrite is no longer in mariner-js: ${FONT_REFERENCE}` }] };
    });
  },
};

const licence = await readFile(at("src/font/LICENSE-DepartureMono.txt"), "utf8");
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
  // The font's licence has to travel with it; the dependencies' own notices are kept at the end.
  banner: { js: `/*! mariner-viewer. Includes the Departure Mono font:\n\n${licence.trim()}\n*/` },
  legalComments: "eof",
  plugins: [embedFont],
  logLevel: "warning",
});

const script = await readFile(outfile);
const kB = (bytes) => `${(bytes / 1000).toFixed(1)} kB`;
console.log(`dist/mariner-viewer.js  ${kB(script.length)} (${script.length} bytes)`);
console.log(`  gzip    ${kB(gzipSync(script, { level: 9 }).length)}`);
console.log(`  brotli  ${kB(brotliCompressSync(script).length)}`);
