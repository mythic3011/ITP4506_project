let commerciallySave;
let newCarSave;
let financedOrLeasedSave;
let insuredOrNotSave;
let step1Markup;
let savedInsuranceSelection = null;

const models = {
  Toyota: ["Corolla", "Camry", "RAV4"],
  Volkswagen: ["Golf", "Passat", "Tiguan"],
  Honda: ["Civic", "Accord", "CR-V"],
  Ford: ["Fiesta", "Focus", "Mustang"],
  Hyundai: ["Elantra", "Santa Fe", "Tucson"],
  Chevrolet: ["Spark", "Malibu", "Tahoe"],
  Nissan: ["Sentra", "Altima", "Rogue"],
  BMW: ["3 Series", "5 Series", "X3"],
  "Mercedes-Benz": ["C-Class", "E-Class", "GLA"],
  Audi: ["A3", "A4", "Q5"],
};

document.addEventListener("DOMContentLoaded", () => {
  const links = document.querySelectorAll('a:not([href="process.html"])');
  links.forEach((link) => {
    link.addEventListener("click", (event) => {
      const isSpecialButton =
        event.target.classList.contains("buy-button") ||
        event.target.classList.contains("estimate-button") ||
        event.target.id === "btn_quote";

      if (!isSpecialButton) {
        event.preventDefault();
        showLeaveConfirmation(link.getAttribute("href"));
      }
    });
  });

  const estimateButton = document.getElementById("btn_quote");
  if (estimateButton) {
    estimateButton.addEventListener("click", () => {
      save_selected_option();
      window.location.href = "estimate.html";
    });
  }

  const savedApplication = localStorage.getItem("savedApplication");
  if (savedApplication) {
    const { expiryDate } = JSON.parse(savedApplication);
    if (Date.now() > expiryDate) {
      localStorage.removeItem("savedApplication");
    }
  }
});

function showLeaveConfirmation(destinationUrl) {
  const popup = document.createElement("div");
  popup.className = "popup-overlay";
  popup.style.display = "flex";

  popup.innerHTML = `
        <div class="popup-content">
            <h2>Save Your Progress?</h2>
            <p><strong>Would you like to save your application progress before leaving? Saved applications are retained for one week.</strong></p>
            <div class="popup-buttons">
                <button class="popup-button save-button" onclick="saveAndLeave('${destinationUrl}')">Save & Leave</button>
                <button class="popup-button leave-button" onclick="leavePage('${destinationUrl}')">Leave Without Saving</button>
                <button class="popup-button stay-button" onclick="stayOnPage()">Stay on Page</button>
            </div>
        </div>
    `;

  document.body.appendChild(popup);
  setTimeout(() => popup.classList.add("show"), 10);

  const style = document.createElement("style");
  style.textContent = `
        .save-notice { color: #666; font-size: 0.9rem; margin-top: 0.5rem; }
        .popup-buttons { display: flex; flex-direction: column; gap: 1rem; margin-top: 2rem; }
        .popup-button { display: flex; flex-direction: column; align-items: center; padding: 1rem; border: none; border-radius: 8px; cursor: pointer; font-weight: 600; transition: all 0.3s ease; width: 100%; }
        .popup-button small { font-size: 0.8rem; font-weight: normal; margin-top: 0.25rem; opacity: 0.8; }
        .save-button { background-color: #4CAF50; color: white; }
        .leave-button { background-color: #f44336; color: white; }
        .stay-button { background-color: #00bcd4; color: white; }
    `;
  document.head.appendChild(style);
}

function saveAndLeave(destinationUrl) {
  const formData = {
    timestamp: Date.now(),
    expiryDate: Date.now() + 7 * 24 * 60 * 60 * 1000,
    data: {
      Save_selected_option: localStorage.getItem("Save_selected_option"),
      Save_selected_option_2: localStorage.getItem("Save_selected_option_2"),
      Save_selected_option_3: localStorage.getItem("Save_selected_option_3"),
    },
  };

  localStorage.setItem("savedApplication", JSON.stringify(formData));
  localStorage.removeItem("editMode");
  localStorage.removeItem("editOrderId");
  localStorage.removeItem("editData");
  leavePage(destinationUrl);
}

