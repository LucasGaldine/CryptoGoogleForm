// These sections are different screens within the same HTML page.
const screens = ["sign-in", "questions", "confirmation"];
const signInForm = document.getElementById("sign-in-form");
const responseForm = document.getElementById("response-form");
const privateKeyInput = document.getElementById("private-key");
const questionList = document.getElementById("question-list");
const submitAnswer = responseForm.querySelector('button[type="submit"]');
const signOut = document.getElementById("sign-out");
const proofStatus = document.getElementById("proof-status");
const proofOutput = document.getElementById("proof-output");
const voteReceipt = document.getElementById("vote-receipt");

let sessionPrivateKey = null;
let formData = null;

function renderQuestions(form) {
  document.getElementById("form-title").textContent = form.title;
  document.getElementById("form-description").textContent = form.description;
  questionList.replaceChildren();
  for (const question of form.questions) {
    const card = document.createElement("div");
    card.className = "card";
    const fieldset = document.createElement("fieldset");
    fieldset.className = "answer-options";
    const legend = document.createElement("legend");
    legend.textContent = question.prompt + " ";
    const required = document.createElement("span");
    required.className = "required";
    required.setAttribute("aria-hidden", "true");
    required.textContent = "*";
    legend.append(required);
    fieldset.append(legend);
    for (const [value, text] of [["1", "True"], ["0", "False"]]) {
      const label = document.createElement("label");
      label.className = "answer-option";
      const input = document.createElement("input");
      input.type = "radio";
      input.name = question.id;
      input.value = value;
      input.required = true;
      label.append(input, document.createTextNode(text));
      fieldset.append(label);
    }
    card.append(fieldset);
    questionList.append(card);
  }
}

async function initializeForm() {
  try {
    formData = await loadFormData();
    renderQuestions(formData);
    submitAnswer.disabled = false;
    proofStatus.textContent = "";
  } catch (error) {
    proofStatus.textContent = error.message;
  }
}

initializeForm();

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
  if (sessionPrivateKey === null || !formData || submitAnswer.disabled) return;

  // Read which answer the user selected
  const response = new FormData(responseForm);
  const answers = formData.questions.map(question => response.get(question.id));

  // Prevent answer changes while proving is in progress.
  questionList.querySelectorAll("fieldset").forEach(fieldset => { fieldset.disabled = true; });
  submitAnswer.disabled = true;
  signOut.disabled = true;
  proofStatus.textContent = "Generating proof and submitting vote…";
  try {
    const { proof, publicSignals, transactionHash } = await submitVote(
      sessionPrivateKey,
      answers,
      formData,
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
    questionList.querySelectorAll("fieldset").forEach(fieldset => { fieldset.disabled = false; });
    submitAnswer.disabled = false;
    signOut.disabled = false;
  }
});

// Sign-out and starting over
function resetDemo() {
  sessionPrivateKey = null;
  if (formData) proofStatus.textContent = "";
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
