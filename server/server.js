const http = require("node:http");
const { readFile } = require("node:fs/promises");
const path = require("node:path");

// Only the generated website directory is publicly accessible.
const publicRoot = path.join(__dirname, "..", "dist");
const contentTypes = new Map([
  [".html", "text/html; charset=utf-8"],
  [".css", "text/css; charset=utf-8"],
  [".js", "text/javascript; charset=utf-8"],
  [".json", "application/json"],
  [".wasm", "application/wasm"],
  [".zkey", "application/octet-stream"],
]);

function sendJson(response, status, body) {
  response.writeHead(status, { "Content-Type": "application/json" });
  response.end(JSON.stringify(body));
}

const server = http.createServer(async (request, response) => {
  if (request.method !== "GET" && request.method !== "HEAD") {
    sendJson(response, 404, { error: "Not found." });
    return;
  }

  let filename;
  try {
    const pathname = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
    if (pathname.includes("\\") || pathname.includes("\0") || pathname.split("/").some(part => part.startsWith("."))) {
      throw new Error("Invalid path");
    }
    filename = path.resolve(publicRoot, "." + (pathname === "/" ? "/index.html" : pathname));
    if (!filename.startsWith(publicRoot + path.sep)) throw new Error("Invalid path");
  } catch {
    sendJson(response, 404, { error: "Not found." });
    return;
  }

  let contents;
  try {
    contents = await readFile(filename);
  } catch {
    sendJson(response, 404, { error: "File not found. Run npm run build if needed." });
    return;
  }
  response.writeHead(200, {
    "Content-Type": contentTypes.get(path.extname(filename)) || "application/octet-stream",
    "Content-Length": contents.length,
    "Cache-Control": path.basename(filename) === "config.json" ? "no-store" : "no-cache",
  });
  response.end(request.method === "HEAD" ? undefined : contents);
});

const port = Number(process.env.PORT || 8765);
server.listen(port, "127.0.0.1", () => {
  console.log(`Demo running at http://127.0.0.1:${server.address().port}/`);
});