function stayOnPage() {
  const popup = document.querySelector(".popup-overlay");
  if (!popup) {
    return;
  }

  popup.classList.remove("show");
  setTimeout(() => popup.remove(), 300);
}

function leavePage(destinationUrl) {
  localStorage.removeItem("Save_selected_option");
  localStorage.removeItem("Save_selected_option_2");
  localStorage.removeItem("Save_selected_option_3");
  localStorage.removeItem("editMode");
  localStorage.removeItem("editData");
  localStorage.removeItem("editOrderId");
  window.location.href = destinationUrl;
}

function animateProgressBar() {
  $("#progressBar").animate({ width: "35%" }, 1000);
}

function rollback(id) {
  $("#progressBar").animate({ width: "15%" }, 1000);
  $(`#${id}`).fadeOut(100, function () {
    save_selected_option();
    document.getElementById(id).innerHTML = step1Markup;
    $(`#${id}`).fadeIn(100);
  });
}

function selectOption(id) {
  const options = document.getElementsByClassName("option");
  for (let index = 0; index < options.length; index += 1) {
    options[index].classList.remove("selected");
  }
  document.getElementById(id).classList.add("selected");
  insuredOrNotSave = id;
}

function selectInsuranceType(type) {
  const buttons = document.querySelectorAll(".insurance-type-button");
  buttons.forEach((button) => {
    button.classList.remove("selected");
    button.style.animation = "";
  });

  const selectedButton = document.getElementById(`${type}-insurance`);
  if (selectedButton) {
    selectedButton.classList.add("selected");
    selectedButton.style.animation =
      "slideIn 0.3s cubic-bezier(0.4, 0, 0.2, 1)";
  }

  document.getElementById("selected-insurance-type").value = type;
}

function car_model() {
  const brand = document.getElementById("car-brand").value;
  const modelSelect = $("#car-model");

  modelSelect.empty();
  modelSelect.append(
    '<option value="" disabled selected>Car Model - Please Select</option>',
  );

  if (models[brand]) {
    models[brand].forEach((model) => {
      modelSelect.append(`<option value="${model}">${model}</option>`);
    });
  }
}

function validateCarValue() {
  const carValueInput = document.getElementById("car-value");
  const alertMessage = document.getElementById("car-value-alert");
  const value = parseInt(carValueInput.value, 10);

  if (value < 10000 || value > 1000000) {
    alertMessage.style.display = "block";
  } else {
    alertMessage.style.display = "none";
  }
}

function validateDate() {
  const dateInput = document.getElementById("first-registration-date");
  const alertMessage = document.getElementById("date-alert");
  const dateValue = new Date(dateInput.value);
  const currentDate = new Date();
  const quoteButton = document.getElementById("btn_quote");

  if (Number.isNaN(dateValue.getTime()) || dateValue > currentDate) {
    alertMessage.style.display = "block";
    quoteButton.disabled = true;
    $("#btn_quote").css("background-color", "#4a5568");
  } else {
    alertMessage.style.display = "none";
    validateForm();
  }
}

