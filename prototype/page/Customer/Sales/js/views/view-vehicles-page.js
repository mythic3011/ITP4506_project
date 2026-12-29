$(document).ready(async function () {
  let vehicles = [];

  const vehicleListContainer = $("#VehicleList");
  const noVehiclesMessage = $("#noVehiclesMessage");
  const vehicleType = $("#VehicleType");

  await fetchVehicles();
  const bodyTypes = new Set(vehicles.map(({ carType }) => carType).filter(Boolean));
  for (const type of bodyTypes) {
    vehicleType.append($("<option>", { value: type, text: type }));
  }
  $("#VehicleSorting").add(vehicleType).on("change", applyFiltersAndSort);
  $("#VehicleSearch").on("input", applyFiltersAndSort);
  applyFiltersAndSort();

  async function fetchVehicles() {
    try {
      const data = await $.getJSON("../../../resources/json/vehicles.json");

      vehicles = data.map((vehicle) => ({
        id: vehicle.id,
        make: vehicle.make,
        model: vehicle.model,
        carType: vehicle.carType,
        fuelType: vehicle.fuelType,
        year: vehicle.year,
        price: vehicle.price,
        images: vehicle.images || [],
        description: vehicle.description,
        availableColors: vehicle.availableColors.map((color) => ({
          name: color.name,
          hexCode: color.hexCode,
        })),
        upgradeOptions: {
          interiorUpgrades: vehicle.upgradeOptions?.interior || [],
          performanceUpgrades: vehicle.upgradeOptions?.performance || [],
          technologyUpgrades: vehicle.upgradeOptions?.technology || [],
        },
        insuranceOptions: vehicle.insurancePlans.map((option) => ({
          planName: option.planName,
          annualPremium: option.annualPremium,
        })),
        specifications: {
          engine: vehicle.specifications.engine,
          transmission: vehicle.specifications.transmission,
          mileage: vehicle.specifications.mileage,
          safetyRating: vehicle.specifications.safetyRating || null,
          warrantyYears: vehicle.specifications.warrantyYears || null,
        },
      }));

      localStorage.setItem("vehicles", JSON.stringify(vehicles));
    } catch (error) {
      console.error("Error fetching vehicles:", error);
    }
  }

  function applyFiltersAndSort() {
    const searchTerm = $("#VehicleSearch").val().trim().toLowerCase();
    const type = vehicleType.val();
    const sortBy = $("#VehicleSorting").val();
    const filteredVehicles = vehicles.filter((vehicle) => {
      const name = `${vehicle.make} ${vehicle.model}`.toLowerCase();
      const matchesSearch = name.includes(searchTerm) || String(vehicle.id).includes(searchTerm);
      return matchesSearch && (!type || vehicle.carType === type);
    });

    renderVehicles(sortVehicles(filteredVehicles, sortBy));
  }

  function sortVehicles(vehiclesList, sortBy) {
    switch (sortBy) {
      case "Price-Low-to-High":
        return vehiclesList.sort((a, b) => a.price - b.price);
      case "Price-High-to-Low":
        return vehiclesList.sort((a, b) => b.price - a.price);
      case "make":
        return vehiclesList.sort((a, b) => a.make.localeCompare(b.make));
      default:
        return vehiclesList;
    }
  }

  function renderVehicles(vehiclesList) {
    vehicleListContainer.empty();

    if (vehiclesList.length === 0) {
      noVehiclesMessage.removeClass("hidden");
    } else {
      noVehiclesMessage.addClass("hidden");

      const fragment = $(document.createDocumentFragment());

      vehiclesList.forEach((vehicle) => {
        const card = createVehicleCard(vehicle);
        fragment.append(card);
      });
      vehicleListContainer.append(fragment);
    }
  }

  function createVehicleCard(vehicle) {
    const card = $(
      '<div class="card border-l-4 border-blue-500 bg-white border-l-4 border-orange-500 shadow-lg rounded-lg p-[30px] text-center hover:bg-gray-[100] transition duration-[200ms] ease-in-out delay-[0ms] "></div>',
    );

    const sliderContainer = $(
      '<div class="image-slider relative overflow-hidden"></div>',
    );

    const prevButton = $(
      '<button class="prev absolute left-0 top-1/2 transform -translate-y-1/2 bg-gray-200 rounded-full p-2 transition duration-200 hover:bg-gray-300 focus:outline-none">❮</button>',
    );
    prevButton.on("click", () => changeSlide(-1));

    const nextButton = $(
      '<button class="next absolute right-0 top-1/2 transform -translate-y-1/2 bg-gray-200 rounded-full p-2 transition duration-200 hover:bg-gray-300 focus:outline-none">❯</button>',
    );
    nextButton.on("click", () => changeSlide(1));

    sliderContainer.append(prevButton, nextButton);

    const slidesContainer = $('<div class="slides relative"></div>');
    const fallbackImage = "../../../resources/image/Car/fallback.jpg";
    const images = vehicle.images.length ? vehicle.images : [{ url: fallbackImage }];

    images.forEach(({ url }, index) => {
      const img = $("<img>", {
        alt: `${vehicle.make} ${vehicle.model}`,
        class: `slide${index === 0 ? "" : " hidden"} rounded-lg transition-opacity duration-300`,
      });
      img.one("error", () => img.attr("src", fallbackImage));
      img.attr("src", url || fallbackImage);
      slidesContainer.append(img);
    });

    sliderContainer.append(slidesContainer);

    const indicators = $('<div class="flex justify-center mt-2"></div>');
    for (let index = 0; index < images.length; index++) {
      const indicator = $(
        `<span class="indicator w-3 h-3 bg-gray-400 rounded-full mx-1 cursor-pointer" data-index="${index}"></span>`,
      );
      indicator.on("click", () => {
        slideIndex = index;
        showSlides(slideIndex);
      });
      indicators.append(indicator);
    }

    sliderContainer.append(indicators);
    card.append(sliderContainer);

    const content = $('<div class="content p-4"></div>');
    const title = $(
      `<h3 class="text-lg font-semibold mb-2 text-gray-900 ">${vehicle.make} ${vehicle.model}</h3>`,
    );
    const priceInfo = $(
      `<p class="text-gray-700 font-bold">Price: <span class="font-bold text-xl text-blue-600 ">$${vehicle.price}</span></p>`,
    );

    content.append(title, priceInfo);

    const descriptionList = $('<ul class="text-gray-600 mt-2"></ul>');

    function appendSpecification(list, label, value) {
      if (value) {
        list.append(
          $(
            `<li class="specification-item"><strong>${label}:</strong> ${value}</li>`,
          ),
        );
      }
    }

    appendSpecification(descriptionList, "Body type", vehicle.carType);

    if (vehicle.specifications) {
      appendSpecification(
        descriptionList,
        "Engine",
        `${vehicle.specifications.engine?.type}, ${vehicle.specifications.engine?.cylinderCount} cylinders`,
      );
      appendSpecification(
        descriptionList,
        "Transmission",
        `${vehicle.specifications.transmission?.type}, ${vehicle.specifications.transmission?.gears} gears`,
      );
      appendSpecification(
        descriptionList,
        "Mileage",
        `${vehicle.specifications.mileage?.value} ${vehicle.specifications.mileage?.unit}`,
      );
      appendSpecification(descriptionList, "Year", vehicle.year);
      appendSpecification(descriptionList, "Fuel Type", vehicle.fuelType);
      appendSpecification(
        descriptionList,
        "Safety Rating",
        `${vehicle.specifications.safetyRating}/5`,
      );
      appendSpecification(
        descriptionList,
        "Warranty",
        `${vehicle.specifications.warrantyYears} years`,
      );
    }

    content.append(descriptionList);

    const detailsLink = $("<a>", {
      href: `ViewDetailsNRequest.html?id=${encodeURIComponent(vehicle.id)}`,
      text: "View details",
      class: "mb-4 mt-2 bg-blue-500 hover:bg-blue-700 text-white font-bold py-2 px-4 rounded inline-flex items-center transition duration-200",
    });

    content.append(detailsLink);
    card.append(content);

    let slideIndex = 0;

    function showSlides(n) {
      const slides = slidesContainer.find(".slide");
      const slideIndicators = sliderContainer.find(".indicator");

      if (n >= slides.length) slideIndex = 0;
      if (n < 0) slideIndex = slides.length - 1;

      slides.addClass("hidden");
      $(slides[slideIndex]).removeClass("hidden");

      slideIndicators.removeClass("bg-blue-500").addClass("bg-gray-400");
      $(slideIndicators[slideIndex])
        .removeClass("bg-gray-400")
        .addClass("bg-blue-500");
    }

    function changeSlide(n) {
      slideIndex += n;
      showSlides(slideIndex);
    }

    showSlides(slideIndex);
    return card;
  }
});
