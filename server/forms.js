const { readdir, readFile, writeFile, mkdir, rename, rm, access } = require("node:fs/promises");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { poseidon1 } = require("poseidon-lite/poseidon1");
const { poseidon2 } = require("poseidon-lite/poseidon2");

const dataDirectory = path.join(__dirname, "data");
const deploymentPath = path.join(__dirname, "..", "dist", "config.json");

// Read public form fields without exposing stored private keys
async function readForms(directory = dataDirectory) {
  const filenames = (await readdir(directory)).filter(name => /^form-\d+-data\.json$/.test(name)).sort();
  const forms = [];
  const ids = new Set();
  for (const filename of filenames) {
    const data = JSON.parse(await readFile(path.join(directory, filename), "utf8"));
    const { formId, title, description, questions, formRoot, levels } = data;
    if (!/^[1-9]\d*$/.test(String(formId)) || ids.has(String(formId))) {
      throw new Error(`Invalid or duplicate form ID in ${filename}`);
    }
    ids.add(String(formId));
    forms.push({ formId: String(formId), title, description, questions, formRoot, levels });
  }
  return forms;
}

// Reject invalid input before deploying anything
function validateForm(input) {
  function invalid(message) {
    throw Object.assign(new Error(message), { status: 400 });
  }
  if (!input || typeof input !== "object" || Array.isArray(input)) invalid("Expected a form object.");
  if (typeof input.title !== "string" || !input.title.trim() || input.title.trim().length > 200) {
    invalid("Enter a title between 1 and 200 characters.");
  }
  const description = input.description ?? "";
  if (typeof description !== "string" || description.length > 2000) invalid("Description must be at most 2000 characters.");
  if (!Array.isArray(input.questions) || input.questions.length < 1 || input.questions.length > 32) {
    invalid("Add between 1 and 32 questions.");
  }
  const questions = input.questions.map((question, index) => {
    if (!question || typeof question.prompt !== "string" || !question.prompt.trim() || question.prompt.trim().length > 500) {
      invalid(`Enter question ${index + 1} using 1 to 500 characters.`);
    }
    if ((question.type !== undefined && question.type !== "boolean") || (question.required !== undefined && question.required !== true)) {
      invalid("Only required True/False questions are supported.");
    }
    return { id: `question-${index + 1}`, type: "boolean", prompt: question.prompt.trim(), required: true };
  });
  const allowed = input.allowedKeys ?? [];
  if (!Array.isArray(allowed) || allowed.length > 32) invalid("Enter at most 32 allowed demo keys.");
  const keys = [];
  for (const key of allowed) {
    if (!["number", "string"].includes(typeof key) || !/^\d+$/.test(String(key)) || Number(key) < 1 || Number(key) > 32) {
      invalid("Allowed demo keys must be whole numbers from 1 to 32.");
    }
    if (!keys.includes(Number(key))) keys.push(Number(key));
  }
  if (!keys.length) for (let key = 1; key <= 32; key++) keys.push(key);
  return { title: input.title.trim(), description: description.trim(), questions, keys };
}

// Build the same Poseidon tree used by the membership circuit
async function buildRegistrationTree(keys) {
  const { buildMerkleTree } = await import("../frontend/scripts/merkle_tree.mjs");
  const leaves = keys.map(key => poseidon1([BigInt(key)]).toString());
  return buildMerkleTree(leaves, values => poseidon2(values).toString());
}

// Replace a JSON file only after its complete contents have been written
async function writeJson(filename, value) {
  await mkdir(path.dirname(filename), { recursive: true });
  const temporary = `${filename}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, JSON.stringify(value, null, 2) + "\n");
    await rename(temporary, filename);
  } finally {
    await rm(temporary, { force: true });
  }
}

// Read the current mapping without treating a missing deployment as an error
async function readDeployments(filename = deploymentPath) {
  try {
    return JSON.parse(await readFile(filename, "utf8")).forms ?? {};
  } catch (error) {
    if (error.code === "ENOENT") return {};
    throw error;
  }
}

// Deploy and save a form without storing the entered demo keys
async function createForm(input, { directory = dataDirectory, configPath = deploymentPath, deploy } = {}) {
  const { title, description, questions, keys } = validateForm(input);
  const forms = await readForms(directory);
  let nextId = 1n;
  for (const form of forms) if (BigInt(form.formId) >= nextId) nextId = BigInt(form.formId) + 1n;
  const formId = nextId.toString();
  const filename = path.join(directory, `form-${formId}-data.json`);
  try {
    await access(filename);
    throw new Error("The new form's storage filename is already in use.");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const levels = await buildRegistrationTree(keys);
  const form = { formId, title, description, questions, formRoot: levels[levels.length - 1][0], levels };
  let deployment;
  try {
    deployment = await deploy(form.formRoot, formId, questions.length);
  } catch (error) {
    console.error("Form deployment failed:", error.message);
    throw Object.assign(new Error("Could not deploy the form. Check that the local blockchain is running and try again."), { status: 503 });
  }
  const deployments = await readDeployments(configPath);
  deployments[formId] = deployment;
  await writeJson(configPath, { forms: deployments });
  await writeJson(filename, form);
  return { ...form, deployment };
}

module.exports = { readForms, validateForm, buildRegistrationTree, createForm, readDeployments, writeJson, dataDirectory, deploymentPath };
