import fs from "node:fs";
import path from "node:path";
import * as acorn from "acorn";
import { walk } from "./walk.mjs";

function method(ast, name) {
  let found = null;
  walk(ast, (node) => {
    if (
      node.type === "MethodDefinition" &&
      node.key?.name === name &&
      node.value?.type === "FunctionExpression"
    ) {
      found = node.value;
    }
  });
  if (!found) throw new Error(`trade-in method ${name} was not found`);
  return found;
}

function numberValue(node) {
  if (node?.type === "Literal" && typeof node.value === "number") return node.value;
  if (
    node?.type === "UnaryExpression" &&
    node.operator === "-" &&
    node.argument?.type === "Literal" &&
    typeof node.argument.value === "number"
  ) {
    return -node.argument.value;
  }
  return null;
}

function declaredNumber(fn, name) {
  let found = null;
  walk(fn, (node) => {
    if (node.type === "VariableDeclarator" && node.id?.name === name) {
      const value = numberValue(node.init);
      if (value != null) found = value;
    }
  });
  if (found == null) throw new Error(`trade-in schedule missing ${name}`);
  return found;
}

function objectNamed(fn, name) {
  let found = null;
  walk(fn, (node) => {
    if (
      node.type === "VariableDeclarator" &&
      node.id?.name === name &&
      node.init?.type === "ObjectExpression"
    ) {
      found = node.init;
    }
  });
  if (!found) throw new Error(`trade-in map ${name} was not found`);
  const out = {};
  for (const prop of found.properties) {
    const key =
      prop.key.type === "Identifier" ? prop.key.name : String(prop.key.value);
    const value = numberValue(prop.value);
    if (value == null) throw new Error(`trade-in map ${name} has a non-numeric entry`);
    out[key.toLowerCase()] = value;
  }
  return out;
}

function fallbackKey(fn) {
  let key = null;
  walk(fn, (node) => {
    if (
      node.type === "LogicalExpression" &&
      node.operator === "||" &&
      node.right?.type === "MemberExpression" &&
      node.right.property?.type === "Identifier"
    ) {
      key = node.right.property.name;
    }
  });
  if (!key) throw new Error("trade-in fallback key was not found");
  return key.toLowerCase();
}

function mileageFloor(fn) {
  let found = null;
  walk(fn, (node) => {
    if (
      node.type === "CallExpression" &&
      node.callee?.property?.name === "max" &&
      numberValue(node.arguments[1]) != null
    ) {
      found = numberValue(node.arguments[1]);
    }
  });
  if (typeof found !== "number") throw new Error("mileage floor was not found");
  return found;
}

function loadTradeInUncached(protoRoot) {
  const file = findService(path.join(protoRoot, "page"));
  if (!file) throw new Error("TradeInCalculatorService was not found");
  const ast = acorn.parse(fs.readFileSync(file, "utf8"), {
    ecmaVersion: "latest",
    sourceType: "module",
  });
  const baseFn = method(ast, "getBaseValue");
  const mileageFn = method(ast, "calculateMileageAdjustment");
  const conditionFn = method(ast, "getConditionMultiplier");
  const marketFn = method(ast, "getMarketAdjustment");
  return {
    baseValue: declaredNumber(baseFn, "baseValue"),
    annualDepreciation: declaredNumber(baseFn, "annualDepreciation"),
    averageAnnualMileage: declaredNumber(mileageFn, "averageAnnualMileage"),
    mileageRate: declaredNumber(mileageFn, "mileageRate"),
    mileageFloor: mileageFloor(mileageFn),
    condition: objectNamed(conditionFn, "multipliers"),
    conditionFallback: fallbackKey(conditionFn),
    market: objectNamed(marketFn, "marketMultipliers"),
    marketFallback: fallbackKey(marketFn),
  };
}

const tradeCache = new Map();

export function loadTradeIn(protoRoot) {
  const key = path.resolve(protoRoot);
  const hit = tradeCache.get(key);
  if (hit) return hit;
  const schedule = loadTradeInUncached(protoRoot);
  tradeCache.set(key, schedule);
  return schedule;
}

function findService(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const hit = findService(full);
      if (hit) return hit;
    } else if (entry.name.endsWith(".js")) {
      const text = fs.readFileSync(full, "utf8");
      if (text.includes("class TradeInCalculatorService")) return full;
    }
  }
  return null;
}

export function tradeInValue(schedule, vehicle, nowYear) {
  const year = Number(vehicle.year);
  const mileage = Number(vehicle.mileage);
  if (!Number.isInteger(year) || year > nowYear || year < nowYear - 80) {
    throw new Error("Trade-in year is out of range");
  }
  if (!Number.isFinite(mileage) || mileage < 0 || mileage > 2_000_000) {
    throw new Error("Trade-in mileage is out of range");
  }
  const age = nowYear - year;
  const base = schedule.baseValue * (1 - schedule.annualDepreciation) ** age;
  const adjustment = Math.max(
    (mileage - schedule.averageAnnualMileage) * schedule.mileageRate,
    schedule.mileageFloor,
  );
  const condition =
    schedule.condition[String(vehicle.condition).toLowerCase()] ??
    schedule.condition[schedule.conditionFallback];
  const market =
    schedule.market[String(vehicle.make).toLowerCase()] ??
    schedule.market[schedule.marketFallback];
  if (condition == null || market == null) {
    throw new Error("trade-in schedule is incomplete");
  }
  const value = Math.round((base + adjustment) * condition * market * 100) / 100;
  if (!Number.isFinite(value) || value < 0) throw new Error("Trade-in value is not valid");
  return value;
}
