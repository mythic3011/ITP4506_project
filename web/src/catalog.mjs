import fs from "node:fs";
import path from "node:path";
import * as acorn from "acorn";
import { parse as parseHtml } from "parse5";
import { keyLike, walk } from "./walk.mjs";

function filesUnder(dir, suffix, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) filesUnder(full, suffix, out);
    else if (entry.name.endsWith(suffix)) out.push(full);
  }
  return out;
}

function textOf(node) {
  if (!node) return "";
  if (node.nodeName === "#text") return node.value ?? "";
  return (node.childNodes ?? []).map(textOf).join("");
}

function attr(node, name) {
  return node.attrs?.find((item) => item.name === name)?.value;
}

function elements(node, tag, out = []) {
  if (node.tagName === tag) out.push(node);
  for (const child of node.childNodes ?? []) elements(child, tag, out);
  return out;
}

function plain(node) {
  return textOf(node).replace(/\s+/g, " ").trim();
}

function landingCopy(htmlFiles) {
  const hits = htmlFiles.filter((file) => {
    const text = fs.readFileSync(file, "utf8");
    return text.includes('class="hero"') && text.includes('id="vehicles"') && text.includes('id="offers"');
  });
  if (hits.length !== 1) throw new Error(`buy landing was not found, found ${hits.length}`);
  const document = parseHtml(fs.readFileSync(hits[0], "utf8"));
  const sections = elements(document, "section");
  const hero = sections.find((node) =>
    (attr(node, "class") ?? "").split(/\s+/).includes("hero"),
  );
  const vehicles = sections.find((node) => attr(node, "id") === "vehicles");
  const offers = sections.find((node) => attr(node, "id") === "offers");
  if (!hero || !vehicles || !offers) throw new Error("buy landing sections were not found");
  const copy = {
    heroTitle: plain(elements(hero, "h1")[0]),
    heroLede: plain(elements(hero, "p")[0]),
    heroCta: plain(elements(hero, "a")[0]),
    vehiclesTitle: plain(elements(vehicles, "h2")[0]),
    offersTitle: plain(elements(offers, "h2")[0]),
    offersLede: plain(elements(offers, "p")[0]),
    orderLabel: plain(elements(offers, "a")[0]),
  };
  for (const [name, value] of Object.entries(copy)) {
    if (!value) throw new Error(`landing ${name} was not found`);
  }
  return copy;
}

function oneFile(paths, needle) {
  const hits = paths.filter((file) => fs.readFileSync(file, "utf8").includes(needle));
  if (hits.length !== 1) {
    throw new Error(`expected one file containing ${needle}, found ${hits.length}`);
  }
  return hits[0];
}

function fileWithSelect(paths, id) {
  const hits = paths.filter((file) => {
    const doc = parseHtml(fs.readFileSync(file, "utf8"));
    return elements(doc, "select").some((node) => attr(node, "id") === id);
  });
  if (hits.length !== 1) {
    throw new Error(`expected one select #${id}, found ${hits.length}`);
  }
  return hits[0];
}

function sameOptions(paths, id) {
  const lists = paths.map((file) =>
    selectOptions(fs.readFileSync(file, "utf8"), id).map((option) => `${option.value}\t${option.label}`),
  );
  const first = lists[0]?.join("\n");
  if (!first || lists.some((list) => list.join("\n") !== first)) {
    throw new Error(`select #${id} does not agree across files`);
  }
  return fs.readFileSync(paths[0], "utf8");
}

function selectOptions(html, id) {
  const doc = parseHtml(html);
  const select = elements(doc, "select").find((node) => attr(node, "id") === id);
  if (!select) throw new Error(`select #${id} was not found`);
  return elements(select, "option")
    .map((node) => {
      const data = {};
      for (const item of node.attrs ?? []) {
        if (item.name.startsWith("data-")) data[item.name.slice(5)] = item.value;
      }
      return {
        value: attr(node, "value") ?? "",
        label: textOf(node).replace(/\s+/g, " ").trim(),
        data,
      };
    })
    .filter((option) => option.value && option.value !== "none");
}

function radios(html, name) {
  const doc = parseHtml(html);
  return elements(doc, "input")
    .filter((node) => attr(node, "type") === "radio" && attr(node, "name") === name)
    .map((node) => attr(node, "value"))
    .filter(Boolean);
}

function statusLabels(source) {
  const ast = acorn.parse(source, { ecmaVersion: "latest" });
  let object = null;
  let fallback = null;
  walk(ast, (node) => {
    if (
      node.type === "VariableDeclarator" &&
      node.id?.name === "statusText" &&
      node.init?.type === "ObjectExpression"
    ) {
      object = node.init;
    }
    if (node.type !== "LogicalExpression" || node.operator !== "||") return;
    if (node.right?.type !== "Literal" || typeof node.right.value !== "string") return;
    walk(node.left, (inner) => {
      if (inner.type === "MemberExpression" && inner.object?.name === "statusText") {
        fallback = node.right.value;
      }
    });
  });
  if (!object) throw new Error("statusText map was not found");
  const labels = [];
  for (const prop of object.properties) {
    if (prop.value?.type === "Literal" && typeof prop.value.value === "string") {
      labels.push(prop.value.value);
    }
  }
  if (!fallback) throw new Error("policy status fallback was not found");
  return { labels: [...new Set(labels)], fallback };
}

