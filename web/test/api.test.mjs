import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import test from "node:test";
import { loadConfig } from "../src/config.mjs";
import { loadLayout, accountCaps } from "../src/discover.mjs";
import { loadCatalog } from "../src/catalog.mjs";
import { statusBlocksSignIn } from "../src/auth.mjs";
import { createApp } from "../src/server.mjs";

function cookieHeader(jar) {
  return Object.keys(jar)
    .map((key) => `${key}=${encodeURIComponent(jar[key])}`)
    .join("; ");
}

function takeCookies(jar, setCookies) {
  const next = { ...jar };
  const list = Array.isArray(setCookies) ? setCookies : setCookies ? [setCookies] : [];
  for (const item of list) {
    const pair = String(item).split(";")[0];
    const eq = pair.indexOf("=");
    const name = pair.slice(0, eq);
    const value = pair.slice(eq + 1);
    if (value) next[name] = decodeURIComponent(value);
    else delete next[name];
  }
  return next;
}

function ask(app, method, target, { jar = {}, json } = {}) {
  const payload = json ? JSON.stringify(json) : "";
  const req = Readable.from(json ? [payload] : []);
  req.method = method;
  req.url = target;
  req.headers = {};
  const cookie = cookieHeader(jar);
  if (cookie) req.headers.cookie = cookie;
  if (json) {
    req.headers["content-type"] = "application/json";
    req.headers["x-csrf"] = json.csrf ?? jar.csrf ?? "";
  }
  const headers = {};
  let status = 200;
  let body = "";
  const res = {
    setHeader(name, value) {
      headers[name.toLowerCase()] = value;
    },
    writeHead(code, extra) {
      status = code;
      Object.assign(headers, extra ?? {});
    },
    end(chunk) {
      body += chunk ?? "";
    },
  };
  return app.handle(req, res).then(() => {
    const next = takeCookies(jar, headers["set-cookie"]);
    const type = String(headers["content-type"] ?? headers["Content-Type"] ?? "");
    const json = type.includes("json") && body ? JSON.parse(body) : {};
    return { status, body, jar: next, json };
  });
}

test("json desk signs in and lists the showroom", async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "legend-api-"));
  const protoRoot = loadConfig({ port: 1 }).protoRoot;
  const layout = loadLayout(protoRoot);
  const catalog = loadCatalog(protoRoot, layout);
  const customer = catalog.users.find((user) => {
    if (statusBlocksSignIn(user.status)) return false;
    const caps = accountCaps(layout, { role: user.role, desk_key: user.deskKey });
    return caps?.showroom && !caps.accounts;
  });
  assert.ok(customer);
  const app = await createApp({ dataDir, port: 1, protoRoot });
  try {
  const boot = await ask(app, "GET", "/api/bootstrap");
  assert.equal(boot.status, 200);
  assert.equal(boot.json.landing.heroTitle, catalog.landing.heroTitle);
  assert.ok(boot.json.csrf);
  assert.ok(boot.json.cars.length);
  assert.equal(boot.json.user, null);
  const blocked = await ask(app, "GET", "/api/showroom", { jar: boot.jar });
  assert.equal(blocked.status, 401);
  const signed = await ask(app, "POST", "/api/session", {
    jar: boot.jar,
    json: { csrf: boot.json.csrf, email: customer.email, password: customer.password },
  });
  assert.equal(signed.status, 200);
  assert.ok(signed.jar.sid);
  assert.equal(signed.json.user.email, customer.email);
  assert.equal(signed.json.user.password, undefined);
  const room = await ask(app, "GET", "/api/showroom", { jar: signed.jar });
  assert.equal(room.status, 200);
  assert.ok(room.json.cars.some((car) => car.model === catalog.vehicles[0].record.model));
  const html = await ask(app, "GET", "/", { jar: signed.jar });
  assert.equal(html.status, 200);
  assert.match(html.body, /<h1>/);
  } finally {
    await app.close();
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});

test("an email alone cannot replace a password or open a staff desk", async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "legend-api-"));
  const protoRoot = loadConfig({ port: 1 }).protoRoot;
  const app = await createApp({ dataDir, port: 1, protoRoot });
  try {
    const { catalog, layout } = app;
    const customer = catalog.users.find((user) => {
      if (statusBlocksSignIn(user.status)) return false;
      const caps = accountCaps(layout, { role: user.role, desk_key: user.deskKey });
      return caps?.showroom && !caps.accounts;
    });
    assert.ok(customer);
    const boot = await ask(app, "GET", "/api/bootstrap");
    const staff = layout.branches.find((branch) => branch.split);
    assert.ok(staff);
    assert.ok(
      !boot.json.registerRoles.some(
        (role) => role.toLowerCase() === String(staff["role"]).toLowerCase(),
      ),
    );
    const forgot = await ask(app, "POST", "/api/forgot", {
      jar: boot.jar,
      json: {
        csrf: boot.json.csrf,
        email: customer.email,
        password: "replacement-password",
        passwordRepeat: "replacement-password",
      },
    });
    assert.equal(forgot.status, 403);
    const signed = await ask(app, "POST", "/api/session", {
      jar: boot.jar,
      json: { csrf: boot.json.csrf, email: customer.email, password: customer.password },
    });
    assert.equal(signed.status, 200);
    const created = await ask(app, "POST", "/api/register", {
      jar: boot.jar,
      json: {
        csrf: boot.json.csrf,
        salutation: catalog.salutations[0],
        role: staff["role"],
        firstName: "Ada",
        lastName: "Lovelace",
        email: "ada-not-staff@example.com",
        mobile: "12345678",
        password: "long-enough-secret",
        passwordRepeat: "long-enough-secret",
        consent: "yes",
      },
    });
    assert.equal(created.status, 400);
  } finally {
    await app.close();
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});
