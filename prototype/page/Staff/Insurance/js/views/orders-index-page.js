document.addEventListener("DOMContentLoaded", () => {
  const container = document.getElementById("policiesContainer");
  if (!container) {
    return;
  }

  const policies = getAllPolicies();
  if (policies.length === 0) {
    container.innerHTML = `
            <div class="no-policies">
                <h2>No Insurance Policies Found</h2>
                <p>Currently the system don't have any active insurance policies.</p>
                <a href="./index.html" class="cta-button">&#8592; Back</a>
            </div>
        `;
    return;
  }

  policies.forEach((policy) => {
    container.appendChild(createPolicyCard(policy));
  });
});

function getAllPolicies() {
  const policies = [];
  const keys = Object.keys(localStorage).filter((key) =>
    key.startsWith("pendingInsurance-"),
  );

  keys.forEach((key) => {
    try {
      const policy = JSON.parse(localStorage.getItem(key));
      if (
        policy &&
        policy.Save_selected_option &&
        policy.Save_selected_option_2 &&
        policy.Save_selected_option_3
      ) {
        policies.push({
          insuranceData: policy.Save_selected_option,
          policyData: policy.Save_selected_option_2,
          customerData: policy.Save_selected_option_3,
          referenceNumber: policy.referenceNumber,
          status: policy.status,
          createdAt: policy.createdAt,
        });
      }
    } catch (error) {
      console.error("Error parsing policy:", error);
    }
  });

  return policies.sort(
    (left, right) => new Date(right.createdAt) - new Date(left.createdAt),
  );
}

function createPolicyCard(policy) {
  const card = document.createElement("div");
  card.className = "policy-card";

  const statusBadge = getStatusBadge(policy.status);
  const vehicle = `${policy.insuranceData.carBrand} ${policy.insuranceData.carModel}`;
  const effectiveDate = formatDate(policy.policyData.policyEffectiveDate);

  card.innerHTML = `
        ${statusBadge}
        <div class="policy-header">
            <div class="policy-type">${policy.insuranceData.insuranceType} Insurance</div>
            <div class="policy-vehicle">${vehicle}</div>
        </div>
        <div class="policy-details">
            <div class="detail-row">
                <span class="detail-label">Policy Number</span>
                <span class="detail-value">${policy.referenceNumber}</span>
            </div>
            <div class="detail-row">
                <span class="detail-label">Effective Date</span>
                <span class="detail-value">${effectiveDate}</span>
            </div>
            <div class="detail-row">
                <span class="detail-label">Policy End Date</span>
                <span class="detail-value">${formatDate(policy.customerData.mainDriver.policyEndDate)}</span>
            </div>
            <div class="detail-row">
                <span class="detail-label">Fees</span>
                <span class="detail-value">${policy.policyData.checkoutPrice}</span>
            </div>
        </div>
        <div class="policy-footer">
            <a href="orderDetail.html?id=${policy.referenceNumber}" class="view-details-btn">View Details</a>
        </div>
    `;

  card.addEventListener("click", (event) => {
    if (!event.target.classList.contains("view-details-btn")) {
      window.location.href = `orderDetail.html?id=${policy.referenceNumber}`;
    }
  });

  return card;
}

function formatDate(dateString) {
  if (!dateString) {
    return "N/A";
  }

  const date = new Date(dateString);
  date.setDate(date.getDate() + 1);
  return date.toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

function getStatusBadge(status) {
  const statusClasses = {
    active: "status-active",
    pending: "status-pending",
    expired: "status-expired",
    approved: "status-approved",
    claim: "status-claim",
    accepted: "status-accepted",
    rejected: "status-rejected",
    requestCancel: "status-pending",
    cancelled: "status-approved",
    acceptByCustomer: "status-approved",
    rejectPrice: "status-rejected",
  };

  const statusText = {
    active: "Active",
    pending: "Pending",
    expired: "Expired",
    approved: "Approved",
    claim: "Claim",
    accepted: "Accepted",
    rejected: "Rejected Claim",
    requestCancel: "Request Cancel",
    cancelled: "Cancelled",
    acceptByCustomer: "Active",
    rejectPrice: "Rejected Quote",
  };

  const cssClass = statusClasses[status] || "status-pending";
  const label = statusText[status] || status || "Pending";

  return `
        <div class="policy-status ${cssClass}">
            ${label}
        </div>
    `;
}