function loadCatalogUncached(protoRoot, layout) {
  const jsonDir = path.join(protoRoot, "resources", "json");
  const users = JSON.parse(fs.readFileSync(path.join(jsonDir, "user.json"), "utf8"));
  const vehicles = JSON.parse(fs.readFileSync(path.join(jsonDir, "vehicles.json"), "utf8"));
  const insurance = JSON.parse(fs.readFileSync(path.join(jsonDir, "Insurance.json"), "utf8"));
  const discounts = JSON.parse(fs.readFileSync(path.join(jsonDir, "discounts.json"), "utf8"));
  const inquiries = JSON.parse(fs.readFileSync(path.join(jsonDir, "inquiries.json"), "utf8"));
  if (!Array.isArray(users) || !users.length) throw new Error("user seed is empty");
  if (!Array.isArray(vehicles) || !vehicles.length) throw new Error("vehicle seed is empty");

  const userKeys = users[0];
  const idKey = keyLike(userKeys, /^id$/i);
  const emailKey = keyLike(userKeys, /^email$/i);
  const passwordKey = keyLike(userKeys, /^password$/i);
  const roleKey = keyLike(userKeys, /^role$/i);
  const statusKey = keyLike(userKeys, /^status$/i);
  const vehicleKeys = vehicles[0];
  const vehicleId = keyLike(vehicleKeys, /^id$/i);
  const priceKey = keyLike(vehicleKeys, /^price$/i);

  const quoteKey = Object.keys(insurance).find((key) => Array.isArray(insurance[key]));
  if (!quoteKey) throw new Error("insurance quotes were not found");
  const quoteRows = insurance[quoteKey];
  const quoteSample = quoteRows[0];
  const brandKey = keyLike(quoteSample, /brand/i);
  const ageKey = keyLike(quoteSample, /age/i);
  const experienceKey = keyLike(quoteSample, /experience/i);
  const typeKey = keyLike(quoteSample, /type/i);
  const premiumKey = keyLike(quoteSample, /premium/i);

  const discountKey = Object.keys(discounts).find((key) => Array.isArray(discounts[key]));
  if (!discountKey) throw new Error("discount codes were not found");
  const inquiryKey = Object.keys(inquiries).find((key) => Array.isArray(inquiries[key]));

  const htmlFiles = [
    ...fs
      .readdirSync(protoRoot)
      .filter((name) => name.endsWith(".html"))
      .map((name) => path.join(protoRoot, name)),
    ...filesUnder(path.join(protoRoot, "page"), ".html"),
  ];
  const checkout = fs.readFileSync(oneFile(htmlFiles, 'id="financingMethod"'), "utf8");
  const register = fs.readFileSync(oneFile(htmlFiles, 'name="passwordRepeat"'), "utf8");
  const orderFiles = htmlFiles.filter((file) =>
    /\/Sales\/order\.html$/.test(file.split(path.sep).join("/")),
  );
  if (!orderFiles.length) throw new Error("order status pages were not found");
  const orders = sameOptions(orderFiles, "statusFilter");
  const claims = fs.readFileSync(fileWithSelect(htmlFiles, "claimStatus"), "utf8");
  const statusFile = oneFile(
    filesUnder(path.join(protoRoot, "page"), ".js"),
    "const statusText",
  );
  const policy = statusLabels(fs.readFileSync(statusFile, "utf8"));
  const licenseField = layout.branches.find((branch) => branch.split)?.split.field ?? null;

  const orderStatuses = selectOptions(orders, "statusFilter")
    .map((option) => option.label || option.value)
    .filter((label) => !/^all\b/i.test(label));
  if (!orderStatuses.length) throw new Error("order statuses were not found");

  return {
    users: users.map((user) => {
      const profile = { ...user };
      delete profile[passwordKey];
      const branch = layout.branches.find((item) => item["role"] === user[roleKey]);
      const desk =
        branch?.split && licenseField ? String(user[licenseField] ?? "").trim() : "";
      return {
        id: user[idKey],
        email: String(user[emailKey]),
        password: String(user[passwordKey]),
        role: user[roleKey],
        status: String(user[statusKey]),
        deskKey: desk,
        profile,
      };
    }),
    vehicles: vehicles.map((vehicle) => ({
      id: vehicle[vehicleId],
      priceCents: Math.round(Number(vehicle[priceKey]) * 100),
      record: vehicle,
    })),
    quotes: quoteRows,
    discounts: discounts[discountKey],
    inquiries: inquiryKey ? inquiries[inquiryKey] : [],
    financing: selectOptions(checkout, "financingMethod"),
    payments: selectOptions(checkout, "paymentMethod"),
    conditions: selectOptions(checkout, "tradeInCondition"),
    salutations: radios(register, "salutation"),
    registerRoles: radios(register, "role"),
    orderStatuses,
    claimStatuses: selectOptions(claims, "claimStatus").map(
      (option) => option.label || option.value,
    ),
    policyStatuses: policy.labels,
    policyFallback: policy.fallback,
    licenseField,
    quoteKeys: { brandKey, ageKey, experienceKey, typeKey, premiumKey },
    landing: landingCopy(htmlFiles),
  };
}

const catalogCache = new Map();

export function loadCatalog(protoRoot, layout) {
  const key = path.resolve(protoRoot);
  const hit = catalogCache.get(key);
  if (hit) return hit;
  const catalog = loadCatalogUncached(protoRoot, layout);
  catalogCache.set(key, catalog);
  return catalog;
}

export function quoteView(catalog) {
  const keys = catalog.quoteKeys;
  return catalog.quotes.map((row) => ({
    raw: row,
    brand: row[keys.brandKey],
    age: Number(row[keys.ageKey]),
    experience: row[keys.experienceKey],
    type: row[keys.typeKey],
    premium: Number(row[keys.premiumKey]),
  }));
}
