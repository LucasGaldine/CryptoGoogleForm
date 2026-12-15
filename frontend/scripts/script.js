// Load public form data shared by the response and results pages.
async function loadFormData(formId = "1") {
  const response = await fetch(`/api/forms/${encodeURIComponent(formId)}`, { cache: "no-store" });
  if (!response.ok) {
    throw new Error("Could not load the form. Please reload to try again.");
  }
  return await response.json();
}

// Load the available forms without sending the private key
async function loadForms() {
  const response = await fetch("/api/forms", { cache: "no-store" });
  if (!response.ok) throw new Error("Could not load forms. Try refreshing the list.");
  return await response.json();
}

function initializeResponsePage() {
  // These sections are different screens within the same HTML page.
  const screens = ["sign-in", "form-selection", "questions", "confirmation"];
  const signInForm = document.getElementById("sign-in-form");
  const responseForm = document.getElementById("response-form");
  const privateKeyInput = document.getElementById("private-key");
  const questionList = document.getElementById("question-list");
  const submitAnswer = responseForm.querySelector('button[type="submit"]');
  const signOut = document.getElementById("sign-out");
  const proofStatus = document.getElementById("proof-status");
  const proofOutput = document.getElementById("proof-output");
  const voteReceipt = document.getElementById("vote-receipt");
  const formList = document.getElementById("form-list");
  const formListStatus = document.getElementById("form-list-status");
  const reloadForms = document.getElementById("reload-forms");
  const chooseAnotherForm = document.getElementById("choose-another-form");

  let sessionPrivateKey = null;
  let formData = null;
  let formRequest = 0;
  let listRequest = 0;

  function renderQuestions(form) {
    document.title = `${form.title} · SimpleForm`;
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

  async function openForm(formId) {
    const request = ++formRequest;
    formData = null;
    responseForm.reset();
    questionList.replaceChildren();
    document.getElementById("form-title").textContent = "Loading form…";
    document.getElementById("form-description").textContent = "";
    submitAnswer.disabled = true;
    proofStatus.textContent = "Loading form…";
    showScreen("questions");
    try {
      const loaded = await loadFormData(formId);
      if (request !== formRequest || sessionPrivateKey === null) return;
      formData = loaded;
      renderQuestions(formData);
      document.getElementById("view-results").href = `results.html?formId=${encodeURIComponent(formData.formId)}`;
      if (!formData.deployment) throw new Error("This form has not been deployed yet. Run npm run deploy first.");
      submitAnswer.disabled = false;
      proofStatus.textContent = "";
    } catch (error) {
      if (request === formRequest) proofStatus.textContent = error.message;
    }
  }

  // Render a choice for each stored form
  async function refreshForms() {
    const request = ++listRequest;
    reloadForms.disabled = true;
    formList.replaceChildren();
    formListStatus.textContent = "Loading forms…";
    try {
      const forms = await loadForms();
      if (request !== listRequest || sessionPrivateKey === null) return;
      for (const form of forms) {
        const card = document.createElement("div");
        card.className = "card form-choice";
        const title = document.createElement("h2");
        title.textContent = form.title;
        const description = document.createElement("p");
        description.textContent = form.description;
        const count = document.createElement("p");
        count.className = "field-help";
        count.textContent = `${form.questionCount} required True/False question${form.questionCount === 1 ? "" : "s"}`;
        const open = document.createElement("button");
        open.type = "button";
        open.className = "button";
        open.textContent = "Open form →";
        open.setAttribute("aria-label", `Open ${form.title}`);
        open.addEventListener("click", () => openForm(form.formId));
        card.append(title, description, count, open);
        formList.append(card);
      }
      formListStatus.textContent = forms.length ? "" : "No forms are available yet.";
    } catch (error) {
      if (request === listRequest) formListStatus.textContent = error.message;
    } finally {
      if (request === listRequest) reloadForms.disabled = false;
    }
  }

  // Keep the key in memory while returning to form selection
  function showFormSelection() {
    ++formRequest;
    formData = null;
    responseForm.reset();
    document.title = "Choose a form · SimpleForm";
    showScreen("form-selection");
    refreshForms();
  }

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
    if (!/^\d+$/.test(privateKey) || Number(privateKey) < 1 || Number(privateKey) > 32) {
      privateKeyInput.setCustomValidity("Enter a demo key from 1 to 32.");
      privateKeyInput.reportValidity();
      return;
    }

    // Save the key in memory
    sessionPrivateKey = privateKey;
    signInForm.reset();
    const requestedForm = new URLSearchParams(window.location.search).get("formId");
    if (requestedForm) openForm(requestedForm);
    else showFormSelection();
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
    chooseAnotherForm.disabled = true;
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
      chooseAnotherForm.disabled = false;
    }
  });

  // Sign-out and starting over
  function resetDemo() {
    ++formRequest;
    ++listRequest;
    sessionPrivateKey = null;
    formData = null;
    proofStatus.textContent = "";
    formList.replaceChildren();
    proofOutput.textContent = "";
    voteReceipt.textContent = "";
    document.getElementById("receipt-details").open = false;
    document.getElementById("proof-details").open = false;
    signInForm.reset();
    responseForm.reset();
    privateKeyInput.setCustomValidity("");
    document.title = "Sign in · SimpleForm";
    showScreen("sign-in");
  }

  signOut.addEventListener("click", resetDemo);
  document.getElementById("selection-sign-out").addEventListener("click", resetDemo);
  document.getElementById("confirmation-sign-in").addEventListener("click", resetDemo);
  chooseAnotherForm.addEventListener("click", showFormSelection);
  reloadForms.addEventListener("click", refreshForms);
}

