const { test } = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync, spawn } = require("node:child_process");
const { mkdtemp, readFile, rm } = require("node:fs/promises");
const { once } = require("node:events");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const { ethers } = require("ethers");
const snarkjs = require("snarkjs");
const form = require("../server/data/form-0-data.json");
const root = path.join(__dirname, "..");

function command(name) {
  const fs = require("node:fs");
  const fallback = path.join(os.homedir(), ".foundry/bin", name);
  return fs.existsSync(fallback) ? fallback : name;
}

test("real proofs submit whole forms atomically and tally each question", { timeout: 180000 }, async t => {
  const temporary = await mkdtemp(path.join(os.tmpdir(), "form-test-"));
  // Port zero allocates an isolated chain without touching the running demo.
  const anvil = spawn(command("anvil"), ["--port", "0", "--host", "127.0.0.1", "--chain-id", "31337"], { stdio: ["ignore", "pipe", "pipe"] });
  let provider;
  t.after(async () => {
    provider?.destroy();
    if (anvil.exitCode === null) {
      const exited = once(anvil, "exit");
      anvil.kill();
      await exited;
    }
    await rm(temporary, { recursive: true, force: true });
  });
  const rpcUrl = await new Promise((resolve, reject) => {
    let output = "";
    const timeout = setTimeout(() => reject(new Error("Anvil did not start")), 10000);
    anvil.on("error", error => { clearTimeout(timeout); reject(error); });
    anvil.once("exit", code => { clearTimeout(timeout); reject(new Error(`Anvil exited: ${code}`)); });
    anvil.stdout.on("data", chunk => {
      output += chunk;
      const match = output.match(/Listening on (127\.0\.0\.1:\d+)/);
      if (match) { clearTimeout(timeout); resolve(`http://${match[1]}`); }
    });
  });
  execFileSync(command("forge"), ["build", "--contracts", "crypto/contracts", "--use", "0.8.30", "--out", path.join(temporary, "out"), "--cache-path", path.join(temporary, "cache")], { cwd: root, stdio: "pipe" });
  const artifact = JSON.parse(await readFile(path.join(temporary, "out/Poll.sol/Poll.json"), "utf8"));
  provider = new ethers.JsonRpcProvider(rpcUrl);
  const signer = await provider.getSigner(0);
  const poll = await new ethers.ContractFactory(artifact.abi, artifact.bytecode.object, signer).deploy(form.formRoot, form.formId, form.questions.length);
  await poll.waitForDeployment();
  assert.equal(await poll.questionCount(), BigInt(form.questions.length));
  const config = { rpcUrl, chainId: "31337", address: await poll.getAddress() };
  const context = vm.createContext({
    ethers,
    snarkjs: {
      groth16: {
        ...snarkjs.groth16,
        fullProve: (input) => snarkjs.groth16.fullProve(input, path.join(root, "crypto/artifacts/zk_js/zk.wasm"), path.join(root, "crypto/artifacts/zk_final.zkey"), undefined, undefined, { singleThread: true }),
      },
    },
    fetch: async url => {
      if (url === "/form-0-data.json") {
        return { ok: true, json: async () => form };
      }
      assert.equal(url, "/config.json");
      return { ok: true, json: async () => config };
    },
  });
  vm.runInContext(await readFile(path.join(root, "frontend/scripts/crypto.js"), "utf8"), context);
  assert.deepEqual(await context.loadFormData(), form);
  const submit = (key, answers) => context.submitVote(key, answers, form);
  const tally = async () => JSON.parse(JSON.stringify(await context.getTally()));
  const empty = { results: Array.from({ length: 3 }, () => ({ trueCount: 0, falseCount: 0 })), totalResponses: 0 };
  assert.deepEqual(await tally(), empty);

  await t.test("deployment rejects question counts outside 1-32", async () => {
    const factory = new ethers.ContractFactory(artifact.abi, artifact.bytecode.object, signer);
    await assert.rejects(factory.deploy(form.formRoot, form.formId, 0), /Question count must be 1 to 32/);
    await assert.rejects(factory.deploy(form.formRoot, form.formId, 33), /Question count must be 1 to 32/);
  });

  await t.test("missing and nonbinary responses are rejected before proving", async () => {
    await assert.rejects(submit("1", ["1", "0"]), /Answer every question/);
    await assert.rejects(submit("1", ["1", "0", "2"]), /Answer every question/);
    await assert.rejects(submit("33", ["1", "0", "1"]), /not registered/);
  });

  const inputs = (key, answerOption) => {
    const proof = context.getMerkleProof(form.levels, Number(key) - 1);
    return { privateKey: key, merkleSiblings: proof.siblings, directions: proof.directions, formRoot: form.formRoot, formId: form.formId, answerOption: answerOption };
  };
  const firstInputs = inputs("1", "5");
  const first = await context.generateZKProof(firstInputs);
  const calldata = JSON.parse(`[${await snarkjs.groth16.exportSolidityCallData(first.proof, first.publicSignals)}]`);
  assert.deepEqual(first.publicSignals.slice(1), [form.formRoot, form.formId, "5"]);
  const rejectSignals = async (signals, message) => {
    await assert.rejects(poll.submission.staticCall(...calldata.slice(0, 3), signals), message);
    assert.deepEqual(await tally(), empty);
  };
  await t.test("changing any answer invalidates the proof without changing counts", async () => {
    // Flip each answer in [1, 0, 1]: the encodings become 4, 7, and 1.
    for (const changedAnswer of ["4", "7", "1"]) {
      const changed = [...calldata[3]];
      changed[3] = changedAnswer;
      await rejectSignals(changed, /Invalid proof/);
    }
  });
  await t.test("wrong root, form ID, and encodings outside the form range are rejected", async () => {
    for (const [index, value, message] of [[1, "1", /Wrong form root/], [2, "2", /Wrong form ID/], [3, "8", /Answers outside form range/], [3, "4294967295", /Answers outside form range/]]) {
      const changed = [...calldata[3]];
      changed[index] = value;
      await rejectSignals(changed, message);
    }
  });
  await t.test("the original circuit rejects invalid membership and values outside 32 bits", async () => {
    // Calculate witnesses directly to check circuit constraints independently of JS validation.
    const wasm = path.join(root, "crypto/artifacts/zk_js/zk.wasm");
    const check = input => snarkjs.wtns.calculate(input, wasm, { type: "mem" });
    await assert.rejects(check({ ...firstInputs, privateKey: "33" }));
    await assert.rejects(check({ ...firstInputs, answerOption: "4294967296" }));
  });
  await t.test("a valid proof for an extra answer bit is still rejected by Poll", async () => {
    // The original circuit permits 8; this three-question form permits only 0-7.
    const extraAnswer = await context.generateZKProof(inputs("2", "8"));
    const extraCalldata = JSON.parse(`[${await snarkjs.groth16.exportSolidityCallData(extraAnswer.proof, extraAnswer.publicSignals)}]`);
    assert.equal(await poll.verifyProof(...extraCalldata), true);
    await assert.rejects(poll.submission.staticCall(...extraCalldata), /Answers outside form range/);
    assert.deepEqual(await tally(), empty);
  });
  await (await poll.submission(...calldata)).wait();
  const afterFirst = { results: [{ trueCount: 1, falseCount: 0 }, { trueCount: 0, falseCount: 1 }, { trueCount: 1, falseCount: 0 }], totalResponses: 1 };
  assert.deepEqual(await tally(), afterFirst);
  await t.test("duplicate responses remain rejected even with different answers", async () => {
    await assert.rejects(context.submitToBlockchain(first), /already voted/);
    await assert.rejects(submit("1", ["0", "1", "0"]), /already voted/);
    assert.deepEqual(await tally(), afterFirst);
  });
  await submit("32", ["0", "1", "1"]);
  assert.deepEqual(await tally(), { results: [{ trueCount: 1, falseCount: 1 }, { trueCount: 1, falseCount: 1 }, { trueCount: 2, falseCount: 0 }], totalResponses: 2 });

  await t.test("all eight True/False combinations encode, verify, and tally correctly", async () => {
    const combinations = [
      ["0", "0", "0"], // 0
      ["1", "0", "0"], // 1
      ["0", "1", "0"], // 2
      ["1", "1", "0"], // 3
      ["0", "0", "1"], // 4
      ["1", "0", "1"], // 5
      ["0", "1", "1"], // 6
      ["1", "1", "1"], // 7
    ];
    const expected = { results: [{ trueCount: 1, falseCount: 1 }, { trueCount: 1, falseCount: 1 }, { trueCount: 2, falseCount: 0 }], totalResponses: 2 };
    for (let index = 0; index < combinations.length; index++) {
      const answers = combinations[index];
      const submitted = await submit(String(index + 2), answers);
      assert.equal(submitted.publicSignals.length, 4);
      assert.equal(submitted.publicSignals[3], String(index));
      for (let question = 0; question < answers.length; question++) {
        if (answers[question] === "1") expected.results[question].trueCount += 1;
        else expected.results[question].falseCount += 1;
      }
      expected.totalResponses += 1;
      assert.deepEqual(await tally(), expected);
    }
  });

  await t.test("one-question and 32-question forms use the same verifier", async () => {
    const originalAddress = config.address;
    try {
      for (const count of [1, 32]) {
        const sizedPoll = await new ethers.ContractFactory(artifact.abi, artifact.bytecode.object, signer).deploy(form.formRoot, form.formId, count);
        await sizedPoll.waitForDeployment();
        config.address = await sizedPoll.getAddress();
        assert.equal(await sizedPoll.questionCount(), BigInt(count));
        const questions = [];
        const answers = [];
        const expectedResults = [];
        for (let index = 0; index < count; index++) {
          questions.push({ id: `question-${index}`, type: "boolean", prompt: `Question ${index + 1}`, required: true });
          answers.push(count === 1 ? "0" : "1");
          expectedResults.push(count === 1 ? { trueCount: 0, falseCount: 1 } : { trueCount: 1, falseCount: 0 });
        }
        const sizedForm = { ...form, questions: questions };
        const before = await tally();
        assert.equal(before.results.length, count);
        assert.equal(before.totalResponses, 0);
        const submitted = await context.submitVote("1", answers, sizedForm);
        assert.equal(submitted.publicSignals[3], count === 1 ? "0" : "4294967295");
        assert.deepEqual(await tally(), { results: expectedResults, totalResponses: 1 });
      }
    } finally {
      config.address = originalAddress;
    }
  });

});
