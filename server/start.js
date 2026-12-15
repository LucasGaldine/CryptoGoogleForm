const { spawn } = require("node:child_process");
const path = require("node:path");
const { startBlockchain, waitForBlockchain } = require("./blockchain.js");

const children = new Set();
const startup = new AbortController();
let stopping = false;

function stop(exitCode) {
  if (stopping) return;
  stopping = true;
  startup.abort();
  process.exitCode = exitCode;
  for (const child of children) child.kill("SIGTERM");
}

function watch(child, label, oneShot = false) {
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

function launch(command, args, label, oneShot = false) {
  return watch(spawn(command, args, { stdio: "inherit" }), label, oneShot);
}

process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));

async function start() {
  watch(startBlockchain(), "Anvil");
  await waitForBlockchain(startup.signal);
  if (stopping) return;

  console.log("Deploying and configuring the local forms…");
  await new Promise((resolve) => {
    const deployment = launch(process.execPath, [path.join(__dirname, "deploy.js")], "Deployment", true);
    deployment.once("exit", resolve);
    deployment.once("error", resolve);
  });
  if (stopping) return;

  console.log("Building the browser files…");
  await new Promise((resolve) => {
    const build = launch(process.execPath, [path.join(__dirname, "build.js")], "Website build", true);
    build.once("exit", resolve);
    build.once("error", resolve);
  });
  if (stopping) return;

  launch(process.execPath, [path.join(__dirname, "server.js")], "Web server");
}

start().catch((error) => {
  console.error(error.message);
  stop(1);
});
