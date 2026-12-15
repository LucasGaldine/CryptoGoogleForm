const { spawn, execFileSync } = require("node:child_process");
const { mkdtemp, readFile, rm } = require("node:fs/promises");
const { ethers } = require("ethers");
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

// Compile and deploy a form contract on the local chain.
async function deployFormContract(formRoot, formId, questionCount) {
  const root = path.join(__dirname, "..");
  const temporary = await mkdtemp(path.join(os.tmpdir(), "crypto-poll-"));
  const provider = new ethers.JsonRpcProvider(rpcUrl);
  try {
    // This script uses unlocked development accounts on the local Anvil chain.
    const network = await provider.getNetwork();
    if (network.chainId !== BigInt(chainId)) {
      throw new Error(`Expected the local Anvil chain (${chainId}).`);
    }
    execFileSync("forge", [
      "build", "--contracts", "crypto/contracts", "--use", "0.8.30",
      "--out", path.join(temporary, "out"),
      "--cache-path", path.join(temporary, "cache"),
    ], {
      cwd: root,
      stdio: "inherit",
      env: {
        ...process.env,
        PATH: [process.env.PATH, path.join(os.homedir(), ".foundry", "bin")]
          .filter(Boolean).join(path.delimiter),
      },
    });
    const artifact = JSON.parse(await readFile(
      path.join(temporary, "out", "Poll.sol", "Poll.json"), "utf8",
    ));
    const signer = await provider.getSigner(0);
    const poll = await new ethers.ContractFactory(
      artifact.abi, artifact.bytecode.object, signer,
    ).deploy(formRoot, formId, questionCount);
    await poll.waitForDeployment();
    const address = await poll.getAddress();
    return {
      rpcUrl: rpcUrl,
      chainId: network.chainId.toString(),
      address: address,
    };
  } finally {
    provider.destroy();
    await rm(temporary, { recursive: true, force: true });
  }
}

module.exports = { startBlockchain, waitForBlockchain, deployFormContract };
