function loadProfileInfoFromStorage() {
  const data = {
    id: 1,
    name: "John Doe",
    email: "john@example.com",
    phone: "+852 2356 8900",
    faxNumber: "+852 2356 8901",
    address: "Room 244, 2/F, 21 Yuen Wo Road, Sha Tin, NT, Hong Kong",
    orders: [],
  };

  const user = JSON.parse(localStorage.getItem("userInfo")) || {};

  const fullName =
    `${user.firstName || ""} ${user.lastName || ""}`.trim() || data.name;

  const fullNameNode = document.getElementById("FullName");
  const firstNameNode = document.getElementById("firstName");
  const lastNameNode = document.getElementById("lastName");
  const mobileNode = document.getElementById("mobileNumber");
  const faxNode = document.getElementById("faxNumber");
  const addressNode = document.getElementById("addressLine1");
  const emailNode = document.getElementById("email");

  if (fullNameNode) fullNameNode.innerText = fullName;
  if (firstNameNode) firstNameNode.innerText = user.firstName || "";
  if (lastNameNode) lastNameNode.innerText = user.lastName || "";
  if (mobileNode) mobileNode.innerText = user.mobile || "";
  if (faxNode) faxNode.innerText = data.faxNumber;
  if (addressNode) addressNode.innerText = data.address;
  if (emailNode) emailNode.innerText = user.email || data.email;
}

window.loadInfo = loadProfileInfoFromStorage;

$(document).ready(function () {
  loadProfileInfoFromStorage();
});
