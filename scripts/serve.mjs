/** Serves the example folder, with the built viewer beside the pages. */
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const example = fileURLToPath(new URL("../example", import.meta.url));
const built = fileURLToPath(new URL("../dist/mariner-viewer.js", import.meta.url));
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mariner": "text/plain" };

/**
 * `files` maps a path to what answers it in place of the example folder, so that
 * the check can change a file without writing one: see check.mjs.
 */
export const serve = async (port, files = new Map()) => {
  const server = createServer(async (request, response) => {
    let file;
    try {
      const path = normalize(decodeURIComponent(new URL(request.url, "http://localhost").pathname));
      if (files.has(path)) return void files.get(path)(response);
      file = path === "/mariner-viewer.js" ? built : join(example, path === "/" ? "index.html" : path);
      const body = await readFile(file);
      response.writeHead(200, { "Content-Type": `${TYPES[extname(file)] ?? "application/octet-stream"}; charset=utf-8` });
      response.end(body);
    } catch {
      response.writeHead(404).end("Not found");
    }
  });
  await new Promise((resolve, reject) => server.once("error", reject).listen(port, "127.0.0.1", resolve));
  return { url: `http://127.0.0.1:${server.address().port}/`, close: () => server.close() };
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { url } = await serve(Number(process.env.PORT ?? 8137));
  console.log(`Example at ${url}`);
}
