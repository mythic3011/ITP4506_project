import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { timingSafeEqual } from "node:crypto";
import { loadConfig } from "./config.mjs";
import { loadLayout, accountCaps, homeFor, openRoles, registrationRole } from "./discover.mjs";
import { loadCatalog, quoteView } from "./catalog.mjs";
import { loadQuoteRules, reservePrice } from "./quote.mjs";
import { loadTradeIn, tradeInValue } from "./tradein.mjs";
import { openDatabase, migrate, seed, parseJson, asJson, counts, insertUser, replacePassword } from "./db.mjs";
import {
  hashPassword,
  verifyPassword,
  newSession,
  statusBlocksSignIn,
  readCookie,
  sessionCookie,
  clearCookie,
} from "./auth.mjs";
import { discountCents, upgradesOf } from "./pricing.mjs";
import {
  page,
  field,
  hidden,
  specPlate,
  options,
  esc,
  hkd,
} from "./html.mjs";
import { handleJson, readJson } from "./json-api.mjs";
import { openClient } from "./client-host.mjs";

const MAX_AGE = 60 * 60 * 24 * 7;
const here = path.dirname(fileURLToPath(import.meta.url));

export const routeTable = [
  { method: "GET", path: "/", auth: false },
  { method: "GET", path: "/sign-in", auth: false },
  { method: "GET", path: "/register", auth: false },
  { method: "POST", path: "/register", auth: false },
  { method: "POST", path: "/session", auth: false },
  { method: "GET", path: "/forgot", auth: false },
  { method: "POST", path: "/forgot", auth: false },
  { method: "GET", path: "/healthz", auth: false },
  { method: "GET", path: "/site.css", auth: false },
  { method: "POST", path: "/logout", auth: "session" },
  { method: "GET", path: "/profile", auth: "session" },
  { method: "POST", path: "/profile", auth: "session" },
  { method: "GET", path: "/showroom", cap: "showroom" },
  { method: "GET", path: "/vehicles/:id", auth: false },
  { method: "POST", path: "/wishlist", cap: "wishlist" },
  { method: "GET", path: "/wishlist", cap: "wishlist" },
  { method: "POST", path: "/test-drives", cap: "testDrive" },
  { method: "GET", path: "/checkout", cap: "checkout" },
  { method: "POST", path: "/orders", cap: "checkout" },
  { method: "GET", path: "/orders", cap: ["salesOrders", "manageSalesOrders"] },
  { method: "POST", path: "/orders/:id", cap: "manageSalesOrders" },
  { method: "GET", path: "/cover", cap: "cover" },
  { method: "POST", path: "/cover", cap: "cover" },
  { method: "POST", path: "/policies", cap: ["cover", "showroom"] },
  { method: "GET", path: "/policies", cap: ["policies", "managePolicies"] },
  { method: "POST", path: "/policies/:id", cap: "managePolicies" },
  { method: "POST", path: "/claims", cap: "claims" },
  { method: "POST", path: "/claims/:id", cap: "managePolicies" },
  { method: "GET", path: "/inventory", cap: "inventory" },
  { method: "POST", path: "/inventory/:id", cap: "inventory" },
  { method: "GET", path: "/discounts", cap: "discounts" },
  { method: "POST", path: "/discounts", cap: "discounts" },
  { method: "GET", path: "/accounts", cap: "accounts" },
  { method: "POST", path: "/accounts/:id", cap: "accounts" },
  { method: "GET", path: "/statistics", cap: "statistics" },
];

function pattern(pathname) {
  const names = [];
  const source = pathname
    .split("/")
    .map((part) => {
      if (part.startsWith(":")) {
        names.push(part.slice(1));
        return "([^/]+)";
      }
      return part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    })
    .join("/");
  return { re: new RegExp(`^${source}$`), names };
}

const compiled = routeTable.map((route) => ({ ...route, ...pattern(route.path) }));

