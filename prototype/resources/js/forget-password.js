$(document).ready(function () {
  let recoveryEmail = "";

  $("#forget-password").hide();

  function clearRecoveryMessages() {
    $("#emailError").hide();
    $("#emailNotExist").hide();
    $("#recoveryErrorMessage").hide();
    $("#recoverySuccessMessage").hide();
  }

  function clearResetMessages() {
    $("#resetErrorMessage").hide();
    $("#resetSuccessMessage").hide();
  }

  function getUsers() {
    return $.getJSON("resources/json/user.json");
  }

  function saveUsers(users) {
    return $.ajax({
      url: "resources/json/user.json",
      type: "PUT",
      contentType: "application/json",
      data: JSON.stringify(users),
    });
  }

  async function checkEmailExists(email) {
    const users = await getUsers();
    return users.some((user) => user.email === email);
  }

  $("#recoveryForm").on("submit", async function (event) {
    event.preventDefault();
    clearRecoveryMessages();

    const email = $("#email").val().trim();
    const acceptedTerms = $("#terms").prop("checked");

    if (!email) {
      $("#emailError").show();
      return;
    }

    if (!acceptedTerms) {
      $("#recoveryErrorMessage").text("Please accept the terms first.").show();
      return;
    }

    try {
      const exists = await checkEmailExists(email);
      if (!exists) {
        $("#emailNotExist").show();
        return;
      }

      recoveryEmail = email;
      $("#recoverySuccessMessage")
        .text("Email verified. Please reset your password.")
        .show();
      $("#recovery-email").hide();
      $("#forget-password").show();
    } catch (error) {
      console.error("Failed to verify email:", error);
      $("#recoveryErrorMessage")
        .text("Unable to verify email right now.")
        .show();
    }
  });

  $("#forgot-password-form").on("submit", async function (event) {
    event.preventDefault();
    clearResetMessages();

    const newPassword = $("#newPassword").val();
    const confirmPassword = $("#confirmPassword").val();

    if (!newPassword || !confirmPassword) {
      $("#resetErrorMessage")
        .text("Please complete both password fields.")
        .show();
      return;
    }

    if (newPassword.length < 8) {
      $("#resetErrorMessage")
        .text("Password must be at least 8 characters long.")
        .show();
      return;
    }

    if (newPassword !== confirmPassword) {
      $("#resetErrorMessage").text("Passwords do not match.").show();
      return;
    }

    if (!recoveryEmail) {
      $("#resetErrorMessage").text("Please verify your email first.").show();
      $("#forget-password").hide();
      $("#recovery-email").show();
      return;
    }

    try {
      const users = await getUsers();
      const user = users.find((item) => item.email === recoveryEmail);
      if (!user) {
        $("#resetErrorMessage")
          .text("Email session expired. Please try recovery again.")
          .show();
        return;
      }

      user.password = newPassword;
      await saveUsers(users);

      $("#resetSuccessMessage")
        .text("Password reset successful. Redirecting to login...")
        .show();
      setTimeout(function () {
        window.location.href = "./index.html";
      }, 1500);
    } catch (error) {
      console.error("Failed to reset password:", error);
      $("#resetErrorMessage")
        .text("Failed to reset password. Please try again later.")
        .show();
    }
  });
});