function initializeResultsPage() {
  const formId = new URLSearchParams(window.location.search).get("formId") || "1";
  const voteTally = document.getElementById("vote-tally");
  const refreshTallyButton = document.getElementById("refresh-tally");
  const questionResults = document.getElementById("question-results");

  function renderTally(form, tally) {
    document.title = `Results · ${form.title}`;
    document.getElementById("results-form-title").textContent = form.title;
    document.getElementById("total-count").textContent = tally.totalResponses.toString();
    document.getElementById("total-vote-unit").textContent = tally.totalResponses === 1 ? "response" : "responses";
    questionResults.replaceChildren();
    form.questions.forEach((question, index) => {
      const card = document.createElement("div");
      card.className = "card results-card";
      const heading = document.createElement("h2");
      heading.id = `result-${question.id}`;
      heading.textContent = question.prompt;
      card.setAttribute("aria-labelledby", heading.id);
      const title = document.createElement("div");
      title.className = "results-heading";
      title.append(heading);
      const options = document.createElement("div");
      options.className = "poll-options";
      const counts = tally.results[index];
      for (const [label, count] of [["True", counts.trueCount], ["False", counts.falseCount]]) {
        const percentage = tally.totalResponses === 0 ? 0 : Math.round(count / tally.totalResponses * 1000) / 10;
        const result = document.createElement("div");
        result.className = "poll-result";
        const optionHeading = document.createElement("div");
        optionHeading.className = "poll-option-heading";
        const name = document.createElement("span");
        name.className = "poll-option-name";
        name.textContent = label;
        const percent = document.createElement("span");
        percent.className = "poll-percentage";
        percent.textContent = `${percentage}%`;
        optionHeading.append(name, percent);
        const progress = document.createElement("progress");
        progress.max = 100;
        progress.value = percentage;
        progress.setAttribute("aria-label", `Percentage of ${label} answers`);
        const votes = document.createElement("p");
        votes.className = "poll-vote-count";
        votes.textContent = `${count} ${count === 1 ? "response" : "responses"}`;
        result.append(optionHeading, progress, votes);
        options.append(result);
      }
      card.append(title, options);
      questionResults.append(card);
    });
  }

  async function refreshTally() {
    refreshTallyButton.disabled = true;
    voteTally.textContent = "Reading results from the blockchain…";
    try {
      const form = await loadFormData(formId);
      document.getElementById("results-form-title").textContent = form.title;
      const tally = await getTally(form);
      renderTally(form, tally);
      voteTally.textContent = "Read directly from the local blockchain.";
    } catch (error) {
      voteTally.textContent = `Could not read the results. ${error.message} Try Refresh.`;
    } finally {
      refreshTallyButton.disabled = false;
    }
  }

  refreshTallyButton.addEventListener("click", refreshTally);
  refreshTally();
}

