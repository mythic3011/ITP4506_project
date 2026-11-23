$(document).ready(function () {
  const PATTERNS = {
    email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
    mobile: /^[0-9]{8}$/,
    name: /^[A-Za-z\s]{2,}$/,
    staffId: /^[A-Za-z0-9-]{3,}$/,
    insuranceLicenseNumber: /^[A-Za-z0-9]{6,}$/,
  };

  function redirect(type) {
    const role = $('input[name="role"]:checked').val();
    const department = $("#department").val();

    if (role === "staff") {
      if (department === "Sales") {
        window.location.href = "./page/Staff/Sales/index.html";
        return;
      }

      if (department === "Insurance") {
        window.location.href = "./page/Staff/Insurance/index.html";
        return;
      }
    }

    if (type === "insurance") {
      window.location.href = "./page/Customer/Insurance/index.html";
      return;
    }

    window.location.href = "./page/Customer/Sales/index.html";
  }

  window.redirect = redirect;

  function ensureStaffFieldsVisible(show) {
    const existing = $("#staffFields");
    if (show && !existing.length) {
      const html = `
                <br>
                <div id="staffFields" class="form-group">
                    <div class="input-group">
                        <label for="department">Department*</label>
                        <select id="department" name="department" required>
                            <option value="">Select Department</option>
                            <option value="Sales">Sales</option>
                            <option value="Insurance">Insurance</option>
                        </select>
                    </div>
                    <div class="input-group">
                        <label for="staffId">Staff ID*</label>
                        <input type="text" id="staffId" name="staffId" required placeholder="Enter your staff ID">
                    </div>
                    <div id="insuranceLicenseNumberDiv"></div>
                </div>
            `;

      $("#Role").closest(".input-group").after(html);
      return;
    }

    if (existing.length) {
      existing.toggle(show);
    }
  }

  function renderInsuranceLicenseInput() {
    const isInsurance = $("#department").val() === "Insurance";
    const host = $("#insuranceLicenseNumberDiv");
    if (!host.length) {
      return;
    }

    if (!isInsurance) {
      host.empty();
      return;
    }

    host.html(`
            <div class="input-group">
                <label for="insuranceLicenseNumber">Insurance License Number*</label>
                <input type="text" id="insuranceLicenseNumber" name="insuranceLicenseNumber" required placeholder="Enter your insurance license number">
            </div>
        `);
  }

  function setFieldValidity($field, isValid, message) {
    $field.toggleClass("invalid", !isValid);
    $field.toggleClass("valid", isValid);

    let $error = $field.siblings(".error-message");
    if (!$error.length) {
      $error = $('<div class="error-message"></div>');
      $field.after($error);
    }

    if (isValid) {
      $error.removeClass("show").text("");
      return;
    }

    $error.text(message).addClass("show");
  }

  function validateField(field) {
    const $field = $(field);
    const name = $field.attr("name");
    const value = ($field.val() || "").toString().trim();
    const required = $field.prop("required");

    if ($field.attr("type") === "checkbox") {
      const checked = $field.prop("checked");
      setFieldValidity($field, checked, "This field is required");
      return checked;
    }

    if (required && !value) {
      setFieldValidity($field, false, "This field is required");
      return false;
    }

    if (!value) {
      setFieldValidity($field, true, "");
      return true;
    }

    if (
      (name === "firstName" || name === "lastName") &&
      !PATTERNS.name.test(value)
    ) {
      setFieldValidity($field, false, "Name must contain letters only");
      return false;
    }

    if (name === "email" && !PATTERNS.email.test(value)) {
      setFieldValidity($field, false, "Please enter a valid email");
      return false;
    }

    if (name === "mobile" && !PATTERNS.mobile.test(value)) {
      setFieldValidity(
        $field,
        false,
        "Please enter a valid 8-digit mobile number",
      );
      return false;
    }

    if (name === "password" && value.length < 8) {
      setFieldValidity(
        $field,
        false,
        "Password must be at least 8 characters long",
      );
      return false;
    }

    if (name === "passwordRepeat" && value !== $("#password").val()) {
      setFieldValidity($field, false, "Passwords do not match");
      return false;
    }

    if (name === "staffId" && !PATTERNS.staffId.test(value)) {
      setFieldValidity($field, false, "Please enter a valid staff ID");
      return false;
    }

    if (
      name === "insuranceLicenseNumber" &&
      !PATTERNS.insuranceLicenseNumber.test(value)
    ) {
      setFieldValidity(
        $field,
        false,
        "Please enter a valid insurance license number",
      );
      return false;
    }

    setFieldValidity($field, true, "");
    return true;
  }

  function validateForm() {
    let isValid = true;
    $("input[required], select[required]").each(function () {
      if (!validateField(this)) {
        isValid = false;
      }
    });

    $("#btn_quote").prop("disabled", !isValid);
    return isValid;
  }

  async function getUsers() {
    return $.getJSON("resources/json/user.json");
  }

  async function saveUsers(users) {
    return $.ajax({
      url: "resources/json/user.json",
      type: "PUT",
      contentType: "application/json",
      data: JSON.stringify(users),
    });
  }

  function createPopup(email, isInsuranceStaff) {
    const popup = document.createElement("div");
    popup.className = "popup-overlay";
    popup.style.display = "flex";

    popup.innerHTML = `
            <div class="popup-content">
                <h2 id="registerAfterShowMessage">Register Success!</h2>
                <p id="registerAfterShowEmail">Register Email: ${email}</p>
                <p id="registerAfterShowMessage2"><strong>Would you like to visit our selling car? Or the car insurance?</strong></p>
                <div class="popup-buttons">
                    <button id="sellingCarPageBtn" class="popup-button save-button" onclick="redirect('sales')">Selling Car</button>
                    <button id="carInsurancePageBtn" class="popup-button stay-button" onclick="redirect('insurance')">Car Insurance</button>
                    <button class="popup-button leave-button" onclick="window.location.href='index.html'">Close</button>
                </div>
            </div>
        `;

    if (isInsuranceStaff) {
      popup.querySelector("#registerAfterShowMessage").textContent =
        "Waiting for approval";
      popup.querySelector("#registerAfterShowMessage2").textContent =
        "After confirming your qualifications, the result will be sent to your email.";
      popup.querySelector("#sellingCarPageBtn").style.display = "none";
      popup.querySelector("#carInsurancePageBtn").style.display = "none";
    }

    document.body.appendChild(popup);
    setTimeout(() => popup.classList.add("show"), 10);
  }

  $('input[name="role"]').on("change", function () {
    ensureStaffFieldsVisible($(this).val() === "staff");
    renderInsuranceLicenseInput();
    validateForm();
  });

  $(document).on("change", "#department", function () {
    renderInsuranceLicenseInput();
    validateForm();
  });

  $(document).on(
    "input blur change",
    "input[required], select[required]",
    function () {
      validateField(this);
      validateForm();
    },
  );

  $("#registrationForm").on("submit", async function (event) {
    event.preventDefault();
    if (!validateForm()) {
      return;
    }

    const roleValue = $('input[name="role"]:checked').val() || "customer";
    const department = $("#department").val() || "";
    const role = roleValue === "staff" ? "Staff" : "Customer";

    const newUser = {
      firstName: $("#firstName").val().trim(),
      lastName: $("#lastName").val().trim(),
      email: $("#email").val().trim(),
      mobile: $("#mobile").val().trim(),
      password: $("#password").val(),
      role,
      department: role === "Staff" ? department : null,
      staffNumber: $("#staffId").val() || null,
      InsuranceLicenseNumber: $("#insuranceLicenseNumber").val() || null,
      orders: [],
    };

    try {
      const users = await getUsers();
      const exists = users.some((user) => user.email === newUser.email);
      if (exists) {
        alert("User already exists!");
        return;
      }

      users.push(newUser);
      await saveUsers(users);

      localStorage.setItem("username", newUser.email);
      createPopup(
        newUser.email,
        role === "Staff" && department === "Insurance",
      );
    } catch (error) {
      console.error("Registration failed:", error);
      alert("An error occurred while saving user data.");
    }
  });

  $(".btn-back").on("click", function () {
    window.location.href = "index.html";
  });

  validateForm();
});
