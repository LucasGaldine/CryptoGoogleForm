// These sections are different screens within the same HTML page.
const screens = ["sign-in", "questions", "confirmation"];
const signInForm = document.getElementById("sign-in-form");
const responseForm = document.getElementById("response-form");
const privateKey = document.getElementById("private-key");
const answerOptions = responseForm.querySelector("fieldset");
const submitAnswer = responseForm.querySelector('button[type="submit"]');
const signOut = document.getElementById("sign-out");
const proofStatus = document.getElementById("proof-status");
const proofOutput = document.getElementById("proof-output");
const voteTally = document.getElementById("vote-tally");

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
privateKey.addEventListener("input", () => privateKey.setCustomValidity(""));

// Handle sign in
signInForm.addEventListener("submit", (event) => {
  event.preventDefault();
  //Check key format
  const key = privateKey.value.trim();
  if (!/^\d+$/.test(key)) {
    privateKey.setCustomValidity("Enter the numeric demo key.");
    privateKey.reportValidity();
    return;
  }

  // Save the key in memory
  sessionPrivateKey = key;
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
  proofStatus.textContent = "Generating proof…";

  let errorMessage =
    "Could not generate the proof. Try again or sign in with a valid demo key.";
  try {
    const result = await generateDemoSubmissionProof(
      sessionPrivateKey,
      answerOption,
    );

    // Send the proof and public signals after proving finishes.
    proofStatus.textContent = "Submitting vote…";
    errorMessage = "Could not submit the vote. Try again.";
    const response = await fetch("/api/submissions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(result),
    });
    const tally = await response.json();
    if (!response.ok) {
      proofStatus.textContent = tally.error || errorMessage;
      return;
    }

    // Show the tally after the server accepts the vote.
    proofOutput.textContent = JSON.stringify(result, null, 2);
    voteTally.textContent = `True ${tally.trueCount} · False ${tally.falseCount} · Total ${tally.total}`;
    sessionPrivateKey = null;
    responseForm.reset();
    showScreen("confirmation");

    proofStatus.textContent = "";
  } catch {
    // Keep the current answer and key available so the user can retry.
    proofStatus.textContent = errorMessage;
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
  voteTally.textContent = "";
  document.getElementById("proof-details").open = false;
  signInForm.reset();
  responseForm.reset();
  privateKey.setCustomValidity("");
  showScreen("sign-in");
}

signOut.addEventListener("click", resetDemo);
document.getElementById("start-again").addEventListener("click", resetDemo);
