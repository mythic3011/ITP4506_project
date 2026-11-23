import fs from "node:fs";
import path from "node:path";
import * as acorn from "acorn";
import { parse as parseHtml } from "parse5";
import { sliceFunction, walk } from "./walk.mjs";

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

function findSelect(root, id) {
  return elements(root, "select").find((node) => attr(node, "id") === id);
}

function optionsOf(select) {
  return elements(select, "option")
    .map((node) => ({
      value: attr(node, "value") ?? "",
      label: textOf(node).replace(/\s+/g, " ").trim(),
    }))
    .filter((option) => option.value);
}

function objectLiteral(node) {
  if (node?.type !== "ObjectExpression") return null;
  const out = {};
  for (const prop of node.properties) {
    if (prop.type !== "Property") continue;
    const key =
      prop.key.type === "Identifier"
        ? prop.key.name
        : prop.key.type === "Literal"
          ? String(prop.key.value)
          : null;
    if (key == null || prop.value.type !== "Literal" || typeof prop.value.value !== "number") {
      throw new Error("price map has a non-numeric entry");
    }
    out[key] = prop.value.value;
  }
  return out;
}

function paymentFactors(fn) {
  let switchNode = null;
  walk(fn, (node) => {
    if (node.type === "SwitchStatement") switchNode = node;
  });
  if (!switchNode) throw new Error("payment switch was not found");
  const factors = new Map();
  for (const item of switchNode.cases) {
    if (!item.test) continue;
    if (item.test.type !== "Literal") {
      throw new Error("payment switch has a non-literal case");
    }
    let factor = 1;
    walk(item.consequent, (node) => {
      if (
        node.type === "BinaryExpression" &&
        node.operator === "*" &&
        node.right?.type === "Literal" &&
        typeof node.right.value === "number"
      ) {
        factor = node.right.value;
      }
    });
    factors.set(String(item.test.value), factor);
  }
  if (!factors.size) throw new Error("payment switch is empty");
  return factors;
}

function returningCompare(fn, operator) {
  let found = null;
  walk(fn, (node) => {
    if (found != null || node.type !== "IfStatement") return;
    let returns = false;
    walk(node.consequent, (inner) => {
      if (inner.type === "ReturnStatement") returns = true;
    });
    if (!returns) return;
    walk(node.test, (inner) => {
      if (
        inner.type === "BinaryExpression" &&
        inner.operator === operator &&
        inner.right?.type === "Literal" &&
        typeof inner.right.value === "number"
      ) {
        found = inner.right.value;
      }
    });
  });
  if (found == null) throw new Error(`missing returning ${operator} literal`);
  return found;
}

function literalCompare(fn, operator) {
  let found = null;
  walk(fn, (node) => {
    if (
      node.type === "BinaryExpression" &&
      node.operator === operator &&
      node.right?.type === "Literal" &&
      typeof node.right.value === "number"
    ) {
      found = node.right.value;
    }
  });
  if (found == null) throw new Error(`missing ${operator} literal in price formula`);
  return found;
}

function perDriverAmount(fn) {
  let amount = null;
  let fieldId = null;
  walk(fn, (node) => {
    if (node.type !== "BinaryExpression" || node.operator !== "*") return;
    const member = node.left?.type === "MemberExpression" ? node.left : null;
    const call = member?.object?.type === "CallExpression" ? member.object : null;
    if (call?.callee?.property?.name !== "getElementById") return;
    if (call.arguments[0]?.type !== "Literal" || node.right?.type !== "Literal") return;
    fieldId = String(call.arguments[0].value);
    amount = node.right.value;
  });
  if (amount == null || !fieldId) throw new Error("driver surcharge was not found");
  return { amount, fieldId };
}

function dateOffset(source) {
  const ast = acorn.parse(sliceAround(source, "initializeForm"), {
    ecmaVersion: "latest",
  });
  let offset = null;
  walk(ast, (node) => {
    if (node.type !== "CallExpression" || node.callee?.property?.name !== "setDate") return;
    const arg = node.arguments[0];
    if (arg?.type === "BinaryExpression" && arg.right?.type === "Literal") {
      offset = arg.right.value;
    }
  });
  if (typeof offset !== "number") throw new Error("effective-date offset was not found");
  return offset;
}

function sliceAround(source, name) {
  if (!source.includes(`function ${name}`)) {
    throw new Error(`missing function ${name}`);
  }
  return sliceFunction(source, name);
}

