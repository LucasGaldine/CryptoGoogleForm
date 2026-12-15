const { execFileSync } = require("node:child_process");
const { mkdtemp, readFile, writeFile, rm } = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { ethers } = require("ethers");
const roster = require("../public/demo-roster.json");

async function deploy() {
  const root = path.join(__dirname, "..");
  const temporary = await mkdtemp(path.join(os.tmpdir(), "crypto-poll-"));
  const rpcUrl = "http://127.0.0.1:8545";
  const provider = new ethers.JsonRpcProvider(rpcUrl);
  try {
    // This script uses unlocked development accounts on the local Anvil chain.
    const network = await provider.getNetwork();
    if (network.chainId !== 31337n) {
      throw new Error("Expected the local Anvil chain (31337).");
    }
    execFileSync("forge", [
      "build", "--contracts", "contracts", "--use", "0.8.30",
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
    ).deploy();
    await poll.waitForDeployment();
    await (await poll.informForm(roster.formRoot, roster.formId)).wait();
    const address = await poll.getAddress();
    await writeFile(path.join(root, "public", "poll-config.json"),
      JSON.stringify({ rpcUrl, chainId: network.chainId.toString(), address }, null, 2) + "\n");
    console.log(`Poll deployed and configured at ${address}. The browser is ready to submit votes.`);
  } finally {
    provider.destroy();
    await rm(temporary, { recursive: true, force: true });
  }
}

deploy().catch((error) => {
  console.error("Deployment failed. Start Anvil with npm start and install Foundry first.");
  console.error(error.shortMessage || error.message);
  process.exitCode = 1;
});