function disappear(id, step) {
  commerciallySave = $('input[name="commercial_use"]:checked').val();
  newCarSave = $('input[name="new_car"]:checked').val();
  financedOrLeasedSave = $('input[name="financed_or_leased"]:checked').val();

  if (step !== "2") {
    return;
  }

  $(`#${id}`).fadeOut(100, function () {
    step1Markup = document.getElementById(id).innerHTML;
    this.innerHTML = `
            <div style="height: 700px; width: auto">
                <div style="height: 500px; width: 100%; display: flex; justify-content: center;">
                    <div style="width: 600px; height: 100%; margin-top: 2%;">
                        <div class="form-container">
                            <p style="text-align: center; font-size: 25px">I am looking for</p>
                            <div class="insurance-type-container">
                                <button id="full-insurance" class="insurance-type-button selected" onclick="selectInsuranceType('full')">
                                    <div class="icon"><img src="../../../resources/image/shield.svg" alt="Full coverage"></div>
                                    <h3>Full Coverage</h3>
                                    <p>Comprehensive protection for your vehicle including third-party liability, theft, and damage</p>
                                </button>
                                <button id="third-party-insurance" class="insurance-type-button" onclick="selectInsuranceType('third-party')">
                                    <div class="icon"><img src="../../../resources/image/user-heart.svg" alt="Third party"></div>
                                    <h3>Third Party</h3>
                                    <p>Basic coverage for damage or injury to other people and their property</p>
                                </button>
                            </div>
                            <input type="hidden" id="selected-insurance-type" name="insurance_type" value="full">
                            <div style="display: flex; flex-wrap: wrap; gap: 10px; margin-top: 20px;">
                                <div style="flex: 1 1 calc(50% - 10px); padding: 15px; background-color: #f5f5f5; border-radius: 5px;">Car Brand<br>
                                    <select id="car-brand" onchange="car_model()" style="flex: 1 1 calc(50% - 10px); padding: 15px; background-color: #f5f5f5; border-radius: 5px;">
                                        <option value="" disabled selected>Please Select</option>
                                        <option value="Toyota">Toyota</option>
                                        <option value="Volkswagen">Volkswagen</option>
                                        <option value="Honda">Honda</option>
                                        <option value="Ford">Ford</option>
                                        <option value="Hyundai">Hyundai</option>
                                        <option value="Chevrolet">Chevrolet</option>
                                        <option value="Nissan">Nissan</option>
                                        <option value="BMW">BMW</option>
                                        <option value="Mercedes-Benz">Mercedes-Benz</option>
                                        <option value="Audi">Audi</option>
                                    </select>
                                </div>
                                <div style="flex: 1 1 calc(50% - 10px); padding: 15px; background-color: #f5f5f5; border-radius: 5px;">Car Model<br>
                                    <select id="car-model" style="flex: 1 1 calc(50% - 10px); padding: 15px; background-color: #f5f5f5; border-radius: 5px;">
                                        <option value="" disabled selected>Please Select</option>
                                    </select>
                                </div>
                                <div style="flex: 1 1 calc(50% - 10px); padding: 15px; background-color: #f5f5f5; border-radius: 5px;">Manufacturing Year<br>
                                    <select id="manufacturing-year" style="flex: 1 1 calc(50% - 10px); padding: 15px; background-color: #f5f5f5; border-radius: 5px;">
                                        <option value="" disabled selected>Please Select</option>
                                        <option value="2024">2024</option>
                                        <option value="2023">2023</option>
                                        <option value="2022">2022</option>
                                        <option value="2021">2021</option>
                                        <option value="2020">2020</option>
                                        <option value="2019">2019</option>
                                        <option value="2018">2018</option>
                                        <option value="2017">2017</option>
                                        <option value="2016">2016</option>
                                        <option value="2015">2015</option>
                                    </select>
                                </div>
                                <div style="flex: 1 1 calc(50% - 10px); padding: 15px; background-color: #f5f5f5; border-radius: 5px;">Car Engine CC<br>
                                    <select id="car-engine-cc" style="flex: 1 1 calc(50% - 10px); padding: 15px; background-color: #f5f5f5; border-radius: 5px;">
                                        <option value="" disabled selected>Please Select</option>
                                        <option value="<1651">&lt; 1,651 c.c.</option>
                                        <option value="1651-3500">1,651 to 3,500 c.c.</option>
                                        <option value=">3500">&gt; 3,500 c.c.</option>
                                    </select>
                                </div>
                                <div style="flex: 1 1 calc(50% - 10px); padding: 15px; background-color: #f5f5f5; border-radius: 5px;">Type of car<br>
                                    <select id="type_of_car" style="flex: 1 1 calc(50% - 10px); padding: 15px; background-color: #f5f5f5; border-radius: 5px;">
                                        <option value="" disabled selected>Please Select</option>
                                        <option value="diesel">diesel</option>
                                        <option value="hybrid">hybrid</option>
                                        <option value="gasoline-gas">gasoline/gas</option>
                                    </select>
                                </div>
                                <div style="flex: 1 1 calc(100% - 10px); padding: 15px; background-color: #f5f5f5; border-radius: 5px;">Estimated Car Value ($HK)<br>
                                    <input type="number" min="10000" max="1000000" style="width: 95%" id="car-value" placeholder="Please enter car value." oninput="validateCarValue()">
                                </div>
                                <p id="car-value-alert" style="color: red; display: none;">Value must be between $10,000 and $1,000,000</p>
                                <div style="flex: 1 1 calc(100% - 10px); padding: 15px; background-color: #f5f5f5; border-radius: 5px;">First registration of your car<br>
                                    <input style="width: 95%" id="first-registration-date" type="date" oninput="validateDate()">
                                    <p id="date-alert" style="color: red; display: none;">Invalid date. Please enter a valid date.</p>
                                </div>
                            </div>
                            <button type="button" class="submit-button" style="float: left;" onclick="rollback('step1')">Back</button>
                            <button id="btn_quote" type="submit" class="submit-button" style="float: right; background-color: #4a5568" disabled onclick="save_selected_option(); window.location.href='estimate.html'">Estimate</button>
                        </div>
                    </div>
                </div>
            </div>`;
    $(`#${id}`).fadeIn(100);

    if (savedInsuranceSelection && savedInsuranceSelection.carBrand) {
      if (savedInsuranceSelection.insuranceType === "Full Coverage") {
        document.getElementById("full-insurance").style.backgroundColor =
          "#fff8e1";
        document.getElementById("third-party-insurance").style.backgroundColor =
          "";
      } else {
        document.getElementById("third-party-insurance").style.backgroundColor =
          "#fff8e1";
        document.getElementById("full-insurance").style.backgroundColor = "";
      }

      $("#car-brand").val(savedInsuranceSelection.carBrand);
      $("#car-model").val(savedInsuranceSelection.carModel);
      $("#manufacturing-year").val(savedInsuranceSelection.manufacturingYear);
      $("#car-engine-cc").val(savedInsuranceSelection.carEngineCC);
      $("#car-value").val(savedInsuranceSelection.carValue);
      $("#type_of_car").val(savedInsuranceSelection.carType);
    }
  });
}

