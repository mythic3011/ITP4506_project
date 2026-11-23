export function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch],
  );
}

export function hkd(cents) {
  return new Intl.NumberFormat("en-HK", {
    style: "currency",
    currency: "HKD",
  }).format(Number(cents) / 100);
}

function nav(user, token) {
  if (!user) {
    return `<nav class="nav"><a href="/#cars">Buy a car</a><a href="/sign-in">Sign in</a><a href="/register">Create an account</a></nav>`;
  }
  const caps = user.caps ?? {};
  const links = [["/", "Buy"]];
  if (caps.showroom) links.push(["/showroom", "Showroom"]);
  if (caps.wishlist) links.push(["/wishlist", "Wishlist"]);
  if (caps.salesOrders) links.push(["/orders", "Orders"]);
  if (caps.cover) links.push(["/cover", "Cover"]);
  if (caps.policies || caps.managePolicies) links.push(["/policies", "Policies"]);
  if (caps.inventory) links.push(["/inventory", "Inventory"]);
  if (caps.discounts) links.push(["/discounts", "Discount codes"]);
  if (caps.accounts) links.push(["/accounts", "Accounts"]);
  if (caps.statistics) links.push(["/statistics", "Statistics"]);
  links.push(["/profile", "Profile"]);
  return `<nav class="nav">${links
    .map(([href, label]) => `<a href="${href}">${esc(label)}</a>`)
    .join("")}<form method="post" action="/logout">${hidden(token)}<button class="secondary" type="submit">Sign out</button></form></nav>`;
}

export function hidden(token) {
  return `<input type="hidden" name="csrf" value="${esc(token)}">`;
}

export function page({ title, user, token, body, notice, error, arrive = false }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(title)}</title>
  <link rel="stylesheet" href="/site.css">
</head>
<body>
  <a class="skip" href="#content">Skip to content</a>
  <header class="top">
    <div class="wrap bar">
      <a class="mark" href="/">Legend Motor</a>
      ${nav(user, token)}
    </div>
  </header>
  <main id="content" class="wrap">
    ${notice ? `<p class="banner" role="status">${esc(notice)}</p>` : ""}
    ${error ? `<p class="banner error" role="alert">Error: ${esc(error)}</p>` : ""}
    ${arrive ? `<div class="arrive">${body}</div>` : body}
  </main>
</body>
</html>`;
}

export function field(label, control, error) {
  return `<label>${esc(label)}${control}${error ? `<span class="field-error">Error: ${esc(error)}</span>` : ""}</label>`;
}

function options(items, selected) {
  return items
    .map((item) => {
      const value = item.value ?? item;
      const label = item.label ?? item;
      const selectedAttr = String(value) === String(selected ?? "") ? " selected" : "";
      return `<option value="${esc(value)}"${selectedAttr}>${esc(label)}</option>`;
    })
    .join("");
}

export function specPlate(vehicle, href, action = "Open the sticker") {
  const record = vehicle.record;
  const engine = record.specifications?.engine ?? {};
  const rows = [
    ["Year", record.manufacturingYear ?? record.year],
    ["Type", record.carType],
    ["Fuel", record.fuelType],
    ["Drive", engine.drivetrain],
    ["Power", engine.horsepower ? `${engine.horsepower} hp` : ""],
  ].filter((row) => row[1] !== "" && row[1] != null);
  const image = record.images?.[0]?.url;
  const safeImage = /^https?:\/\//.test(image ?? "") ? image : "";
  return `<article class="plate">
    <header class="plate-head">
      <h2>${esc(record.model)}</h2>
      <p>${esc(record.make)} ${esc(record.modelCode ?? "")}</p>
    </header>
    <div class="plate-body">
      ${safeImage ? `<img src="${esc(safeImage)}" alt="${esc(`${record.make} ${record.model}`)}" width="640" height="360">` : ""}
      <dl class="specs">${rows
        .map(([label, value]) => `<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`)
        .join("")}</dl>
      <p class="price">${hkd(vehicle.price_cents)}</p>
      ${href ? `<a class="button" href="${esc(href)}">${esc(action)}</a>` : ""}
    </div>
  </article>`;
}

export function choiceList(name, items, selected) {
  return `<div class="stack">${items
    .map((item) => {
      const checked = String(item.value) === String(selected) ? " checked" : "";
      return `<label class="swatch"><input type="radio" name="${esc(name)}" value="${esc(item.value)}"${checked} required> ${esc(item.label)}</label>`;
    })
    .join("")}</div>`;
}

export { options };
