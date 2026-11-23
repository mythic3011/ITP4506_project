(function () {
  function getStoredUser() {
    try {
      return JSON.parse(localStorage.getItem("userInfo")) || {};
    } catch (error) {
      console.error("Failed to parse userInfo from localStorage:", error);
      return {};
    }
  }

  function setFieldValue(id, value) {
    const node = document.getElementById(id);
    if (!node) return;

    if ("value" in node) {
      node.value = value || "";
    }

    if ("textContent" in node) {
      node.textContent = value || "";
    }
  }

  function loadInfo() {
    const user = getStoredUser();

    setFieldValue("editFirstName", user.firstName || "");
    setFieldValue("editLastName", user.lastName || "");
    setFieldValue("editMobileNumber", user.mobile || "");
    setFieldValue("editFaxNumber", user.faxNumber || "");
    setFieldValue("editAddressLine1", user.address || "");

    const emailNode = document.getElementById("email");
    if (emailNode) {
      emailNode.textContent = user.email || "";
    }

    const fullNameNode = document.getElementById("Full-name");
    if (fullNameNode) {
      fullNameNode.textContent =
        `${user.firstName || ""} ${user.lastName || ""}`.trim();
    }
  }

  function updateProfile1() {
    const firstName = (
      document.getElementById("editFirstName")?.value || ""
    ).trim();
    const lastName = (
      document.getElementById("editLastName")?.value || ""
    ).trim();
    const mobileNumber = (
      document.getElementById("editMobileNumber")?.value || ""
    ).trim();
    const faxNumber = (
      document.getElementById("editFaxNumber")?.value || ""
    ).trim();
    const addressLine1 = (
      document.getElementById("editAddressLine1")?.value || ""
    ).trim();

    if (!firstName) {
      alert("Please enter your first name.");
      return;
    }
    if (!lastName) {
      alert("Please enter your last name.");
      return;
    }
    if (!mobileNumber) {
      alert("Please enter your mobile number.");
      return;
    }
    if (!faxNumber) {
      alert("Please enter your fax number.");
      return;
    }
    if (!addressLine1) {
      alert("Please enter your address.");
      return;
    }

    const url =
      "../../resources/php/profile.php?action=updateProfile&" +
      "name=" +
      encodeURIComponent(`${firstName} ${lastName}`) +
      "&" +
      "mobileNumber=" +
      encodeURIComponent(mobileNumber) +
      "&" +
      "faxNumber=" +
      encodeURIComponent(faxNumber) +
      "&" +
      "addressLine1=" +
      encodeURIComponent(addressLine1);

    $.ajax({
      url: url,
      type: "GET",
      dataType: "json",
      success: function (data) {
        if (data.status === "success") {
          const existingUser = getStoredUser();
          localStorage.setItem(
            "userInfo",
            JSON.stringify({
              ...existingUser,
              firstName,
              lastName,
              mobile: mobileNumber,
              faxNumber,
              address: addressLine1,
            }),
          );
          alert("Profile updated successfully");
          window.location.href = "profile.html";
        } else {
          alert("Same Profile Detail. Please try again.");
        }
      },
      error: function (jqXHR, textStatus, errorThrown) {
        console.log("AJAX error:", textStatus, errorThrown);
        console.log("Response:", jqXHR.responseText);
      },
    });
  }

  function updatePassword1() {
    const currentPassword = (
      document.getElementById("currentPassword")?.value || ""
    ).trim();
    const newPassword = (
      document.getElementById("newPassword")?.value || ""
    ).trim();
    const confirmPassword = (
      document.getElementById("confirmPassword")?.value || ""
    ).trim();

    if (!currentPassword) {
      alert("Please enter your current password.");
      return;
    }

    if (currentPassword !== "itp4523m") {
      alert("Current password is incorrect. Please try again.");
      return;
    }

    if (!newPassword) {
      alert("Please enter your new password.");
      return;
    }

    if (!confirmPassword) {
      alert("Please confirm your new password.");
      return;
    }

    if (newPassword !== confirmPassword) {
      alert("Passwords do not match.");
      return;
    }

    if (newPassword === "itp4523m" && confirmPassword === "itp4523m") {
      alert("New password cannot be the same as the current password.");
      return;
    }

    const url =
      "../../resources/php/profile.php?action=updatePassword&" +
      "oldPassword=" +
      encodeURIComponent(currentPassword) +
      "&" +
      "newPassword=" +
      encodeURIComponent(newPassword);

    $.ajax({
      url: url,
      type: "GET",
      dataType: "json",
      success: function () {
        const existingUser = getStoredUser();
        localStorage.setItem(
          "userInfo",
          JSON.stringify({
            ...existingUser,
            password: newPassword,
          }),
        );
        alert("Password updated successfully");
        window.location.href = "profile.html";
      },
      error: function (jqXHR, textStatus, errorThrown) {
        console.log("AJAX error:", textStatus, errorThrown);
        console.log("Response:", jqXHR.responseText);
      },
    });
  }

  function updateProfile(event) {
    if (event) {
      event.preventDefault();
    }
    updateProfile1();
    return false;
  }

  function updatePassword(event) {
    if (event) {
      event.preventDefault();
    }
    updatePassword1();
    return false;
  }

  window.loadInfo = loadInfo;
  window.updateProfile1 = updateProfile1;
  window.updatePassword1 = updatePassword1;
  window.updateProfile = updateProfile;
  window.updatePassword = updatePassword;

  document.addEventListener("DOMContentLoaded", function () {
    loadInfo();

    const updateProfileForm = document.getElementById("updateProfileForm");
    if (updateProfileForm) {
      updateProfileForm.addEventListener("submit", updateProfile);
    }

    const passwordForm = document.getElementById("passwordForm");
    if (passwordForm) {
      passwordForm.addEventListener("submit", updatePassword);
    }
  });
})();
