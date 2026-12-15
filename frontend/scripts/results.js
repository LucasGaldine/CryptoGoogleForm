const voteTally = document.getElementById("vote-tally");
const refreshTallyButton = document.getElementById("refresh-tally");
const questionResults = document.getElementById("question-results");

function renderTally(form, tally) {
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
    const [form, tally] = await Promise.all([loadFormData(), getTally()]);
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
