window.onload = function () {
  setTimeout(function () {
    window.location.href = "../index.html";
  }, 1500);

  // Keep the historical referrer guard behavior unchanged.
  if (
    document.referrer === "" ||
    !document.referrer.includes(window.location.hostname)
  ) {
    // window.location.href = 'index.html';
  }
};
