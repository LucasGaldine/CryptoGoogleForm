const http = require("node:http");
const { readFile } = require("node:fs/promises");
const path = require("node:path");
const { verifySubmission } = require("./verify.js");
const demoRoster = require("../public/demo-roster.json");

// The server chooses the fixed roster and form for the demo.
const expected = {
  formRoot: demoRoster.formRoot,
  formId: demoRoster.formId,
};

// Restarting the server clears the tally and the used nullifiers.
const usedNullifiers = new Set();
const tally = { trueCount: 0, falseCount: 0 };

// Limit which files can be requested
const assets = new Map([
  ["/index.html", "text/html; charset=utf-8"],
  ["/results.html", "text/html; charset=utf-8"],
  ["/styles.css", "text/css; charset=utf-8"],
  ["/public/demo-roster.json", "application/json"],
  ["/public/poll-config.json", "application/json"],
  ["/node_modules/ethers/dist/ethers.umd.min.js", "text/javascript; charset=utf-8"],
  ["/public/scripts/script.js", "text/javascript; charset=utf-8"],
  ["/public/scripts/crypto.js", "text/javascript; charset=utf-8"],
  ["/public/scripts/merkle_tree.mjs", "text/javascript; charset=utf-8"],
  ["/public/scripts/results.js", "text/javascript; charset=utf-8"],
  [
    "/node_modules/snarkjs/build/snarkjs.min.js",
    "text/javascript; charset=utf-8",
  ],
  ["/build/zk_js/zk.wasm", "application/wasm"],
  ["/build/zk_final.zkey", "application/octet-stream"],
]);

function sendJson(response, status, body) {
  response.writeHead(status, { "Content-Type": "application/json" });
  response.end(JSON.stringify(body));
}

// Read the proof payload and reject requests that are much larger than a demo proof.
async function submitVote(request, response) {
  const chunks = [];
  let size = 0;
  let submission;

  try {
    for await (const chunk of request.iterator({ destroyOnReturn: false })) {
      size += chunk.length;
      if (size > 32 * 1024) {
        response.setHeader("Connection", "close");
        sendJson(response, 413, { error: "The submission is too large." });
        return;
      }
      chunks.push(chunk);
    }
    submission = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    sendJson(response, 400, { error: "The submission must be valid JSON." });
    return;
  }

  const vote = await verifySubmission(submission, expected);
  if (!vote) {
    sendJson(response, 422, { error: "The vote proof is invalid." });
    return;
  }

  // Keep the duplicate check and tally update together with no await in between.
  if (usedNullifiers.has(vote.nullifier)) {
    sendJson(response, 409, {
      error: "You have already voted on this form.",
    });
    return;
  }
  usedNullifiers.add(vote.nullifier);
  if (vote.answerOption === "1") {
    tally.trueCount += 1;
  } else {
    tally.falseCount += 1;
  }

  sendJson(response, 200, { ...tally, total: usedNullifiers.size });
}

const server = http.createServer(async (request, response) => {
  const pathname = request.url.split("?")[0];

  if (request.method === "POST" && pathname === "/api/submissions") {
    await submitVote(request, response);
    return;
  }

  // Limit requests
  const asset = pathname === "/" ? "/index.html" : pathname;
  const contentType = assets.get(asset);
  if ((request.method !== "GET" && request.method !== "HEAD") || !contentType) {
    sendJson(response, 404, { error: "Not found." });
    return;
  }

  let contents;
  try {
    contents = await readFile(path.join(__dirname, "..", asset.slice(1)));
  } catch {
    sendJson(response, 404, { error: "Demo file not found." });
    return;
  }
  response.writeHead(200, {
    "Content-Type": contentType,
    "Content-Length": contents.length,
  });
  response.end(contents);
});

const port = Number(process.env.PORT || 8765);
server.listen(port, "127.0.0.1", () => {
  console.log(`Demo running at http://127.0.0.1:${server.address().port}/`);
});
