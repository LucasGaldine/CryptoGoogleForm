const { spawn } = require("node:child_process");
const os = require("node:os");
const path = require("node:path");
const { setTimeout: delay } = require("node:timers/promises");

// Include Foundry's default install directory even in terminals with an older PATH.
const env = {
  ...process.env,
  PATH: [process.env.PATH, path.join(os.homedir(), ".foundry", "bin")]
    .filter(Boolean)
    .join(path.delimiter),
};
const children = new Set();
let stopping = false;

function stop(exitCode) {
  if (stopping) return;
  stopping = true;
  process.exitCode = exitCode;
  for (const child of children) child.kill("SIGTERM");
}

function launch(command, args, label, oneShot = false) {
  const child = spawn(command, args, { env, stdio: "inherit" });
  children.add(child);
  child.on("error", (error) => {
    children.delete(child);
    console.error(
      label === "Anvil" && error.code === "ENOENT"
        ? "Anvil is not installed. Run foundryup first, then npm start."
        : `Could not start ${label}: ${error.message}`,
    );
    stop(1);
  });
  child.on("exit", (code, signal) => {
    children.delete(child);
    if (!stopping && (!oneShot || code !== 0)) {
      console.error(`${label} stopped (${signal || code}). Stopping the demo.`);
      stop(code || 1);
    }
  });
  return child;
}

process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));

async function start() {
  launch("anvil", ["--host", "127.0.0.1", "--port", "8545"], "Anvil");

  // Wait for RPC requests to work before attempting deployment.
  const deadline = Date.now() + 10000;
  while (!stopping) {
    try {
      const response = await fetch("http://127.0.0.1:8545", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_chainId", params: [] }),
        signal: AbortSignal.timeout(500),
      });
      const result = await response.json();
      if (response.ok && result.result === "0x7a69") break;
    } catch {
      // Anvil may still be starting up.
    }
    if (Date.now() >= deadline) throw new Error("Anvil did not become ready within 10 seconds.");
    await delay(100);
  }
  if (stopping) return;

  console.log("Deploying and configuring the local poll…");
  await new Promise((resolve) => {
    const deployment = launch(process.execPath, [path.join(__dirname, "deploy.js")], "Deployment", true);
    deployment.once("exit", resolve);
    deployment.once("error", resolve);
  });
  if (stopping) return;

  launch(process.execPath, [path.join(__dirname, "server.js")], "Web server");
}

start().catch((error) => {
  console.error(error.message);
  stop(1);
});