function save_selected_option() {
  savedInsuranceSelection = {
    insuranceType:
      document.getElementById("selected-insurance-type").value === "full"
        ? "Full Coverage"
        : document.getElementById("selected-insurance-type").value ===
            "third-party"
          ? "Third Party"
          : "",
    carBrand: $("#car-brand").val(),
    carModel: $("#car-model").val(),
    manufacturingYear: $("#manufacturing-year").val(),
    carEngineCC: $("#car-engine-cc").val(),
    carValue: $("#car-value").val(),
    commercialUse: commerciallySave,
    carType: $("#type_of_car").val(),
    firstRegistrationDate: $("#first-registration-date").val(),
    newCar: newCarSave,
    financedOrLeased: financedOrLeasedSave,
    commercially: commerciallySave,
    insuredOrNot: insuredOrNotSave,
  };

  localStorage.setItem(
    "Save_selected_option",
    JSON.stringify(savedInsuranceSelection),
  );
}

$(document).on(
  "change input",
  "#car-brand, #car-model, #manufacturing-year, #car-engine-cc, #car-value, #type_of_car, #first-registration-date",
  () => {
    validateForm();
  },
);

function validateForm() {
  const dateAlertVisible =
    document.getElementById("date-alert").style.display === "none";
  const quoteButton = document.getElementById("btn_quote");

  if (
    $("#car-brand").val() &&
    $("#car-model").val() &&
    $("#manufacturing-year").val() &&
    $("#type_of_car").val() &&
    $("#car-engine-cc").val() &&
    $("#car-value").val() &&
    $("#first-registration-date").val() &&
    dateAlertVisible
  ) {
    quoteButton.disabled = false;
    $("#btn_quote").css("background-color", "#00bcd4");
  } else {
    quoteButton.disabled = true;
    $("#btn_quote").css("background-color", "#4a5568");
  }
}