function initializeCreatePage() {
  const form = document.getElementById("create-form");
  const questions = document.getElementById("builder-questions");
  const template = document.getElementById("question-template");
  const addQuestion = document.getElementById("add-question");
  const allowedKeys = document.getElementById("allowed-keys");
  const status = document.getElementById("creation-status");
  const confirmation = document.getElementById("creation-confirmation");
  let questionNumber = 0;
  let publishing = false;

  // Keep question labels and limits in step with the visible list
  function updateQuestions() {
    [...questions.children].forEach((card, index) => {
      card.querySelector("h2").textContent = `Question ${index + 1}`;
      card.querySelector(".remove-question").disabled = questions.children.length === 1;
      card.querySelector(".remove-question").setAttribute("aria-label", `Remove question ${index + 1}`);
    });
    addQuestion.disabled = questions.children.length >= 32;
  }

  // Add an editable True/False question
  function appendQuestion() {
    if (questions.children.length >= 32) return;
    const fragment = template.content.cloneNode(true);
    const card = fragment.querySelector(".builder-question");
    const input = card.querySelector("input");
    input.id = `question-prompt-${++questionNumber}`;
    card.querySelector("label").htmlFor = input.id;
    card.querySelector(".remove-question").addEventListener("click", () => {
      if (publishing || questions.children.length === 1) return;
      card.remove();
      updateQuestions();
    });
    questions.append(fragment);
    updateQuestions();
    return input;
  }

  appendQuestion();
  addQuestion.addEventListener("click", () => appendQuestion()?.focus());
  allowedKeys.addEventListener("input", () => allowedKeys.setCustomValidity(""));

  // Publish the questions and allowed demo roster without requiring sign-in
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (publishing) return;
    const keys = allowedKeys.value.trim() ? allowedKeys.value.trim().split(/[,\s]+/) : [];
    if (keys.some(key => !/^\d+$/.test(key) || Number(key) < 1 || Number(key) > 32)) {
      allowedKeys.setCustomValidity("Enter whole demo keys from 1 to 32, separated by commas or new lines.");
      allowedKeys.reportValidity();
      return;
    }
    const input = {
      title: document.getElementById("form-title").value.trim(),
      description: document.getElementById("form-description").value.trim(),
      questions: [...questions.querySelectorAll("input")].map(input => ({ prompt: input.value.trim(), type: "boolean", required: true })),
      allowedKeys: [...new Set(keys.map(Number))],
    };
    publishing = true;
    status.textContent = "Publishing your form…";
    form.querySelectorAll("input, textarea, button").forEach(control => { control.disabled = true; });
    try {
      const response = await fetch("/api/forms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      const created = await response.json();
      if (!response.ok) throw new Error(created.error || "Could not publish the form. Try again.");
      document.getElementById("published-description").textContent = `${created.title} is ready to share.`;
      document.getElementById("published-form-link").href = created.formUrl;
      document.getElementById("published-results-link").href = created.resultsUrl;
      form.reset();
      form.hidden = true;
      confirmation.hidden = false;
      document.getElementById("published-title").tabIndex = -1;
      document.getElementById("published-title").focus();
      window.scrollTo(0, 0);
    } catch (error) {
      status.textContent = error.message || "Could not publish the form. Try again.";
    } finally {
      publishing = false;
      form.querySelectorAll("input, textarea, button").forEach(control => { control.disabled = false; });
      updateQuestions();
    }
  });

  document.getElementById("create-another-form").addEventListener("click", () => {
    questions.replaceChildren();
    appendQuestion();
    status.textContent = "";
    confirmation.hidden = true;
    form.hidden = false;
    document.getElementById("form-title").focus();
  });
}

if (document.getElementById("create-form")) initializeCreatePage();
if (document.getElementById("response-form")) initializeResponsePage();
if (document.getElementById("question-results")) initializeResultsPage();