function loadQuoteRulesUncached(protoRoot) {
  const estimate = walkHtml(path.join(protoRoot, "page")).find((file) =>
    fs.readFileSync(file, "utf8").includes("function calculateBasePrice"),
  );
  if (!estimate) throw new Error("estimate formula was not found");
  const html = fs.readFileSync(estimate, "utf8");
  const names = [
    "calculateBasePrice",
    "applyAgeMultiplier",
    "applyExperienceMultiplier",
  ];
  const sources = names.map((name) => sliceFunction(html, name));
  for (const source of sources) {
    if (/document|localStorage|fetch|window|\$/.test(source)) {
      throw new Error("price function is not pure");
    }
  }
  const factory = new Function(
    "insuranceData",
    `${sources.join("\n")}; return { calculateBasePrice, applyAgeMultiplier, applyExperienceMultiplier };`,
  );
  const update = acorn.parse(sliceFunction(html, "updatePrice"), {
    ecmaVersion: "latest",
  });
  const ageFn = acorn.parse(sources[1], { ecmaVersion: "latest" });
  const document = parseHtml(html);
  const driver = perDriverAmount(update);
  const driverInput = elements(document, "input").find(
    (node) => attr(node, "id") === driver.fieldId,
  );
  if (!driverInput) throw new Error(`driver field #${driver.fieldId} was not found`);
  const experience = findSelect(document, "drivingExperience");
  const payment = findSelect(document, "paymentMethod");
  if (!experience || !payment) throw new Error("estimate selects were not found");
  const minAge = returningCompare(update, "<");
  const ageInput = elements(document, "input").find((node) => attr(node, "id") === "driverAge");
  if (ageInput && Number(attr(ageInput, "min")) !== minAge) {
    throw new Error("driver age minimum does not match the formula");
  }
  return {
    factory,
    factors: paymentFactors(update),
    perDriver: driver.amount,
    driverMin: Number(attr(driverInput, "min")),
    driverMax: Number(attr(driverInput, "max")),
    minAge,
    tolerance: literalCompare(acorn.parse(sources[0], { ecmaVersion: "latest" }), "<="),
    youngAge: literalCompare(ageFn, "<"),
    seniorAge: literalCompare(ageFn, ">"),
    dateOffset: dateOffset(html),
    experiences: optionsOf(experience),
    payments: optionsOf(payment),
  };
}

const quoteCache = new Map();

export function loadQuoteRules(protoRoot) {
  const key = path.resolve(protoRoot);
  const hit = quoteCache.get(key);
  if (hit) return hit;
  const rules = loadQuoteRulesUncached(protoRoot);
  quoteCache.set(key, rules);
  return rules;
}

function walkHtml(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkHtml(full));
    else if (entry.name.endsWith(".html")) out.push(full);
  }
  return out;
}

export function reservePrice(rules, quotes, input) {
  const source = quotes.map((row) => row.raw ?? row);
  const view = quotes[0]?.raw ? quotes : source;
  const fns = rules.factory({ carInsuranceQuotes: source });
  const age = Number(input.age);
  const drivers = Number(input.drivers);
  if (!Number.isInteger(age) || age < rules.minAge) {
    throw new Error(`Driver age has to be ${rules.minAge} or older`);
  }
  if (
    !Number.isInteger(drivers) ||
    drivers < rules.driverMin ||
    drivers > rules.driverMax
  ) {
    throw new Error(
      `Insured drivers must be from ${rules.driverMin} to ${rules.driverMax}`,
    );
  }
  const factor = rules.factors.get(input.paymentMethod);
  if (factor == null) throw new Error("That payment method is not in the price formula");
  const same = view.filter(
    (row) => row.brand === input.brand && row.type === input.type,
  );
  let basis = "average for that cover type";
  if (
    same.some(
      (row) =>
        row.experience === input.experience &&
        Math.abs(row.age - age) <= rules.tolerance,
    )
  ) {
    basis = "exact quote";
  } else if (same.length) {
    basis = "closest age for that car and cover";
  }
  const base = fns.calculateBasePrice(age, input.experience, input.type, input.brand);
  if (!Number.isFinite(base)) throw new Error("No reserve price for that cover");
  const aged = fns.applyAgeMultiplier(age, base);
  const experienced = fns.applyExperienceMultiplier(input.experience, aged);
  if (!Number.isFinite(experienced)) {
    throw new Error("That driving experience is not in the price formula");
  }
  const scaled = experienced * factor;
  const driverCharge = drivers * rules.perDriver;
  const amount = scaled + driverCharge;
  if (!Number.isFinite(amount)) throw new Error("Reserve price could not be calculated");
  const round = (value) => Math.round(value * 100) / 100;
  return {
    amount: round(amount),
    basis,
    steps: [
      { label: "After the quote table", amount: round(base) },
      { label: "After age", amount: round(aged) },
      { label: "After experience", amount: round(experienced) },
      { label: "After payment", amount: round(scaled) },
      { label: "Extra drivers", amount: round(driverCharge) },
    ],
  };
}
