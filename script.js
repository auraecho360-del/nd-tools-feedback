const API_URL = "https://nd-tools-feedback-api.YOUR-SUBDOMAIN.workers.dev/api/feedback";

const feedbackForm = document.getElementById("feedbackForm");
const messageInput = document.getElementById("message");
const charCount = document.getElementById("charCount");
const formStatus = document.getElementById("formStatus");
const submitButton = document.getElementById("submitButton");

const MAX_MESSAGE_LENGTH = 3000;

messageInput.addEventListener("input", () => {
  charCount.textContent = messageInput.value.length;
});

function showStatus(message, type) {
  formStatus.textContent = message;
  formStatus.style.display = "block";

  if (type === "success") {
    formStatus.style.background = "rgba(85, 214, 190, 0.12)";
    formStatus.style.color = "#55d6be";
  } else {
    formStatus.style.background = "rgba(255, 129, 129, 0.12)";
    formStatus.style.color = "#ff9999";
  }
}

feedbackForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  const name = document.getElementById("name").value.trim();
  const email = document.getElementById("email").value.trim();
  const category = document.getElementById("category").value;
  const message = messageInput.value.trim();

  formStatus.style.display = "none";

  if (!category) {
    showStatus("Please select a feedback category.", "error");
    return;
  }

  if (!message || message.length > MAX_MESSAGE_LENGTH) {
    showStatus("Please enter a message between 1 and 3000 characters.", "error");
    return;
  }

  if (email && !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email)) {
    showStatus("Please enter a valid email address.", "error");
    return;
  }

  if (API_URL.includes("YOUR-SUBDOMAIN")) {
    showStatus("The feedback server is not connected yet. Please try again later.", "error");
    return;
  }

  submitButton.disabled = true;
  submitButton.querySelector("span:first-child").textContent = "Sending...";

  try {
    const response = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, email, category, message })
    });

    const result = await response.json();

    if (!response.ok || !result.ok) {
      throw new Error(result.error || "Submission failed.");
    }

    showStatus("Thank you! Your feedback has been received.", "success");
    feedbackForm.reset();
    charCount.textContent = "0";
  } catch (error) {
    showStatus(
      error.message === "Failed to fetch"
        ? "Could not connect to the feedback server. Please try again later."
        : error.message,
      "error"
    );
  } finally {
    submitButton.disabled = false;
    submitButton.querySelector("span:first-child").textContent = "Submit Feedback";
  }
});
