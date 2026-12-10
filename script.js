const feedbackForm = document.getElementById("feedbackForm");
const messageInput = document.getElementById("message");
const charCount = document.getElementById("charCount");
const formStatus = document.getElementById("formStatus");
const submitButton = document.getElementById("submitButton");

const MAX_MESSAGE_LENGTH = 3000;

// Character Counter
messageInput.addEventListener("input", () => {
  charCount.textContent = messageInput.value.length;
});

// Show status messages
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

// Basic Form Validation
feedbackForm.addEventListener("submit", (event) => {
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

  if (!message) {
    showStatus("Please enter your feedback message.", "error");
    return;
  }

  if (message.length > MAX_MESSAGE_LENGTH) {
    showStatus("Your message is too long.", "error");
    return;
  }

  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    showStatus("Please enter a valid email address.", "error");
    return;
  }

  // Frontend test only: no data is sent or stored yet.
  showStatus(
    "Your form is working! Secure submission will be enabled after the backend is connected.",
    "success"
  );

  console.log("Feedback form validation successful:", {
    name,
    email,
    category,
    message
  });
});
