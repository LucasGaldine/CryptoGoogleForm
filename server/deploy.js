const { writeFile, mkdir } = require("node:fs/promises");
const path = require("node:path");
const { readForms } = require("./forms.js");
const { deployFormContract } = require("./blockchain.js");

async function deploy() {
  const forms = {};
  for (const form of await readForms()) {
    forms[form.formId] = await deployFormContract(
      form.formRoot,
      form.formId,
      form.questions.length,
    );
    console.log(`Form ${form.formId} deployed at ${forms[form.formId].address}.`);
  }

  // Publish the public connection details for the browser.
  const output = path.join(__dirname, "..", "dist");
  const config = JSON.stringify({ forms }, null, 2) + "\n";
  await mkdir(output, { recursive: true });
  await writeFile(path.join(output, "config.json"), config);
  console.log("Forms configured. The browser is ready to submit responses.");
}

deploy().catch((error) => {
  console.error("Deployment failed. Start Anvil with npm start and install Foundry first.");
  console.error(error.shortMessage || error.message);
  process.exitCode = 1;
});
