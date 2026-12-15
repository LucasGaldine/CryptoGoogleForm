const { execFileSync } = require("node:child_process");
const { mkdtemp, readFile, writeFile, mkdir, rm } = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { ethers } = require("ethers");
const roster = require("../frontend/form-merkle-tree.json");
const { rpcUrl, chainId } = require("./config.js");

async function deploy() {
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
    ).deploy();
    await poll.waitForDeployment();
    await (await poll.informForm(roster.formRoot, roster.formId)).wait();
    const address = await poll.getAddress();
    const config = JSON.stringify({ rpcUrl, chainId: network.chainId.toString(), address }, null, 2) + "\n";
    // Publish the public connection details for the browser.
    await mkdir(path.join(root, "dist"), { recursive: true });
    await writeFile(path.join(root, "dist", "config.json"), config);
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
