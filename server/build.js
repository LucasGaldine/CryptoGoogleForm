const { access, copyFile, mkdir, readFile, writeFile, rm } = require("node:fs/promises");
const path = require("node:path");
const { build: bundle } = require("esbuild");


const root = path.join(__dirname, "..");
const output = path.join(root, "dist");

// Publish only the files the browser needs, preserving the original sources.
const files = [
  ["frontend/index.html", "index.html"],
  ["frontend/create.html", "create.html"],
  ["frontend/results.html", "results.html"],
  ["frontend/styles.css", "styles.css"],
  ["frontend/scripts/script.js", "scripts/script.js"],
  ["frontend/scripts/crypto.js", "scripts/crypto.js"],
  ["server/data/form-0-data.json", "form-0-data.json"],
  ["node_modules/ethers/dist/ethers.umd.min.js", "libraries/ethers.min.js"],
  ["node_modules/snarkjs/build/snarkjs.min.js", "libraries/snarkjs.min.js"],
  ["crypto/artifacts/zk_js/zk.wasm", "proving/zk.wasm"],
  ["crypto/artifacts/zk_final.zkey", "proving/zk_final.zkey"],
];

async function build() {
  // Check inputs before replacing an existing website build.
  for (const [source] of files) await access(path.join(root, source));
  // Keep the generated contract address when rebuilding the website assets.
  let deploymentConfig;
  try {
    deploymentConfig = await readFile(path.join(output, "config.json"), "utf8");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    console.log("No deployment configuration yet; npm start will generate it.");
  }

  // Recreate the output so removed files cannot remain publicly accessible.
  await rm(output, { recursive: true, force: true });
  for (const [source, destination] of files) {
    const target = path.join(output, destination);
    await mkdir(path.dirname(target), { recursive: true });
    await copyFile(path.join(root, source), target);
  }
  // Package the existing Poseidon hash for use in the browser
  await bundle({
    stdin: { contents: 'export { poseidon1 } from "poseidon-lite/poseidon1";', resolveDir: root },
    bundle: true,
    format: "iife",
    globalName: "poseidon",
    platform: "browser",
    target: "es2020",
    outfile: path.join(output, "libraries", "poseidon.js"),
  });
  if (deploymentConfig !== undefined) {
    await writeFile(path.join(output, "config.json"), deploymentConfig);
  }
  const fileCount = files.length + 1 + (deploymentConfig !== undefined ? 1 : 0);
  console.log(`Website built in dist/ (${fileCount} files).`);
}

build().catch((error) => {
  console.error("Website build failed:", error.message);
  process.exitCode = 1;
});
