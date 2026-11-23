import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { loadConfig } from "../src/config.mjs";
import { loadLayout, accountCaps } from "../src/discover.mjs";
import { loadCatalog, quoteView } from "../src/catalog.mjs";
import { loadQuoteRules, reservePrice } from "../src/quote.mjs";
import { loadTradeIn, tradeInValue } from "../src/tradein.mjs";
import { discountCents } from "../src/pricing.mjs";
import { statusBlocksSignIn } from "../src/auth.mjs";
import { createApp } from "../src/server.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const webRoot = path.resolve(here, "..");

function cookieHeader(jar) {
  return Object.keys(jar)
    .map((key) => `${key}=${encodeURIComponent(jar[key])}`)
    .join("; ");
}

function takeCookies(jar, setCookies) {
  const next = { ...jar };
  for (const item of setCookies) {
    if (!item) continue;
    const pair = item.split(";")[0];
    const eq = pair.indexOf("=");
    const name = pair.slice(0, eq);
    const value = pair.slice(eq + 1);
    if (value) next[name] = decodeURIComponent(value);
    else delete next[name];
  }
  return next;
}

function ask(app, method, target, { jar = {}, form } = {}) {
  const payload = form ? new URLSearchParams(form).toString() : "";
  const req = Readable.from(form ? [payload] : []);
  req.method = method;
  req.url = target;
  req.headers = {};
  const cookie = cookieHeader(jar);
  if (cookie) req.headers.cookie = cookie;
  if (form) req.headers["content-type"] = "application/x-www-form-urlencoded";
  const headers = {};
  let status = 200;
  let body = "";
  const res = {
    headersSent: false,
    setHeader(name, value) {
      headers[name.toLowerCase()] = value;
    },
    writeHead(code) {
      status = code;
      this.headersSent = true;
    },
    end(chunk) {
      body = chunk == null ? "" : String(chunk);
    },
  };
  return app.handle(req, res).then(() => {
    const raw = headers["set-cookie"] ?? [];
    const list = Array.isArray(raw) ? raw : [raw];
    return { status, body, jar: takeCookies(jar, list) };
  });
}


test("redirect roles match page directories", () => {
  const layout = loadLayout(loadConfig({ port: 1 }).protoRoot);
  assert.ok(layout.branches.length > 0);
  for (const branch of layout.branches) {
    assert.equal(
      fs.statSync(path.join(layout.pageRoot, branch["role"])).isDirectory(),
      true,
    );
  }
});

test("trade-in at age zero uses the published multipliers", () => {
  const schedule = loadTradeIn(loadConfig({ port: 1 }).protoRoot);
  const year = new Date().getFullYear();
  const value = tradeInValue(
    schedule,
    {
      year,
      mileage: schedule.averageAnnualMileage,
      condition: "excellent",
      make: "LMC",
    },
    year,
  );
  const expected =
    Math.round(
      schedule.baseValue * schedule.condition.excellent * schedule.market.lmc * 100,
    ) / 100;
  assert.equal(value, expected);
});

test("trade-in rejects a future year and a negative mileage", () => {
  const schedule = loadTradeIn(loadConfig({ port: 1 }).protoRoot);
  const year = new Date().getFullYear();
  assert.throws(
    () =>
      tradeInValue(
        schedule,
        { year: year + 1, mileage: 0, condition: "excellent", make: "LMC" },
        year,
      ),
    /out of range/,
  );
  assert.throws(
    () =>
      tradeInValue(
        schedule,
        { year, mileage: -1, condition: "excellent", make: "LMC" },
        year,
      ),
    /out of range/,
  );
});

test("reserve price matches an exact quote", () => {
  const root = loadConfig({ port: 1 }).protoRoot;
  const rules = loadQuoteRules(root);
  const view = quoteView(loadCatalog(root, loadLayout(root)));
  const row = view.find(
    (item) =>
      item.age >= rules.minAge &&
      rules.experiences.some((option) => option.value === item.experience),
  );
  assert.ok(row);
  const priced = reservePrice(rules, view, {
    brand: row.brand,
    type: row.type,
    age: row.age,
    experience: row.experience,
    paymentMethod: rules.payments[0].value,
    drivers: rules.driverMin,
  });
  assert.equal(priced.basis, "exact quote");
  assert.equal(Number.isFinite(priced.amount), true);
});

test("an expired discount is rejected", () => {
  const today = new Date().toISOString().slice(0, 10);
  const root = loadConfig({ port: 1 }).protoRoot;
  const catalog = loadCatalog(root, loadLayout(root));
  const expired = catalog.discounts.find(
    (code) =>
      String(code.status).toLowerCase() === "active" &&
      code.expiration_date &&
      code.expiration_date < today,
  );
  assert.ok(expired);
  assert.throws(() => discountCents(expired, 100000, today), /expired/);
});

test("auth source does not hardcode roles", () => {
  const result = spawnSync(process.execPath, ["scripts/check-auth.mjs"], {
    cwd: webRoot,
    encoding: "utf8",
  });
  assert.equal(result.status, 0, result.stderr);
});

test("sign-in, inactive rejection, and desk gate", async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "legend-desk-"));
  const protoRoot = loadConfig({ port: 1 }).protoRoot;
  const layout = loadLayout(protoRoot);
  const catalog = loadCatalog(protoRoot, layout);
  const customer = catalog.users.find((user) => {
    if (statusBlocksSignIn(user.status)) return false;
    const caps = accountCaps(layout, { role: user.role, desk_key: user.deskKey });
    return caps?.showroom && !caps.accounts;
  });
  const inactive = catalog.users.find((user) => statusBlocksSignIn(user.status));
  assert.ok(customer);
  assert.ok(inactive);
  const app = await createApp({ dataDir, port: 1, protoRoot });
  try {
    const home = await ask(app, "GET", "/");
    assert.equal(home.status, 200);
    assert.ok(home.jar.csrf);
    assert.match(home.body, new RegExp(catalog.landing.heroTitle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
    assert.match(home.body, new RegExp(catalog.vehicles[0].record.model.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
    assert.doesNotMatch(home.body, /What Our Customers Say/);
    assert.doesNotMatch(home.body, /Offer Ends In/);
    const sticker = await ask(app, "GET", `/vehicles/${catalog.vehicles[0].id}`);
    assert.equal(sticker.status, 200);
    assert.match(sticker.body, new RegExp(catalog.landing.orderLabel));
    const denied = await ask(app, "POST", "/session", {
      jar: home.jar,
      form: { csrf: home.jar.csrf, email: inactive.email, password: inactive.password },
    });
    assert.equal(denied.status, 200);
    assert.match(denied.body, /inactive/i);
    assert.equal(denied.jar.sid, undefined);
    const signed = await ask(app, "POST", "/session", {
      jar: home.jar,
      form: { csrf: home.jar.csrf, email: customer.email, password: customer.password },
    });
    assert.equal(signed.status, 303);
    assert.ok(signed.jar.sid);
    const blocked = await ask(app, "GET", "/accounts", { jar: signed.jar });
    assert.equal(blocked.status, 403);
    const showroom = await ask(app, "GET", "/showroom", { jar: signed.jar });
    assert.equal(showroom.status, 200);
  } finally {
    await app.close();
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});
