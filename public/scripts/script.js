// These sections are different screens within the same HTML page.
const screens = ["sign-in", "questions", "confirmation"];
const signInForm = document.getElementById("sign-in-form");
const responseForm = document.getElementById("response-form");
const privateKeyInput = document.getElementById("private-key");
const answerOptions = responseForm.querySelector("fieldset");
const submitAnswer = responseForm.querySelector('button[type="submit"]');
const signOut = document.getElementById("sign-out");
const proofStatus = document.getElementById("proof-status");
const proofOutput = document.getElementById("proof-output");
const voteReceipt = document.getElementById("vote-receipt");

let sessionPrivateKey = null;

// Show a specififed screen
function showScreen(id) {
  screens.forEach((screen) => {
    document.getElementById(screen).hidden = screen !== id;
  });

  const heading = document.getElementById(id).querySelector("h1");

  heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

// Clear the validation message
privateKeyInput.addEventListener("input", () => privateKeyInput.setCustomValidity(""));

// Handle sign in
signInForm.addEventListener("submit", (event) => {
  event.preventDefault();
  //Check key format
  const privateKey = privateKeyInput.value.trim();
  if (!/^\d+$/.test(privateKey)) {
    privateKeyInput.setCustomValidity("Enter the numeric demo key.");
    privateKeyInput.reportValidity();
    return;
  }

  // Save the key in memory
  sessionPrivateKey = privateKey;
  signInForm.reset();
  showScreen("questions");
});

// Generate the proof locally and submit it for verification
responseForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (sessionPrivateKey === null || submitAnswer.disabled) return;

  // Read which answer the user selected
  const answerOption = new FormData(responseForm).get("answer");

  // Prevent answer changes while proving is in progress.
  answerOptions.disabled = true;
  submitAnswer.disabled = true;
  signOut.disabled = true;
  proofStatus.textContent = "Generating proof and submitting vote…";
  try {
    const { proof, publicSignals, transactionHash } = await submitVote(
      sessionPrivateKey,
      answerOption,
    );

    // Show the receipt only after the contract transaction is confirmed.
    proofOutput.textContent = JSON.stringify({ proof, publicSignals }, null, 2);
    voteReceipt.textContent = transactionHash;
    sessionPrivateKey = null;
    responseForm.reset();
    showScreen("confirmation");

    proofStatus.textContent = "";
  } catch (error) {
    // Keep the current answer and key available so the user can retry.
    proofStatus.textContent = error.message || "Could not submit the vote. Try again.";
  } finally {
    // Enable the controls again
    answerOptions.disabled = false;
    submitAnswer.disabled = false;
    signOut.disabled = false;
  }
});

// Sign-out and starting over
function resetDemo() {
  sessionPrivateKey = null;
  proofStatus.textContent = "";
  proofOutput.textContent = "";
  voteReceipt.textContent = "";
  document.getElementById("receipt-details").open = false;
  document.getElementById("proof-details").open = false;
  signInForm.reset();
  responseForm.reset();
  privateKeyInput.setCustomValidity("");
  showScreen("sign-in");
}

signOut.addEventListener("click", resetDemo);
