const http = require("node:http");
const { readFile } = require("node:fs/promises");
const path = require("node:path");
const { readForms, createForm, readDeployments, dataDirectory, deploymentPath } = require("./forms.js");
const { deployFormContract } = require("./blockchain.js");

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

function sendJson(response, status, body, headOnly = false) {
  const json = JSON.stringify(body);
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(json),
    "Cache-Control": "no-store",
  });
  response.end(headOnly ? undefined : json);
}

// Read a small JSON request without keeping oversized bodies in memory
async function readJsonBody(request) {
  if (request.headers["content-type"]?.split(";")[0].trim() !== "application/json") {
    throw Object.assign(new Error("Send the form as application/json."), { status: 415 });
  }
  let size = 0;
  const chunks = [];
  for await (const chunk of request) {
    size += chunk.length;
    if (size <= 65536) chunks.push(chunk);
  }
  if (size > 65536) throw Object.assign(new Error("Form data is too large."), { status: 413 });
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw Object.assign(new Error("Send valid JSON."), { status: 400 });
  }
}

// Create the web server with its form storage and deployment helper
function createServer({ directory = dataDirectory, configPath = deploymentPath, deploy = deployFormContract } = {}) {
  let pendingCreation = Promise.resolve();
  return http.createServer(async (request, response) => {
    if (!["GET", "HEAD", "POST"].includes(request.method)) {
      sendJson(response, 404, { error: "Not found." });
      return;
    }

    let pathname;
    try {
      pathname = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
      if (pathname.includes("\\") || pathname.includes("\0") || pathname.split("/").some(part => part.startsWith("."))) {
        throw new Error("Invalid path");
      }
    } catch {
      sendJson(response, 404, { error: "Not found." });
      return;
    }

    if (pathname.startsWith("/api/")) {
      const match = pathname.match(/^\/api\/forms\/([0-9]+)$/);
      const headOnly = request.method === "HEAD";
      if (!match && pathname !== "/api/forms") {
        sendJson(response, 404, { error: "Not found." }, headOnly);
        return;
      }
      try {
        if (request.method === "POST") {
          if (pathname !== "/api/forms") {
            sendJson(response, 404, { error: "Not found." });
            return;
          }
          const input = await readJsonBody(request);
          // Publish one form at a time so IDs and deployment mappings stay distinct
          const creation = pendingCreation.then(() => createForm(input, { directory, configPath, deploy }));
          pendingCreation = creation.catch(() => {});
          const form = await creation;
          response.setHeader("Location", `/api/forms/${form.formId}`);
          sendJson(response, 201, {
            ...form,
            formUrl: `index.html?formId=${form.formId}`,
            resultsUrl: `results.html?formId=${form.formId}`,
          });
          return;
        }
        const forms = await readForms(directory);
        if (pathname === "/api/forms") {
          const summaries = forms.map(({ formId, title, description, questions }) => ({
            formId, title, description, questionCount: questions.length,
          }));
          sendJson(response, 200, summaries, headOnly);
          return;
        }
        const form = forms.find(form => form.formId === match[1]);
        if (!form) {
          sendJson(response, 404, { error: "Form not found." }, headOnly);
          return;
        }
        // Match each form to its own deployed contract
        let deployment = null;
        const connection = (await readDeployments(configPath))[form.formId];
        if (connection) {
          const { rpcUrl, chainId, address } = connection;
          deployment = { rpcUrl, chainId, address };
        }
        sendJson(response, 200, { ...form, deployment }, headOnly);
      } catch (error) {
        if (!error.status) console.error("Form request failed:", error.message);
        sendJson(response, error.status || 500, { error: error.status ? error.message : "Could not load or save form." }, headOnly);
      }
      return;
    }

    if (request.method === "POST") {
      sendJson(response, 404, { error: "Not found." });
      return;
    }

    const filename = path.resolve(publicRoot, "." + (pathname === "/" ? "/index.html" : pathname));
    if (!filename.startsWith(publicRoot + path.sep)) {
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
}

if (require.main === module) {
  const server = createServer();
  const port = Number(process.env.PORT || 8765);
  server.listen(port, "127.0.0.1", () => {
    console.log(`Demo running at http://127.0.0.1:${server.address().port}/`);
  });
}

module.exports = { createServer };