function sameToken(left, right) {
  const a = Buffer.from(String(left));
  const b = Buffer.from(String(right));
  return a.length === b.length && timingSafeEqual(a, b);
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

function addDays(isoDay, days) {
  const date = new Date(`${today()}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function view(ctx, result) {
  return page({
    title: result.title,
    user: ctx.user,
    token: ctx.token,
    body: result.body,
    notice: ctx.url.searchParams.get("notice") ?? "",
    error: result.error ?? ctx.url.searchParams.get("error") ?? "",
    arrive: result.arrive,
  });
}

function go(path, message, key = "notice") {
  const [pathname, search = ""] = path.split("?");
  const params = new URLSearchParams(search);
  if (message) params.set(key, message);
  const query = params.toString();
  return { location: query ? `${pathname}?${query}` : pathname };
}

function requestTarget(raw) {
  const text = String(raw ?? "/");
  const cut = text.indexOf("?");
  return {
    pathname: cut === -1 ? text : text.slice(0, cut),
    searchParams: new URLSearchParams(cut === -1 ? "" : text.slice(cut + 1)),
  };
}

function branchNamed(branches, value) {
  const wanted = String(value ?? "").toLowerCase();
  return branches.find((branch) => String(branch["role"]).toLowerCase() === wanted) ?? null;
}

function allowed(user, route) {
  if (route.auth === false) return true;
  if (!user?.caps && route.auth !== "session") return false;
  if (!user) return false;
  if (route.auth === "session") return true;
  const caps = Array.isArray(route.cap) ? route.cap : [route.cap];
  return caps.some((cap) => user.caps?.[cap]);
}

async function readForm(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 100_000) throw new Error("Form is too large");
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return new URLSearchParams(Buffer.concat(chunks).toString("utf8"));
}

function vehicleOf(row) {
  if (!row) return null;
  return { ...row, record: parseJson(row.record) };
}

function roleFor(layout, catalog, value) {
  return registrationRole(layout, catalog.registerRoles, value);
}

async function userByEmail(db, email) {
  return db
    .selectFrom("users")
    .selectAll()
    .where("email", "=", email)
    .executeTakeFirst();
}

export async function createApp(overrides = {}) {
  const config = loadConfig(overrides);
  const layout = loadLayout(config.protoRoot);
  const catalog = loadCatalog(config.protoRoot, layout);
  const rules = loadQuoteRules(config.protoRoot);
  const trade = loadTradeIn(config.protoRoot);
  const db = await openDatabase(config.dataDir);
  await migrate(db);
  await seed(db, catalog);
  const quotes = quoteView(catalog);

  async function currentUser(req) {
    const sid = readCookie(req.headers.cookie, "sid");
    if (!sid) return null;
    const now = new Date();
    await db.deleteFrom("sessions").where("expires_at", "<", now).execute();
    const row = await db
      .selectFrom("sessions")
      .innerJoin("users", "users.id", "sessions.user_id")
      .select([
        "users.id",
        "users.email",
        "users.role",
        "users.status",
        "users.desk_key",
        "users.profile",
      ])
      .where("sessions.id", "=", sid)
      .where("sessions.expires_at", ">=", now)
      .executeTakeFirst();
    if (!row) return null;
    const user = { ...row, profile: parseJson(row.profile) };
    user.caps = accountCaps(layout, user);
    if (!user.caps) return null;
    return user;
  }

  async function handle(req, res) {
    const url = requestTarget(req.url);
    const cookies = [];
    let token = readCookie(req.headers.cookie, "csrf");
    if (!token) {
      token = newSession().csrf;
      cookies.push(`csrf=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${MAX_AGE}`);
    }
    if (req.method === "GET" && url.pathname === "/site.css") {
      const css = fs.readFileSync(path.join(here, "../public/site.css"));
      if (cookies.length) res.setHeader("Set-Cookie", cookies);
      res.writeHead(200, { "Content-Type": "text/css; charset=utf-8" });
      res.end(css);
      return;
    }
    if (req.method === "GET" && url.pathname === "/healthz") {
      res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("ok");
      return;
    }
    if (url.pathname === "/api" || url.pathname.startsWith("/api/")) {
      if (req.method !== "GET" && req.method !== "POST") {
        sendJson(res, 405, { error: "Method not allowed" }, cookies);
        return;
      }
      let payload = {};
      if (req.method === "POST") {
        payload = await readJson(req);
        const sent = req.headers["x-csrf"] || payload.csrf;
        if (!sameToken(String(sent ?? ""), token)) {
          sendJson(res, 403, { error: "The form token did not match" }, cookies);
          return;
        }
      }
      const apiUser = await currentUser(req);
      const result = await handleJson(
        { db, layout, catalog, rules, trade, quotes },
        {
          method: req.method,
          pathname: url.pathname,
          searchParams: url.searchParams,
          user: apiUser,
          token,
          body: payload,
        },
      );
      if (result.cookies) cookies.push(...result.cookies);
      sendJson(res, result.status ?? 200, result.data, cookies);
      return;
    }
    const found = compiled.find(
      (route) => route.method === req.method && route.re.test(url.pathname),
    );
    const user = await currentUser(req);
    const ctx = { db, layout, catalog, rules, trade, quotes, user, token, url };
    if (!found) {
      send(res, { status: 404, html: view(ctx, { title: "Not found", body: "<h1>That page is not on the desk</h1>" }) }, cookies);
      return;
    }
    if (!allowed(user, found)) {
      const status = user ? 403 : 303;
      if (!user) {
        send(res, { location: "/sign-in" }, cookies);
        return;
      }
      send(res, { status, html: view(ctx, { title: "Not allowed", body: "<h1>This desk is not open for this account</h1>" }) }, cookies);
      return;
    }
    const params = {};
    const match = found.re.exec(url.pathname);
    found.names.forEach((name, index) => {
      params[name] = decodeURIComponent(match[index + 1]);
    });
    let body = null;
    if (req.method === "POST") {
      body = await readForm(req);
      if (!sameToken(body.get("csrf"), token)) {
        send(res, { status: 403, html: view(ctx, { title: "Not allowed", body: "<h1>The form token did not match</h1>" }) }, cookies);
        return;
      }
    }
    const result = await dispatch(ctx, found.path, params, body);
    if (result.cookies) cookies.push(...result.cookies);
    if (result.location) {
      send(res, result, cookies);
      return;
    }
    send(res, { status: result.status ?? 200, html: view(ctx, result) }, cookies);
  }

  async function dispatch(ctx, pathname, params, body) {
    if (pathname === "/") return landing(ctx);
    if (pathname === "/sign-in") return signInForm(ctx);
    if (pathname === "/register" && !body) return registerForm(ctx);
    if (pathname === "/register") return register(ctx, body);
    if (pathname === "/session") return signIn(ctx, body);
    if (pathname === "/forgot" && !body) return forgotForm(ctx);
    if (pathname === "/forgot") return forgot(ctx, body);
    if (pathname === "/logout") return signOut(ctx);
    if (pathname === "/profile" && !body) return profileForm(ctx);
    if (pathname === "/profile") return saveProfile(ctx, body);
    if (pathname === "/showroom") return showroom(ctx);
    if (pathname === "/vehicles/:id") return vehicle(ctx, params.id);
    if (pathname === "/wishlist" && body) return toggleWish(ctx, body);
    if (pathname === "/wishlist") return wishlist(ctx);
    if (pathname === "/test-drives") return bookDrive(ctx, body);
    if (pathname === "/checkout" && !body) return checkoutForm(ctx);
    if (pathname === "/orders" && body) return placeOrder(ctx, body);
    if (pathname === "/orders") return orders(ctx);
    if (pathname === "/orders/:id") return setOrderStatus(ctx, params.id, body);
    if (pathname === "/cover" && !body) return coverForm(ctx, null);
    if (pathname === "/cover") return quoteCover(ctx, body);
    if (pathname === "/policies" && body) return bindPolicy(ctx, body);
    if (pathname === "/policies") return policies(ctx);
    if (pathname === "/policies/:id") return setPolicyStatus(ctx, params.id, body);
    if (pathname === "/claims" && body) return openClaim(ctx, body);
    if (pathname === "/claims/:id") return setClaimStatus(ctx, params.id, body);
    if (pathname === "/inventory" && !body) return inventory(ctx);
    if (pathname === "/inventory/:id") return saveVehicle(ctx, params.id, body);
    if (pathname === "/discounts" && !body) return discounts(ctx);
    if (pathname === "/discounts") return addDiscount(ctx, body);
    if (pathname === "/accounts") return accounts(ctx);
    if (pathname === "/accounts/:id") return saveAccount(ctx, params.id, body);
    if (pathname === "/statistics") return statistics(ctx);
    return { title: "Not found", status: 404, body: "<h1>That page is not on the desk</h1>" };
  }

  function signInForm(ctx) {
    if (ctx.user) return go(homeFor(ctx.user.caps));
    return {
      title: "Sign in",
      body: `<h1>The sticker is the record</h1>
        <p class="lede">Sign in to order a Legend Motor car or to open the desk you were given.</p>
        <form class="form" method="post" action="/session">
          ${hidden(ctx.token)}
          ${field("Email", `<input name="email" type="email" autocomplete="username" required>`)}
          ${field("Password", `<input name="password" type="password" autocomplete="current-password" required>`)}
          <button type="submit">Sign in</button>
        </form>
        <p><a href="/register">Create an account</a> · <a href="/forgot">Replace a password</a></p>`,
    };
  }

  function discountOpen(record, today) {
    if (String(record.status ?? "").toLowerCase() !== "active") return false;
    if (record.expiration_date && String(record.expiration_date) < today) return false;
    return record.discount_type === "percentage" || record.discount_type === "fixed_amount";
  }

  function offerText(record) {
    if (record.discount_type === "percentage") return `${record.value}%`;
    return hkd(Math.round(Number(record.value) * 100));
  }

  async function landing(ctx) {
    const copy = ctx.catalog.landing;
    const rows = (
      await ctx.db.selectFrom("vehicles").selectAll().where("listed", "=", true).execute()
    ).map(vehicleOf);
    const today = new Date().toISOString().slice(0, 10);
    const codes = (await ctx.db.selectFrom("discounts").selectAll().execute())
      .map((row) => ({ code: row.code, record: parseJson(row.record) }))
      .filter((row) => discountOpen(row.record, today));
    const offers = codes.length
      ? `<ul>${codes
          .map((row) => {
            const note =
              typeof row.record.description === "string" ? `${row.record.description} · ` : "";
            const until = row.record.expiration_date
              ? ` · until ${row.record.expiration_date}`
              : "";
            return `<li><strong>${esc(row.code)}</strong> ${esc(note)}${esc(offerText(row.record))}${esc(until)}</li>`;
          })
          .join("")}</ul>`
      : `<p>No discount code is open today. The cars stay at the sticker price.</p>`;
    const financing = ctx.catalog.financing
      .map((item) => `<li>${esc(item.label || item.value)}</li>`)
      .join("");
    return {
      title: copy.heroTitle,
      arrive: true,
      body: `<section class="bleed hero-band">
          <h1>${esc(copy.heroTitle)}</h1>
          <p class="lede">${esc(copy.heroLede)}</p>
          <p class="row-actions"><a class="button" href="#offers">${esc(copy.heroCta)}</a> <a class="button secondary" href="#cars">${esc(copy.orderLabel)}</a></p>
        </section>
        <section id="cars">
          <h2>${esc(copy.vehiclesTitle)}</h2>
          <div class="stack">${rows.map((row) => specPlate(row, `/vehicles/${row.id}`, copy.orderLabel)).join("") || "<p>No car is listed.</p>"}</div>
        </section>
        <section id="offers" class="bleed offer-band">
          <h2>${esc(copy.offersTitle)}</h2>
          <p>${esc(copy.offersLede)}</p>
          ${offers}
          ${financing ? `<ul>${financing}</ul>` : ""}
          <p><a class="button" href="#cars">${esc(copy.orderLabel)}</a></p>
        </section>`,
    };
  }

  function registerForm(ctx) {
    const license = ctx.catalog.licenseField
      ? field(
          ctx.catalog.licenseField.replace(/([A-Z])/g, " $1").trim(),
          `<input name="deskKey" autocomplete="off">`,
        )
      : "";
    return {
      title: "Create an account",
      body: `<h1>Create an account</h1>
        <form class="form" method="post" action="/register">
          ${hidden(ctx.token)}
          ${field("Salutation", `<select name="salutation" required>${options(ctx.catalog.salutations)}</select>`)}
          ${field("Role", `<select name="role" required>${options(openRoles(ctx.layout, ctx.catalog.registerRoles))}</select>`)}
          ${field("First name", `<input name="firstName" required>`)}
          ${field("Last name", `<input name="lastName" required>`)}
          ${field("Email", `<input name="email" type="email" autocomplete="username" required>`)}
          ${field("Mobile", `<input name="mobile" type="tel" required>`)}
          ${license}
          ${field("Password", `<input name="password" type="password" autocomplete="new-password" minlength="8" required>`, "At least 8 characters")}
          ${field("Repeat password", `<input name="passwordRepeat" type="password" autocomplete="new-password" required>`)}
          <label class="swatch"><input type="checkbox" name="consent" value="yes" required> Consent</label>
          <button type="submit">Create account</button>
        </form>`,
    };
  }

  async function register(ctx, body) {
    const role = roleFor(ctx.layout, ctx.catalog, body.get("role"));
    const salutation = body.get("salutation");
    if (!role || !ctx.catalog.salutations.includes(salutation)) {
      return { ...registerForm(ctx), error: "Choose a salutation and a role from the list" };
    }
    const password = body.get("password") ?? "";
    if (password.length < 8 || password !== body.get("passwordRepeat")) {
      return { ...registerForm(ctx), error: "Password must be at least 8 characters and match" };
    }
    const email = String(body.get("email") ?? "").trim();
    if (!email.includes("@") || !body.get("firstName") || !body.get("lastName") || !body.get("mobile")) {
      return { ...registerForm(ctx), error: "Name, email, and mobile are required" };
    }
    if (await userByEmail(ctx.db, email)) {
      return { ...registerForm(ctx), error: "That email is already on the desk" };
    }
    const branch = branchNamed(ctx.layout.branches, role);
    const profile = {
      salutation,
      firstName: body.get("firstName"),
      lastName: body.get("lastName"),
      mobile: body.get("mobile"),
      email,
      role,
    };
    if (branch?.split && ctx.catalog.licenseField) {
      profile[ctx.catalog.licenseField] = body.get("deskKey") ?? "";
    }
    const status = ctx.catalog.users.find((user) => !statusBlocksSignIn(user.status))?.status;
    if (!status) throw new Error("no sign-in status is published");
    if (body.get("consent") !== "yes") {
      return { ...registerForm(ctx), error: "Consent is required" };
    }
    await insertUser(ctx.db, {
      email,
      password_hash: await hashPassword(password),
      role,
      status,
      desk_key: branch?.split ? String(body.get("deskKey") ?? "").trim() : "",
      profile: asJson(profile),
    });
    return go("/sign-in", "Account created. Sign in.");
  }

  async function signIn(ctx, body) {
    const user = await userByEmail(ctx.db, String(body.get("email") ?? "").trim());
    if (!user || !(await verifyPassword(body.get("password") ?? "", user.password_hash))) {
      return { ...signInForm(ctx), error: "Email or password is wrong" };
    }
    if (statusBlocksSignIn(user.status)) {
      return { ...signInForm(ctx), error: `This account is ${user.status}` };
    }
    user.profile = parseJson(user.profile);
    user.caps = accountCaps(ctx.layout, user);
    if (!user.caps) return { ...signInForm(ctx), error: "This account has no desk" };
    const session = newSession();
    const expires = new Date(Date.now() + MAX_AGE * 1000);
    await ctx.db
      .insertInto("sessions")
      .values({ id: session.id, user_id: user.id, csrf: session.csrf, expires_at: expires })
      .execute();
    return {
      ...go(homeFor(user.caps)),
      cookies: [sessionCookie(session.id, MAX_AGE)],
    };
  }

  function forgotForm() {
    return {
      title: "Replace a password",
      body: `<h1>Replace a password</h1>
        <p class="lede">Sign in, then change the password from your profile. An email alone cannot replace a password.</p>
        <p><a href="/sign-in">Sign in</a></p>`,
    };
  }

  async function forgot(ctx) {
    return { ...forgotForm(), error: "Sign in to replace a password" };
  }

  async function signOut(ctx) {
    if (ctx.user) {
      await ctx.db.deleteFrom("sessions").where("user_id", "=", ctx.user.id).execute();
    }
    return { location: "/", cookies: [clearCookie()] };
  }

  function profileForm(ctx) {
    const profile = ctx.user.profile ?? {};
    const skip = new Set(["password", "orders", "id", "role", "status", "email"]);
    const inputs = Object.entries(profile)
      .filter(([key, value]) => !skip.has(key) && (typeof value === "string" || value == null))
      .map(([key, value]) =>
        field(
          key.replace(/([A-Z])/g, " $1").replace(/^./, (ch) => ch.toUpperCase()),
          `<input name="${esc(key)}" value="${esc(value ?? "")}">`,
        ),
      )
      .join("");
    return {
      title: "Profile",
      body: `<h1>Profile</h1><p>${esc(ctx.user.email)}</p>
        <form class="form" method="post" action="/profile">${hidden(ctx.token)}${inputs}
          ${field("Current password", `<input name="currentPassword" type="password" autocomplete="current-password">`)}
          ${field("New password", `<input name="newPassword" type="password" autocomplete="new-password" minlength="8">`, "Leave blank to keep the current password")}
          ${field("Repeat password", `<input name="passwordRepeat" type="password" autocomplete="new-password">`)}
          <button type="submit">Save profile</button></form>`,
    };
  }

  async function saveProfile(ctx, body) {
    const profile = { ...(ctx.user.profile ?? {}) };
    const skip = new Set(["password", "currentPassword", "newPassword", "passwordRepeat"]);
    for (const key of Object.keys(profile)) {
      if (skip.has(key) || !body.has(key) || typeof profile[key] === "object") continue;
      profile[key] = body.get(key);
    }
    const nextPassword = String(body.get("newPassword") ?? "").trim();
    const repeat = String(body.get("passwordRepeat") ?? "").trim();
    const current = String(body.get("currentPassword") ?? "");
    let replaced = false;
    if (nextPassword || repeat || current.trim()) {
      if (nextPassword.length < 8 || nextPassword !== repeat) {
        return { ...profileForm(ctx), error: "Password must be at least 8 characters and match" };
      }
      const row = await ctx.db
        .selectFrom("users")
        .select("password_hash")
        .where("id", "=", ctx.user.id)
        .executeTakeFirst();
      if (!row || !(await verifyPassword(current, row.password_hash))) {
        return { ...profileForm(ctx), error: "Current password is wrong" };
      }
      replaced = true;
    }
    await ctx.db
      .updateTable("users")
      .set({ profile: asJson(profile) })
      .where("id", "=", ctx.user.id)
      .execute();
    if (replaced) {
      await replacePassword(ctx.db, ctx.user.id, await hashPassword(nextPassword));
      return {
        ...go("/sign-in", "Password replaced. Sign in again."),
        cookies: [clearCookie()],
      };
    }
    return go("/profile", "Profile saved");
  }

  async function showroom(ctx) {
    let rows = (await ctx.db.selectFrom("vehicles").selectAll().where("listed", "=", true).execute()).map(vehicleOf);
    const type = ctx.url.searchParams.get("type") ?? "";
    const fuel = ctx.url.searchParams.get("fuel") ?? "";
    const types = [...new Set(rows.map((row) => row.record.carType).filter(Boolean))];
    const fuels = [...new Set(rows.map((row) => row.record.fuelType).filter(Boolean))];
    if (type) rows = rows.filter((row) => row.record.carType === type);
    if (fuel) rows = rows.filter((row) => row.record.fuelType === fuel);
    return {
      title: "Showroom",
      arrive: true,
      body: `<h1>The sticker is the record</h1>
        <p class="lede">Pick a car from the Legend Motor list. The plate carries the code, the paint, and the price.</p>
        <form class="filters" method="get" action="/showroom">
          ${field("Type", `<select name="type"><option value="">Any type</option>${options(types, type)}</select>`)}
          ${field("Fuel", `<select name="fuel"><option value="">Any fuel</option>${options(fuels, fuel)}</select>`)}
          <button type="submit">Filter</button>
        </form>
        <div class="stack">${rows.map((row) => specPlate(row, `/vehicles/${row.id}`)).join("") || "<p>No car matches that filter.</p>"}</div>`,
    };
  }

  async function vehicle(ctx, id) {
    const row = vehicleOf(
      await ctx.db.selectFrom("vehicles").selectAll().where("id", "=", Number(id)).executeTakeFirst(),
    );
    if (!row || (!row.listed && !ctx.user?.caps?.inventory)) {
      return { title: "Not found", status: 404, body: "<h1>That car is not on the list</h1>" };
    }
    const wished = ctx.user
      ? await ctx.db
          .selectFrom("wishlists")
          .selectAll()
          .where("user_id", "=", ctx.user.id)
          .where("vehicle_id", "=", row.id)
          .executeTakeFirst()
      : null;
    const colors = (row.record.availableColors ?? []).map((color) => ({
      value: color.name,
      label: color.name,
    }));
    const plans = row.record.insurancePlans ?? [];
    const upgrades = upgradesOf(row.record);
    const wish = ctx.user?.caps?.wishlist
      ? `<form method="post" action="/wishlist">${hidden(ctx.token)}<input type="hidden" name="vehicle" value="${row.id}"><button class="secondary" type="submit">${wished ? "Remove from wishlist" : "Save to wishlist"}</button></form>`
      : "";
    const order = ctx.user?.caps?.checkout
      ? `<a class="button" href="/checkout?vehicle=${row.id}">${esc(ctx.catalog.landing.orderLabel)}</a>`
      : ctx.user
        ? ""
        : `<a class="button" href="/sign-in">${esc(ctx.catalog.landing.orderLabel)}</a>`;
    const drive = ctx.user?.caps?.testDrive
      ? `<form class="form" method="post" action="/test-drives">${hidden(ctx.token)}<input type="hidden" name="vehicle" value="${row.id}">
          ${field("Name", `<input name="name" required>`)}
          ${field("Email", `<input name="email" type="email" required>`)}
          ${field("Phone", `<input name="phone" required>`)}
          ${field("Date", `<input name="date" type="date" required>`)}
          ${field("Time", `<input name="time" type="time" required>`)}
          <button type="submit">Book a test drive</button></form>`
      : "";
    const cover = plans.length && (ctx.user?.caps?.cover || ctx.user?.caps?.showroom)
      ? `<form class="form" method="post" action="/policies">${hidden(ctx.token)}<input type="hidden" name="vehicle" value="${row.id}">
          ${field("Plan on this sticker", `<select name="plan" required>${plans.map((plan, index) => `<option value="${index}">${esc(plan.planName)} · ${hkd(Math.round(plan.annualPremium * 100))} a year</option>`).join("")}</select>`)}
          <button type="submit">Bind this plan</button></form>`
      : "";
    return {
      title: row.record.model,
      body: `<div class="split"><div>${specPlate(row)}</div><div class="stack">${wish}${order}${drive}${cover}
        ${colors.length ? `<h2>Paints</h2><ul>${colors.map((color) => `<li>${esc(color.label)}</li>`).join("")}</ul>` : ""}
        ${upgrades.length ? `<h2>Upgrades</h2><ul>${upgrades.map((item) => `<li>${esc(item.name)} · ${hkd(item.cents)}</li>`).join("")}</ul>` : ""}
      </div></div>`,
    };
  }

  async function toggleWish(ctx, body) {
    const vehicleId = Number(body.get("vehicle"));
    const existing = await ctx.db
      .selectFrom("wishlists")
      .selectAll()
      .where("user_id", "=", ctx.user.id)
      .where("vehicle_id", "=", vehicleId)
      .executeTakeFirst();
    if (existing) {
      await ctx.db.deleteFrom("wishlists").where("user_id", "=", ctx.user.id).where("vehicle_id", "=", vehicleId).execute();
    } else {
      await ctx.db.insertInto("wishlists").values({ user_id: ctx.user.id, vehicle_id: vehicleId }).execute();
    }
    return go(`/vehicles/${vehicleId}`);
  }

  async function wishlist(ctx) {
    const rows = await ctx.db
      .selectFrom("wishlists")
      .innerJoin("vehicles", "vehicles.id", "wishlists.vehicle_id")
      .selectAll("vehicles")
      .where("wishlists.user_id", "=", ctx.user.id)
      .execute();
    return {
      title: "Wishlist",
      body: `<h1>Wishlist</h1><div class="stack">${rows.map((row) => specPlate(vehicleOf(row), `/vehicles/${row.id}`)).join("") || "<p>No saved cars.</p>"}</div>`,
    };
  }

  async function bookDrive(ctx, body) {
    const vehicleId = Number(body.get("vehicle"));
    if (!body.get("name") || !body.get("email") || !body.get("phone") || !body.get("date") || !body.get("time")) {
      return go(`/vehicles/${vehicleId}`, "Name, email, phone, date, and time are required", "error");
    }
    await ctx.db.insertInto("test_drives").values({
      user_id: ctx.user.id,
      vehicle_id: vehicleId,
      record: asJson({
        name: body.get("name"),
        email: body.get("email"),
        phone: body.get("phone"),
        date: body.get("date"),
        time: body.get("time"),
      }),
    }).execute();
    return go(`/vehicles/${vehicleId}`, "Test drive booked");
  }

  async function checkoutForm(ctx) {
    const row = vehicleOf(
      await ctx.db.selectFrom("vehicles").selectAll().where("id", "=", Number(ctx.url.searchParams.get("vehicle"))).where("listed", "=", true).executeTakeFirst(),
    );
    if (!row) return { title: "Not found", status: 404, body: "<h1>That car is not on the list</h1>" };
    const upgrades = upgradesOf(row.record);
    const colors = row.record.availableColors ?? [];
    return {
      title: "Order",
      body: `<h1>Order ${esc(row.record.model)}</h1>${specPlate(row)}
        <form class="form" method="post" action="/orders">
          ${hidden(ctx.token)}
          <input type="hidden" name="vehicle" value="${row.id}">
          ${field("Paint", `<select name="color" required>${colors.map((color) => `<option value="${esc(color.name)}">${esc(color.name)}</option>`).join("")}</select>`)}
          ${upgrades.length ? `<fieldset><legend>Upgrades</legend>${upgrades.map((item) => `<label class="swatch"><input type="checkbox" name="upgrade" value="${esc(`${item.group}:${item.name}`)}"> ${esc(item.name)} · ${hkd(item.cents)}</label>`).join("")}</fieldset>` : ""}
          ${field("Licence address", `<input name="licenseAddress" required>`)}
          ${field("Financing", `<select name="financing" required>${options(ctx.catalog.financing)}</select>`)}
          ${field("Payment", `<select name="payment" required>${options(ctx.catalog.payments)}</select>`)}
          ${field("Discount code", `<input name="discount" autocomplete="off">`)}
          <h2>Trade-in</h2>
          <p class="quiet">Leave this blank to skip. The figure comes from the desk schedule, not a market quote.</p>
          ${field("Make", `<input name="tradeMake">`)}
          ${field("Model", `<input name="tradeModel">`)}
          ${field("Year", `<input name="tradeYear" inputmode="numeric">`)}
          ${field("Mileage", `<input name="tradeMileage" inputmode="numeric">`)}
          ${field("Condition", `<select name="tradeCondition"><option value="">No trade-in</option>${options(ctx.catalog.conditions)}</select>`)}
          <button type="submit">Place order</button>
        </form>`,
    };
  }

  async function placeOrder(ctx, body) {
    const row = vehicleOf(
      await ctx.db.selectFrom("vehicles").selectAll().where("id", "=", Number(body.get("vehicle"))).where("listed", "=", true).executeTakeFirst(),
    );
    if (!row) return go("/showroom", "That car is not on the list", "error");
    const color = (row.record.availableColors ?? []).find((item) => item.name === body.get("color"));
    if (!color) return go(`/checkout?vehicle=${row.id}`, "Choose a paint from the sticker", "error");
    if (!body.get("licenseAddress") || !body.get("financing") || !body.get("payment")) {
      return go(`/checkout?vehicle=${row.id}`, "Address, financing, and payment are required", "error");
    }
    const catalogUpgrades = upgradesOf(row.record);
    const upgradeIndex = new Map(catalogUpgrades.map((u) => [`${u.group}:${u.name}`, u]));
    const chosen = [];
    for (const value of body.getAll("upgrade")) {
      const item = upgradeIndex.get(value);
      if (!item) return go(`/checkout?vehicle=${row.id}`, "An upgrade is not on this car", "error");
      chosen.push(item);
    }
    let trade = null;
    if (body.get("tradeCondition")) {
      trade = {
        make: body.get("tradeMake"),
        model: body.get("tradeModel"),
        year: Number(body.get("tradeYear")),
        mileage: Number(body.get("tradeMileage")),
        condition: body.get("tradeCondition"),
      };
      if (!trade.make || !trade.model || !Number.isFinite(trade.year) || !Number.isFinite(trade.mileage)) {
        return go(`/checkout?vehicle=${row.id}`, "Trade-in needs make, model, year, and mileage", "error");
      }
      if (!ctx.catalog.conditions.some((item) => item.value === trade.condition)) {
        return go(`/checkout?vehicle=${row.id}`, "Choose a trade-in condition from the list", "error");
      }
    }
    const upgradeCents = chosen.reduce((sum, item) => sum + item.cents, 0);
    const subtotal = row.price_cents + upgradeCents;
    let discount = 0;
    let discountCode = "";
    if (String(body.get("discount") ?? "").trim()) {
      discountCode = String(body.get("discount")).trim();
      const code = await ctx.db.selectFrom("discounts").selectAll().where("code", "=", discountCode).executeTakeFirst();
      if (!code) return go(`/checkout?vehicle=${row.id}`, "That discount code is not on the desk", "error");
      try {
        discount = discountCents(parseJson(code.record), subtotal, today());
      } catch (error) {
        return go(`/checkout?vehicle=${row.id}`, error.message, "error");
      }
    }
    let tradeCents = 0;
    if (trade) {
      try {
        tradeCents = Math.round(tradeInValue(ctx.trade, trade, new Date().getFullYear()) * 100);
      } catch (error) {
        return go(`/checkout?vehicle=${row.id}`, error.message, "error");
      }
    }
    const total = Math.max(0, subtotal - discount - tradeCents);
    const plan = ctx.catalog.financing.find((item) => item.value === body.get("financing"));
    const payment = ctx.catalog.payments.find((item) => item.value === body.get("payment"));
    if (!plan || !payment) return go(`/checkout?vehicle=${row.id}`, "Choose financing and payment from the list", "error");
    await ctx.db.insertInto("orders").values({
      user_id: ctx.user.id,
      vehicle_id: row.id,
      total_cents: total,
      status: ctx.catalog.orderStatuses[0],
      record: asJson({
        color: color.name,
        upgrades: chosen,
        licenseAddress: body.get("licenseAddress"),
        financing: plan.label,
        payment: payment.label,
        discountCode,
        discountCents: discount,
        tradeInCents: tradeCents,
      }),
    }).execute();
    return go("/orders", "Order placed");
  }

  async function orders(ctx) {
    let query = ctx.db.selectFrom("orders").innerJoin("vehicles", "vehicles.id", "orders.vehicle_id").select([
      "orders.id",
      "orders.total_cents",
      "orders.status",
      "orders.user_id",
      "orders.record",
      "vehicles.record as vehicle",
    ]);
    if (!ctx.user.caps.manageSalesOrders) query = query.where("orders.user_id", "=", ctx.user.id);
    const rows = await query.orderBy("orders.id", "desc").execute();
    const body = rows
      .map((row) => {
        const car = parseJson(row.vehicle);
        const control = ctx.user.caps.manageSalesOrders
          ? `<form method="post" action="/orders/${row.id}">${hidden(ctx.token)}<select name="status">${options(ctx.catalog.orderStatuses, row.status)}</select><button type="submit">Update</button></form>`
          : esc(row.status);
        return `<tr><td>${row.id}</td><td>${esc(car.make)} ${esc(car.model)}</td><td>${hkd(row.total_cents)}</td><td>${control}</td></tr>`;
      })
      .join("");
    return {
      title: "Orders",
      body: `<h1>Orders</h1><table class="table"><thead><tr><th>Order</th><th>Car</th><th>Amount due</th><th>Status</th></tr></thead><tbody>${body || `<tr><td colspan="4">No orders yet.</td></tr>`}</tbody></table>`,
    };
  }

  async function setOrderStatus(ctx, id, body) {
    const status = body.get("status");
    if (!ctx.catalog.orderStatuses.includes(status)) return go("/orders", "That status is not on the list", "error");
    await ctx.db.updateTable("orders").set({ status }).where("id", "=", Number(id)).execute();
    return go("/orders", "Order updated");
  }

  function coverForm(ctx, result) {
    const rows = quoteView(ctx.catalog);
    const brands = [...new Set(rows.map((row) => row.brand))];
    const types = [...new Set(rows.map((row) => row.type))];
    const summary = result
      ? `<p class="banner" role="status">Reserve price ${hkd(Math.round(result.amount * 100))} from ${esc(result.basis)}.</p>`
      : "";
    return {
      title: "Cover",
      body: `<h1>Cover</h1>
        <p class="lede">The reserve price is the estimate formula from the insurance desk. It is not a new tariff.</p>
        ${summary}
        <form class="form" method="post" action="/cover">
          ${hidden(ctx.token)}
          ${field("Car brand", `<select name="brand" required>${options(brands, result?.input.brand)}</select>`)}
          ${field("Cover type", `<select name="type" required>${options(types, result?.input.type)}</select>`)}
          ${field("Driver age", `<input name="age" type="number" min="${ctx.rules.minAge}" required value="${esc(result?.input.age ?? "")}">`)}
          ${field("Driving experience", `<select name="experience" required>${options(ctx.rules.experiences, result?.input.experience)}</select>`)}
          ${field("Payment", `<select name="payment" required>${options(ctx.rules.payments, result?.input.paymentMethod)}</select>`)}
          ${field("Insured drivers", `<input name="drivers" type="number" min="${ctx.rules.driverMin}" max="${ctx.rules.driverMax}" required value="${esc(result?.input.drivers ?? ctx.rules.driverMin)}">`)}
          ${field("Effective date", `<input name="effective" type="date" min="${esc(addDays(today(), ctx.rules.dateOffset))}" required>`)}
          <button type="submit">Calculate reserve price</button>
          ${result ? `<button class="secondary" type="submit" formaction="/policies">Bind this cover</button>` : ""}
        </form>`,
    };
  }

  function coverInput(ctx, body) {
    return {
      brand: body.get("brand"),
      type: body.get("type"),
      age: body.get("age"),
      experience: body.get("experience"),
      paymentMethod: body.get("payment"),
      drivers: body.get("drivers"),
      effective: body.get("effective"),
    };
  }

  async function quoteCover(ctx, body) {
    try {
      const input = coverInput(ctx, body);
      if (input.effective < addDays(today(), ctx.rules.dateOffset)) {
        throw new Error("The effective date is too soon");
      }
      const result = reservePrice(ctx.rules, ctx.quotes, input);
      return { ...coverForm(ctx, { ...result, input }), error: "" };
    } catch (error) {
      return { ...coverForm(ctx, null), error: error.message };
    }
  }

  async function bindPolicy(ctx, body) {
    if (body.get("vehicle")) {
      const row = vehicleOf(
        await ctx.db.selectFrom("vehicles").selectAll().where("id", "=", Number(body.get("vehicle"))).executeTakeFirst(),
      );
      const plan = row?.record.insurancePlans?.[Number(body.get("plan"))];
      if (!row || !plan) return go("/showroom", "That plan is not on the sticker", "error");
      await ctx.db.insertInto("policies").values({
        user_id: ctx.user.id,
        vehicle_id: row.id,
        annual_cents: Math.round(Number(plan.annualPremium) * 100),
        status: ctx.catalog.policyFallback,
        record: asJson({ planName: plan.planName, source: "sticker" }),
      }).execute();
      return go("/policies", "Plan bound");
    }
    let priced;
    const input = coverInput(ctx, body);
    try {
      if (input.effective < addDays(today(), ctx.rules.dateOffset)) {
        throw new Error("The effective date is too soon");
      }
      priced = reservePrice(ctx.rules, ctx.quotes, input);
    } catch (error) {
      return { ...coverForm(ctx, null), error: error.message };
    }
    await ctx.db.insertInto("policies").values({
      user_id: ctx.user.id,
      vehicle_id: null,
      annual_cents: Math.round(priced.amount * 100),
      status: ctx.catalog.policyFallback,
      record: asJson({ ...input, basis: priced.basis, source: "estimate" }),
    }).execute();
    return go("/policies", "Cover bound");
  }

  async function policies(ctx) {
    let query = ctx.db.selectFrom("policies").selectAll();
    if (!ctx.user.caps.managePolicies) query = query.where("user_id", "=", ctx.user.id);
    const rows = await query.orderBy("id", "desc").execute();
    const claims = await ctx.db.selectFrom("claims").selectAll().execute();
    const claimsByPolicy = new Map();
    for (const claim of claims) {
      const list = claimsByPolicy.get(claim.policy_id) ?? [];
      list.push(claim);
      claimsByPolicy.set(claim.policy_id, list);
    }
    const body = rows
      .map((row) => {
        const record = parseJson(row.record);
        const status = ctx.user.caps.managePolicies
          ? `<form method="post" action="/policies/${row.id}">${hidden(ctx.token)}<select name="status">${options(ctx.catalog.policyStatuses, row.status)}</select><button type="submit">Update</button></form>`
          : esc(row.status);
        const mine = claimsByPolicy.get(row.id) ?? [];
        const claimForm = ctx.user.caps.claims
          ? `<form method="post" action="/claims">${hidden(ctx.token)}<input type="hidden" name="policy" value="${row.id}">
              ${field("Incident date", `<input name="incident" type="date" required>`)}
              ${field("What happened", `<textarea name="description" required></textarea>`)}
              <button type="submit">Open a claim</button></form>`
          : "";
        return `<article class="plate"><div class="plate-body"><h2>Policy ${row.id}</h2><p>${esc(record.planName ?? record.brand ?? "Cover")} · ${hkd(row.annual_cents)}</p><p>${status}</p>${mine.map((claim) => `<p>Claim ${claim.id}: ${esc(claim.status)}</p>`).join("")}${claimForm}</div></article>`;
      })
      .join("");
    return { title: "Policies", body: `<h1>Policies</h1><div class="stack">${body || "<p>No policies yet.</p>"}</div>` };
  }

  async function setPolicyStatus(ctx, id, body) {
    const status = body.get("status");
    if (!ctx.catalog.policyStatuses.includes(status)) return go("/policies", "That status is not on the list", "error");
    await ctx.db.updateTable("policies").set({ status }).where("id", "=", Number(id)).execute();
    return go("/policies", "Policy updated");
  }

  async function openClaim(ctx, body) {
    const policy = await ctx.db.selectFrom("policies").selectAll().where("id", "=", Number(body.get("policy"))).executeTakeFirst();
    if (!policy || (policy.user_id !== ctx.user.id && !ctx.user.caps.managePolicies)) {
      return go("/policies", "That policy is not yours", "error");
    }
    if (!body.get("incident") || !body.get("description")) {
      return go("/policies", "A claim needs a date and a description", "error");
    }
    await ctx.db.insertInto("claims").values({
      policy_id: policy.id,
      user_id: ctx.user.id,
      status: ctx.catalog.claimStatuses[0],
      record: asJson({ incident: body.get("incident"), description: body.get("description") }),
    }).execute();
    return go("/policies", "Claim opened");
  }

  async function setClaimStatus(ctx, id, body) {
    const status = body.get("status");
    if (!ctx.catalog.claimStatuses.includes(status)) return go("/policies", "That status is not on the list", "error");
    await ctx.db.updateTable("claims").set({ status }).where("id", "=", Number(id)).execute();
    return go("/policies", "Claim updated");
  }

  async function inventory(ctx) {
    const rows = (await ctx.db.selectFrom("vehicles").selectAll().orderBy("id").execute()).map(vehicleOf);
    const drives = (await ctx.db.selectFrom("test_drives").selectAll().orderBy("id", "desc").execute()).map((row) => ({
      ...row,
      record: parseJson(row.record),
    }));
    const list = rows
      .map(
        (row) => `<form class="inline" method="post" action="/inventory/${row.id}">${hidden(ctx.token)}
          <strong>${esc(row.record.make)} ${esc(row.record.model)}</strong>
          ${field("Price in HKD", `<input name="price" inputmode="decimal" value="${esc(row.price_cents / 100)}" required>`)}
          <label class="swatch"><input type="checkbox" name="listed" value="yes" ${row.listed ? "checked" : ""}> Listed</label>
          <button type="submit">Save</button></form>`,
      )
      .join("");
    const bookings = drives
      .map((row) => `<li>${esc(row.record.name)} · car ${row.vehicle_id} · ${esc(row.record.date)} ${esc(row.record.time)}</li>`)
      .join("");
    const notes = ctx.catalog.inquiries
      .map((item) => `<li>${esc(item.subject)} · ${esc(item.status)}</li>`)
      .join("");
    return {
      title: "Inventory",
      body: `<h1>Inventory</h1><div class="stack">${list}</div><h2>Test drives</h2><ul>${bookings || "<li>No bookings.</li>"}</ul><h2>Messages</h2><ul>${notes || "<li>No messages.</li>"}</ul>`,
    };
  }

  async function saveVehicle(ctx, id, body) {
    const price = Number(body.get("price"));
    if (!Number.isFinite(price) || price < 0) return go("/inventory", "Price must be a number", "error");
    await ctx.db
      .updateTable("vehicles")
      .set({ price_cents: Math.round(price * 100), listed: body.get("listed") === "yes" })
      .where("id", "=", Number(id))
      .execute();
    return go("/inventory", "Car updated");
  }

  async function discounts(ctx) {
    const rows = (await ctx.db.selectFrom("discounts").selectAll().execute()).map((row) => ({
      ...row,
      record: parseJson(row.record),
    }));
    const types = [...new Set(rows.map((row) => row.record.discount_type))];
    const list = rows
      .map(
        (row) => `<tr><td>${esc(row.code)}</td><td>${esc(row.record.discount_type)}</td><td>${esc(row.record.value)}</td><td>${esc(row.record.expiration_date ?? "None")}</td><td>${esc(row.record.status)}</td></tr>`,
      )
      .join("");
    return {
      title: "Discount codes",
      body: `<h1>Discount codes</h1>
        <table class="table"><thead><tr><th>Code</th><th>Type</th><th>Value</th><th>Expires</th><th>Status</th></tr></thead><tbody>${list}</tbody></table>
        <form class="form" method="post" action="/discounts">${hidden(ctx.token)}
          ${field("Code", `<input name="code" required>`)}
          ${field("Type", `<select name="type" required>${options(types)}</select>`)}
          ${field("Value", `<input name="value" inputmode="decimal" required>`)}
          ${field("Expiration", `<input name="expiration" type="date">`)}
          ${field("Description", `<input name="description" required>`)}
          <button type="submit">Add code</button>
        </form>`,
    };
  }

  async function addDiscount(ctx, body) {
    const rows = (await ctx.db.selectFrom("discounts").selectAll().execute()).map((row) => parseJson(row.record));
    const types = new Set(rows.map((row) => row.discount_type));
    if (!types.has(body.get("type"))) return go("/discounts", "Choose a discount type from the list", "error");
    const code = String(body.get("code") ?? "").trim();
    if (!code || !body.get("description") || !Number.isFinite(Number(body.get("value")))) {
      return go("/discounts", "Code, value, and description are required", "error");
    }
    await ctx.db
      .insertInto("discounts")
      .values({
        code,
        record: asJson({
          code,
          discount_type: body.get("type"),
          value: Number(body.get("value")),
          currency: rows[0]?.currency ?? "",
          expiration_date: body.get("expiration") || null,
          status: rows.find((row) => String(row.status).toLowerCase() === "active")?.status ?? rows[0].status,
          usage_count: 0,
          description: body.get("description"),
        }),
      })
      .execute();
    return go("/discounts", "Code added");
  }

  async function accounts(ctx) {
    const rows = await ctx.db.selectFrom("users").select(["id", "email", "role", "status"]).orderBy("id").execute();
    const roles = ctx.layout.branches.map((branch) => branch.role);
    const statuses = [...new Set(ctx.catalog.users.map((user) => user.status))];
    const list = rows
      .map((row) => {
        if (row.id === ctx.user.id) return `<tr><td>${esc(row.email)}</td><td>${esc(row.role)}</td><td>${esc(row.status)}</td><td>This account</td></tr>`;
        return `<tr><td>${esc(row.email)}</td><td colspan="3"><form class="inline" method="post" action="/accounts/${row.id}">${hidden(ctx.token)}
          <select name="role">${options(roles, row.role)}</select>
          <select name="status">${options(statuses, row.status)}</select>
          <button type="submit">Save</button></form></td></tr>`;
      })
      .join("");
    return {
      title: "Accounts",
      body: `<h1>Accounts</h1><table class="table"><thead><tr><th>Email</th><th>Role</th><th>Status</th><th></th></tr></thead><tbody>${list}</tbody></table>`,
    };
  }

  async function saveAccount(ctx, id, body) {
    if (Number(id) === ctx.user.id) return go("/accounts", "You cannot change your own account here", "error");
    const role = branchNamed(ctx.layout.branches, body.get("role"))?.["role"];
    const statuses = new Set(ctx.catalog.users.map((user) => user.status));
    if (!role || !statuses.has(body.get("status"))) return go("/accounts", "Choose a role and status from the list", "error");
    await ctx.db.updateTable("users").set({ role, status: body.get("status") }).where("id", "=", Number(id)).execute();
    return go("/accounts", "Account updated");
  }

  async function statistics(ctx) {
    const tally = await counts(ctx.db);
    return {
      title: "Statistics",
      body: `<h1>Statistics</h1>
        <table class="table"><thead><tr><th>Count</th><th>Value</th></tr></thead><tbody>
          ${tally.accounts.map((row) => `<tr><td>Accounts · ${esc(`${row.role} · ${row.status}`)}</td><td>${row.count}</td></tr>`).join("")}
          <tr><td>Listed cars</td><td>${tally.listedCars}</td></tr>
          <tr><td>Orders</td><td>${tally.orders}</td></tr>
          <tr><td>Order amount</td><td>${hkd(tally.orderCents)}</td></tr>
          <tr><td>Policies</td><td>${tally.policies}</td></tr>
          ${tally.claims.map((row) => `<tr><td>Claims · ${esc(row.status)}</td><td>${row.count}</td></tr>`).join("")}
        </tbody></table>`,
    };
  }

  return {
    config,
    catalog,
    layout,
    db,
    handle,
    async close() {
      await db.destroy();
    },
  };
}

function sendJson(res, status, data, cookies) {
  if (cookies?.length) res.setHeader("Set-Cookie", cookies);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify(data ?? {}));
}

function send(res, result, cookies) {
  if (cookies?.length) res.setHeader("Set-Cookie", cookies);
  if (result.location) {
    res.writeHead(result.status ?? 303, { Location: result.location });
    res.end();
    return;
  }
  res.writeHead(result.status ?? 200, {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(result.html ?? "");
}

function deskOnly(pathname) {
  return (
    pathname === "/healthz" ||
    pathname === "/site.css" ||
    pathname === "/api" ||
    pathname.startsWith("/api/")
  );
}

export function listen(app, port = app.config.port) {
  const host = process.env.HOST || "127.0.0.1";
  const clientRoot = path.resolve(here, "../../client");
  let through = (_req, _res, next) => next();
  const server = http.createServer((req, res) => {
    const runDesk = () => {
      app.handle(req, res).catch((error) => {
        console.error(error instanceof Error ? error.message : "request failed");
        if (!res.headersSent) {
          res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
        }
        res.end("The desk hit an error");
      });
    };
    if (deskOnly(requestTarget(req.url).pathname)) {
      runDesk();
      return;
    }
    through(req, res, runDesk);
  });
  return openClient(clientRoot, server).then((handler) => {
    through = handler;
    return new Promise((resolve) => {
      server.listen(port, host, () => resolve(server));
    });
  });
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const app = await createApp();
  const server = await listen(app);
  const host = process.env.HOST || "127.0.0.1";
  console.log(`http://${host}:${server.address().port}`);
}
