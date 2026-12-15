const voteTally = document.getElementById("vote-tally");
const refreshTallyButton = document.getElementById("refresh-tally");
const trueCount = document.getElementById("true-count");
const falseCount = document.getElementById("false-count");
const totalCount = document.getElementById("total-count");

function renderTally(tally) {
  trueCount.textContent = `${tally.trueCount} ${tally.trueCount === 1 ? "vote" : "votes"}`;
  falseCount.textContent = `${tally.falseCount} ${tally.falseCount === 1 ? "vote" : "votes"}`;
  totalCount.textContent = tally.total.toString();
  document.getElementById("total-vote-unit").textContent = tally.total === 1 ? "vote" : "votes";
  const total = tally.total;
  for (const [option, count] of [["true", tally.trueCount], ["false", tally.falseCount]]) {
    const percentage = total === 0 ? 0 : Math.round((count / total) * 1000) / 10;
    document.getElementById(`${option}-percent`).textContent = `${percentage}%`;
    document.getElementById(`${option}-bar`).value = percentage;
  }
}

async function refreshTally() {
  refreshTallyButton.disabled = true;
  voteTally.textContent = "Reading tally from the blockchain…";
  try {
    const tally = await getTally();
    renderTally(tally);
    voteTally.textContent = "Read directly from the local blockchain.";
  } catch (error) {
    // The vote is already confirmed; a failed read can be retried independently.
    voteTally.textContent = `Could not read the tally. ${error.message} Try Refresh tally.`;
  } finally {
    refreshTallyButton.disabled = false;
  }
}

refreshTallyButton.addEventListener("click", refreshTally);

// Results can be read without signing in or submitting another vote.
refreshTally();
