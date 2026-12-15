const { spawn } = require("node:child_process");
const os = require("node:os");
const path = require("node:path");
const { setTimeout: delay } = require("node:timers/promises");
const { host, port, chainId, rpcUrl } = require("./config.js");

// Start the local blockchain and return its process so startup can manage it.
function startBlockchain() {
  return spawn(
    "anvil",
    ["--host", host, "--port", String(port), "--chain-id", String(chainId)],
    {
      stdio: "inherit",
      env: {
        ...process.env,
        PATH: [process.env.PATH, path.join(os.homedir(), ".foundry", "bin")]
          .filter(Boolean)
          .join(path.delimiter),
      },
    },
  );
}

// Wait until Anvil can answer requests, or startup is cancelled.
async function waitForBlockchain(signal) {
  const deadline = Date.now() + 10000;

  while (!signal.aborted) {
    try {
      // Check that Anvil is ready and reports the configured chain ID.
      const response = await fetch(rpcUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "eth_chainId",
          params: [],
        }),
        signal: AbortSignal.any([signal, AbortSignal.timeout(500)]),
      });

      const result = await response.json();
      if (
        response.ok &&
        result.result &&
        BigInt(result.result) === BigInt(chainId)
      )
        return;
    } catch {
      // Anvil may still be starting up.
    }
    if (signal.aborted) return;
    if (Date.now() >= deadline)
      throw new Error("Anvil did not become ready within 10 seconds.");
    await delay(100);
  }
}

module.exports = { startBlockchain, waitForBlockchain };
