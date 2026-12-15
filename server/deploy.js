const { writeFile, mkdir } = require("node:fs/promises");
const path = require("node:path");
const formData = require("./data/form-0-data.json");
const { deployFormContract } = require("./blockchain.js");

async function deploy() {
  const deployment = await deployFormContract(
    formData.formRoot,
    formData.formId,
    formData.questions.length,
  );

  // Publish the public connection details for the browser.
  const output = path.join(__dirname, "..", "dist");
  const config = JSON.stringify(deployment, null, 2) + "\n";
  await mkdir(output, { recursive: true });
  await writeFile(path.join(output, "config.json"), config);
  console.log(`Poll deployed and configured at ${deployment.address}. The browser is ready to submit votes.`);
}

deploy().catch((error) => {
  console.error("Deployment failed. Start Anvil with npm start and install Foundry first.");
  console.error(error.shortMessage || error.message);
  process.exitCode = 1;
});
