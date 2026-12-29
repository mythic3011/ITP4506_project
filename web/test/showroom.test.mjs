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

function ask(app, method, target, { jar = {}, json, raw, cookie: rawCookie, form } = {}) {
  const payload = raw ?? (form ? form.toString() : json ? JSON.stringify(json) : "");
  const req = Readable.from(payload ? [payload] : []);
  req.method = method;
  req.url = target;
  req.headers = {};
  const cookie = rawCookie ?? cookieHeader(jar);
  if (cookie) req.headers.cookie = cookie;
  if (json) {
    req.headers["content-type"] = "application/json";
    req.headers["x-csrf"] = json.csrf ?? jar.csrf ?? "";
  }
  if (form) req.headers["content-type"] = "application/x-www-form-urlencoded";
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
    return { status, body, jar: next, json, headers };
  });
}

test("showroom filters return the matching catalog types", async () => {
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
    const expectedIds = {
      Sedan: [1, 4, 8, 10],
      SUV: [2, 3, 7, 9],
      Truck: [6],
      Roadster: [5],
    };
    assert.deepEqual(new Set(room.json.types), new Set(Object.keys(expectedIds)));
    for (const [type, ids] of Object.entries(expectedIds)) {
      const filtered = await ask(app, "GET", `/api/showroom?${new URLSearchParams({ type })}`, { jar: signed.jar });
      assert.equal(filtered.status, 200);
      assert.equal(filtered.json.type, type);
      assert.deepEqual(filtered.json.cars.map((item) => item.id).sort((a, b) => a - b), ids);
      assert.ok(filtered.json.cars.every((item) => item.carType === type));
    }
  } finally {
    await app.close();
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});
