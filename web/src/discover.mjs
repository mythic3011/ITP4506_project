import fs from "node:fs";
import path from "node:path";
import * as acorn from "acorn";
import { walk } from "./walk.mjs";

function read(file) {
  return fs.readFileSync(file, "utf8");
}

function walkFiles(dir, suffix) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full, suffix));
    else if (entry.name.endsWith(suffix)) out.push(full);
  }
  return out;
}

function findRedirect(source) {
  const ast = acorn.parse(source, { ecmaVersion: "latest", sourceType: "module" });
  let fn = null;
  walk(ast, (node) => {
    if (fn) return;
    const decl =
      node.type === "FunctionDeclaration"
        ? node
        : node.type === "ExportNamedDeclaration"
          ? node.declaration
          : null;
    if (decl?.type === "FunctionDeclaration" && decl.id?.name === "redirectUser") {
      fn = decl;
    }
  });
  if (!fn) throw new Error("redirectUser was not found");
  let throws = false;
  walk(fn.body, (node) => {
    if (node.type === "ThrowStatement") throws = true;
  });
  if (!throws) throw new Error("redirectUser does not fail on an unknown role");

  const branches = [];
  const visitIf = (node) => {
    if (!node || node.type !== "IfStatement") return;
    const test = node.test;
    if (
      test?.type !== "BinaryExpression" ||
      test.operator !== "===" ||
      test.left?.type !== "MemberExpression" ||
      test.left.property?.name !== "role" ||
      test.right?.type !== "Literal"
    ) {
      throw new Error("redirectUser has a branch that is not a role check");
    }
    let split = null;
    walk(node.consequent, (inner) => {
      if (inner.type !== "ConditionalExpression") return;
      if (inner.test?.type !== "MemberExpression" || inner.test.property?.type !== "Identifier") {
        return;
      }
      if (inner.consequent?.type !== "Literal" || inner.alternate?.type !== "Literal") return;
      split = {
        field: inner.test.property.name,
        licensedPath: inner.consequent.value,
        unlicensedPath: inner.alternate.value,
      };
    });
    branches.push({ role: test.right.value, split });
    if (node.alternate?.type === "IfStatement") visitIf(node.alternate);
  };
  const first = fn.body.body.find((stmt) => stmt.type === "IfStatement");
  if (!first) throw new Error("redirectUser has no branches");
  visitIf(first);
  if (!branches.length) throw new Error("redirectUser produced no branches");
  return branches;
}

function htmlFiles(dir) {
  return walkFiles(dir, ".html").map((file) => file.split(path.sep).join("/"));
}

export function capabilities(files) {
  const has = (re) => files.some((file) => re.test(file));
  return {
    showroom: has(/\/Sales\/ViewVehicles\.html$/),
    inventory: has(/inventory-management\.html$/),
    checkout: has(/\/Sales\/Checkout\.html$/),
    wishlist: has(/\/Wishlist\.html$/),
    testDrive: has(/\/TestDrive\.html$/),
    salesOrders: has(/viewOrderRecord\.html$/) || has(/\/Sales\/order\.html$/),
    manageSalesOrders: has(/\/Sales\/order\.html$/),
    discounts: has(/DiscountCode/),
    cover: has(/\/Insurance\/estimate\.html$/),
    policies: has(/\/Insurance\/(?:ordersIndex|checkOrder|orderDetail)\.html$/),
    managePolicies: has(/\/Insurance\/editOrder\.html$/),
    claims: has(/claimDetail\.html$/) || has(/\/claim\.html$/),
    accounts: has(/userAccountManagement\.html$/),
    statistics: has(/statistics\.html$/),
  };
}

export function homeFor(caps) {
  if (caps.accounts) return "/accounts";
  if (caps.managePolicies) return "/policies";
  if (caps.inventory) return "/inventory";
  if (caps.showroom) return "/showroom";
  if (caps.statistics) return "/statistics";
  throw new Error("No desk for this account");
}

const layoutCache = new Map();

export function openRoles(layout, roles) {
  return roles.filter((role) => {
    const branch = layout.branches.find(
      (item) => String(item["role"]).toLowerCase() === String(role).toLowerCase(),
    );
    return Boolean(branch && !branch.split);
  });
}

export function registrationRole(layout, roles, value) {
  const posted = String(value ?? "").toLowerCase();
  const match = openRoles(layout, roles).find((role) => role.toLowerCase() === posted);
  if (!match) return null;
  const branch = layout.branches.find(
    (item) => String(item["role"]).toLowerCase() === posted,
  );
  return branch ? branch["role"] : null;
}

export function loadLayout(protoRoot) {
  const key = path.resolve(protoRoot);
  const hit = layoutCache.get(key);
  if (hit) return hit;
  const layout = readLayout(protoRoot);
  layoutCache.set(key, layout);
  return layout;
}

function readLayout(protoRoot) {
  const pageRoot = path.join(protoRoot, "page");
  const authFile = walkFiles(pageRoot, ".js").find((file) =>
    read(file).includes("function redirectUser"),
  );
  if (!authFile) throw new Error("redirectUser source was not found");
  const branches = findRedirect(read(authFile));
  for (const branch of branches) {
    const roleDir = path.join(pageRoot, branch.role);
    if (!fs.statSync(roleDir, { throwIfNoEntry: false })?.isDirectory()) {
      throw new Error(`redirect role has no page directory: ${branch.role}`);
    }
  }
  return { protoRoot, pageRoot, authFile, branches };
}

export function scopeFor(layout, user) {
  const branch = layout.branches.find((item) => item["role"] === user["role"]);
  if (!branch) return null;
  const roleDir = path.join(layout.pageRoot, branch.role);
  if (!branch.split) return htmlFiles(roleDir);
  const rel = String(user.desk_key ?? "").trim()
    ? branch.split.licensedPath
    : branch.split.unlicensedPath;
  const desk = String(rel).split("/")[0];
  return htmlFiles(path.join(roleDir, desk));
}

export function accountCaps(layout, user) {
  const files = scopeFor(layout, user);
  if (!files) return null;
  return capabilities(files);
}
