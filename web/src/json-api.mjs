import {
  hashPassword,
  verifyPassword,
  newSession,
  statusBlocksSignIn,
  sessionCookie,
  clearCookie,
} from "./auth.mjs";
import { accountCaps, homeFor, openRoles, registrationRole } from "./discover.mjs";
import { parseJson, asJson, counts, insertUser, replacePassword } from "./db.mjs";
import { discountCents, upgradesOf } from "./pricing.mjs";
import { reservePrice } from "./quote.mjs";
import { tradeInValue } from "./tradein.mjs";

const MAX_AGE = 60 * 60 * 24 * 7;
const MAX_BODY = 100_000;

export function readJson(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      size += buf.length;
      if (size > MAX_BODY) {
        reject(new Error("JSON body is too large"));
        return;
      }
      chunks.push(buf);
    });
    req.on("end", () => {
      const text = Buffer.concat(chunks).toString("utf8");
      if (!text) {
        resolve({});
        return;
      }
      try {
        const value = JSON.parse(text);
        if (!value || typeof value !== "object" || Array.isArray(value)) {
          reject(new Error("JSON body must be an object"));
          return;
        }
        resolve(value);
      } catch {
        reject(new Error("JSON body was not valid"));
      }
    });
    req.on("error", reject);
  });
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

function addDays(isoDay, days) {
  const date = new Date(`${isoDay}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function branchNamed(branches, value) {
  const wanted = String(value ?? "").toLowerCase();
  return branches.find((branch) => String(branch.role).toLowerCase() === wanted) ?? null;
}

function roleFor(layout, catalog, value) {
  return registrationRole(layout, catalog.registerRoles, value);
}

function vehicleOf(row) {
  if (!row) return null;
  return { ...row, record: parseJson(row.record) };
}

function plate(row) {
  const record = row.record ?? {};
  const engine = record.specifications?.engine ?? {};
  const image = record.images?.[0]?.url;
  return {
    id: row.id,
    listed: Boolean(row.listed),
    priceCents: row.price_cents,
    make: record.make ?? "",
    model: record.model ?? "",
    modelCode: record.modelCode ?? "",
    year: record.manufacturingYear ?? record.year ?? "",
    carType: record.carType ?? "",
    fuelType: record.fuelType ?? "",
    drivetrain: engine.drivetrain ?? "",
    horsepower: engine.horsepower ?? null,
    image: /^https?:\/\//.test(image ?? "") ? image : "",
    colors: (record.availableColors ?? []).map((color) => color.name).filter(Boolean),
    upgrades: upgradesOf(record),
    plans: (record.insurancePlans ?? []).map((plan, index) => ({
      index,
      name: plan.planName,
      annualCents: Math.round(Number(plan.annualPremium) * 100),
      coverageLimit: plan.coverageLimit ?? null,
      deductible: plan.deductible ?? null,
    })),
  };
}

function publicUser(user) {
  if (!user) return null;
  const profile = { ...(user.profile ?? {}) };
  delete profile.password;
  return {
    id: user.id,
    email: user.email,
    role: user.role,
    status: user.status,
    caps: user.caps,
    home: homeFor(user.caps),
    profile,
  };
}

function fail(status, error) {
  return { status, data: { error } };
}

function ok(data, cookies) {
  return { status: 200, data, cookies };
}

function need(user, cap) {
  if (!user) return fail(401, "Sign in");
  if (!cap) return null;
  const caps = Array.isArray(cap) ? cap : [cap];
  if (!caps.some((item) => user.caps?.[item])) {
    return fail(403, "This desk is not open for this account");
  }
  return null;
}

function text(value) {
  return String(value ?? "").trim();
}

async function userByEmail(db, email) {
  return db.selectFrom("users").selectAll().where("email", "=", email).executeTakeFirst();
}

function discountOpen(record, day) {
  if (String(record.status ?? "").toLowerCase() !== "active") return false;
  if (record.expiration_date && String(record.expiration_date) < day) return false;
  return record.discount_type === "percentage" || record.discount_type === "fixed_amount";
}

function catalogView(deps, token, user) {
  const { catalog, layout, rules, quotes } = deps;
  const brands = [...new Set(quotes.map((row) => row.brand).filter(Boolean))];
  const types = [...new Set(quotes.map((row) => row.type).filter(Boolean))];
  const statuses = [...new Set(catalog.users.map((row) => row.status))];
  return {
    csrf: token,
    user: publicUser(user),
    landing: catalog.landing,
    salutations: catalog.salutations,
    registerRoles: openRoles(layout, catalog.registerRoles),
    licenseField: catalog.licenseField,
    financing: catalog.financing,
    payments: catalog.payments,
    conditions: catalog.conditions,
    orderStatuses: catalog.orderStatuses,
    claimStatuses: catalog.claimStatuses,
    policyStatuses: catalog.policyStatuses,
    roles: layout.branches.map((branch) => branch.role),
    statuses,
    rules: {
      minAge: rules.minAge,
      driverMin: rules.driverMin,
      driverMax: rules.driverMax,
      dateOffset: rules.dateOffset,
      experiences: rules.experiences,
      payments: rules.payments,
      earliest: addDays(today(), rules.dateOffset),
    },
    quoteBrands: brands,
    quoteTypes: types,
  };
}

async function listed(db) {
  const rows = await db.selectFrom("vehicles").selectAll().where("listed", "=", true).execute();
  return rows.map((row) => plate(vehicleOf(row)));
}

export async function handleJson(deps, req) {
  const { db, layout, catalog, rules, trade, quotes } = deps;
  const { method, pathname, searchParams, user, token, body } = req;
  const ctx = { db, layout, catalog, rules, trade, quotes, user, token };

  if (method === "GET" && pathname === "/api/bootstrap") {
    return ok(await withOffers(ctx, catalogView(deps, token, user)));
  }
  if (method === "POST" && pathname === "/api/session") return signIn(ctx, body);
  if (method === "POST" && pathname === "/api/register") return register(ctx, body);
  if (method === "POST" && pathname === "/api/forgot") return forgot(ctx, body);
  if (method === "POST" && pathname === "/api/logout") return signOut(ctx);

  if (method === "GET" && pathname === "/api/showroom") {
    const denied = need(user, "showroom");
    if (denied) return denied;
    return showroom(ctx, searchParams);
  }
  const vehicleMatch = pathname.match(/^\/api\/vehicles\/(\d+)$/);
  if (method === "GET" && vehicleMatch) return vehicle(ctx, vehicleMatch[1]);
  if (pathname === "/api/wishlist") {
    const denied = need(user, "wishlist");
    if (denied) return denied;
    if (method === "GET") return wishlist(ctx);
    if (method === "POST") return toggleWish(ctx, body);
  }
  if (method === "POST" && pathname === "/api/test-drives") {
    const denied = need(user, "testDrive");
    if (denied) return denied;
    return bookDrive(ctx, body);
  }
  if (method === "GET" && pathname === "/api/checkout") {
    const denied = need(user, "checkout");
    if (denied) return denied;
    return checkout(ctx, searchParams);
  }
  if (pathname === "/api/orders" && method === "GET") {
    const denied = need(user, ["salesOrders", "manageSalesOrders"]);
    if (denied) return denied;
    return orders(ctx);
  }
  if (pathname === "/api/orders" && method === "POST") {
    const denied = need(user, "checkout");
    if (denied) return denied;
    return placeOrder(ctx, body);
  }
  const orderMatch = pathname.match(/^\/api\/orders\/(\d+)$/);
  if (method === "POST" && orderMatch) {
    const denied = need(user, "manageSalesOrders");
    if (denied) return denied;
    return setOrderStatus(ctx, orderMatch[1], body);
  }
  if (method === "POST" && pathname === "/api/cover") {
    const denied = need(user, "cover");
    if (denied) return denied;
    return quoteCover(ctx, body);
  }
  if (pathname === "/api/policies" && method === "GET") {
    const denied = need(user, ["policies", "managePolicies"]);
    if (denied) return denied;
    return policies(ctx);
  }
  if (pathname === "/api/policies" && method === "POST") {
    const denied = need(user, ["cover", "showroom"]);
    if (denied) return denied;
    return bindPolicy(ctx, body);
  }
  const policyMatch = pathname.match(/^\/api\/policies\/(\d+)$/);
  if (method === "POST" && policyMatch) {
    const denied = need(user, "managePolicies");
    if (denied) return denied;
    return setPolicyStatus(ctx, policyMatch[1], body);
  }
  if (method === "POST" && pathname === "/api/claims") {
    const denied = need(user, "claims");
    if (denied) return denied;
    return openClaim(ctx, body);
  }
  const claimMatch = pathname.match(/^\/api\/claims\/(\d+)$/);
  if (method === "POST" && claimMatch) {
    const denied = need(user, "managePolicies");
    if (denied) return denied;
    return setClaimStatus(ctx, claimMatch[1], body);
  }
  if (pathname === "/api/inventory" && method === "GET") {
    const denied = need(user, "inventory");
    if (denied) return denied;
    return inventory(ctx);
  }
  const stockMatch = pathname.match(/^\/api\/inventory\/(\d+)$/);
  if (method === "POST" && stockMatch) {
    const denied = need(user, "inventory");
    if (denied) return denied;
    return saveVehicle(ctx, stockMatch[1], body);
  }
  if (pathname === "/api/discounts") {
    const denied = need(user, "discounts");
    if (denied) return denied;
    if (method === "GET") return discounts(ctx);
    if (method === "POST") return addDiscount(ctx, body);
  }
  if (pathname === "/api/accounts" && method === "GET") {
    const denied = need(user, "accounts");
    if (denied) return denied;
    return accounts(ctx);
  }
  const accountMatch = pathname.match(/^\/api\/accounts\/(\d+)$/);
  if (method === "POST" && accountMatch) {
    const denied = need(user, "accounts");
    if (denied) return denied;
    return saveAccount(ctx, accountMatch[1], body);
  }
  if (method === "GET" && pathname === "/api/statistics") {
    const denied = need(user, "statistics");
    if (denied) return denied;
    return statistics(ctx);
  }
  if (pathname === "/api/profile") {
    const denied = need(user, null);
    if (denied) return denied;
    if (!user) return fail(401, "Sign in");
    if (method === "GET") return ok({ profile: publicUser(user).profile, email: user.email });
    if (method === "POST") return saveProfile(ctx, body);
  }
  return fail(404, "That page is not on the desk");
}

async function withOffers(ctx, data) {
  const day = today();
  const codes = (await ctx.db.selectFrom("discounts").selectAll().execute())
    .map((row) => ({ code: row.code, record: parseJson(row.record) }))
    .filter((row) => discountOpen(row.record, day));
  data.offers = codes.map((row) => ({
    code: row.code,
    description: typeof row.record.description === "string" ? row.record.description : "",
    type: row.record.discount_type,
    value: Number(row.record.value),
    until: row.record.expiration_date || "",
  }));
  data.cars = await listed(ctx.db);
  return data;
}

async function signIn(ctx, body) {
  const user = await userByEmail(ctx.db, text(body.email));
  if (!user || !(await verifyPassword(body.password ?? "", user.password_hash))) {
    return fail(401, "Email or password is wrong");
  }
  if (statusBlocksSignIn(user.status)) return fail(403, `This account is ${user.status}`);
  user.profile = parseJson(user.profile);
  user.caps = accountCaps(ctx.layout, user);
  if (!user.caps) return fail(403, "This account has no desk");
  const session = newSession();
  const expires = new Date(Date.now() + MAX_AGE * 1000);
  await ctx.db
    .insertInto("sessions")
    .values({ id: session.id, user_id: user.id, csrf: session.csrf, expires_at: expires })
    .execute();
  return ok(
    { user: publicUser(user), home: homeFor(user.caps), notice: "" },
    [sessionCookie(session.id, MAX_AGE)],
  );
}

async function register(ctx, body) {
  const role = roleFor(ctx.layout, ctx.catalog, body.role);
  const salutation = body.salutation;
  if (!role || !ctx.catalog.salutations.includes(salutation)) {
    return fail(400, "Choose a salutation and a role from the list");
  }
  const password = body.password ?? "";
  if (password.length < 8 || password !== body.passwordRepeat) {
    return fail(400, "Password must be at least 8 characters and match");
  }
  const email = text(body.email);
  if (!email.includes("@") || !text(body.firstName) || !text(body.lastName) || !text(body.mobile)) {
    return fail(400, "Name, email, and mobile are required");
  }
  if (await userByEmail(ctx.db, email)) return fail(409, "That email is already on the desk");
  if (body.consent !== "yes") return fail(400, "Consent is required");
  const branch = branchNamed(ctx.layout.branches, role);
  const profile = {
    salutation,
    firstName: text(body.firstName),
    lastName: text(body.lastName),
    mobile: text(body.mobile),
    email,
    role,
  };
  if (branch?.split && ctx.catalog.licenseField) {
    profile[ctx.catalog.licenseField] = text(body.deskKey);
  }
  const status = ctx.catalog.users.find((row) => !statusBlocksSignIn(row.status))?.status;
  if (!status) throw new Error("no sign-in status is published");
  await insertUser(ctx.db, {
    email,
    password_hash: await hashPassword(password),
    role,
    status,
    desk_key: branch?.split ? text(body.deskKey) : "",
    profile: asJson(profile),
  });
  return ok({ notice: "Account created. Sign in." });
}

async function forgot() {
  return fail(403, "Sign in to replace a password");
}

async function signOut(ctx) {
  if (ctx.user) await ctx.db.deleteFrom("sessions").where("user_id", "=", ctx.user.id).execute();
  return ok({ notice: "" }, [clearCookie()]);
}

async function showroom(ctx, searchParams) {
  let rows = await listed(ctx.db);
  const type = searchParams.get("type") ?? "";
  const fuel = searchParams.get("fuel") ?? "";
  const types = [...new Set(rows.map((row) => row.carType).filter(Boolean))];
  const fuels = [...new Set(rows.map((row) => row.fuelType).filter(Boolean))];
  if (type) rows = rows.filter((row) => row.carType === type);
  if (fuel) rows = rows.filter((row) => row.fuelType === fuel);
  return ok({ cars: rows, types, fuels, type, fuel });
}

async function vehicle(ctx, id) {
  const row = vehicleOf(
    await ctx.db.selectFrom("vehicles").selectAll().where("id", "=", Number(id)).executeTakeFirst(),
  );
  if (!row || (!row.listed && !ctx.user?.caps?.inventory)) return fail(404, "That car is not on the list");
  const wished = ctx.user
    ? await ctx.db
        .selectFrom("wishlists")
        .selectAll()
        .where("user_id", "=", ctx.user.id)
        .where("vehicle_id", "=", row.id)
        .executeTakeFirst()
    : null;
  return ok({ car: plate(row), wished: Boolean(wished) });
}

async function wishlist(ctx) {
  const rows = await ctx.db
    .selectFrom("wishlists")
    .innerJoin("vehicles", "vehicles.id", "wishlists.vehicle_id")
    .selectAll("vehicles")
    .where("wishlists.user_id", "=", ctx.user.id)
    .execute();
  return ok({ cars: rows.map((row) => plate(vehicleOf(row))) });
}

async function toggleWish(ctx, body) {
  const vehicleId = Number(body.vehicle);
  const existing = await ctx.db
    .selectFrom("wishlists")
    .selectAll()
    .where("user_id", "=", ctx.user.id)
    .where("vehicle_id", "=", vehicleId)
    .executeTakeFirst();
  if (existing) {
    await ctx.db
      .deleteFrom("wishlists")
      .where("user_id", "=", ctx.user.id)
      .where("vehicle_id", "=", vehicleId)
      .execute();
    return ok({ wished: false, notice: "Removed from wishlist" });
  }
  const row = await ctx.db
    .selectFrom("vehicles")
    .selectAll()
    .where("id", "=", vehicleId)
    .where("listed", "=", true)
    .executeTakeFirst();
  if (!row) return fail(404, "That car is not on the list");
  await ctx.db.insertInto("wishlists").values({ user_id: ctx.user.id, vehicle_id: vehicleId }).execute();
  return ok({ wished: true, notice: "Saved to wishlist" });
}

async function bookDrive(ctx, body) {
  const vehicleId = Number(body.vehicle);
  if (!text(body.name) || !text(body.email) || !text(body.phone) || !text(body.date) || !text(body.time)) {
    return fail(400, "Name, email, phone, date, and time are required");
  }
  await ctx.db.insertInto("test_drives").values({
    user_id: ctx.user.id,
    vehicle_id: vehicleId,
    record: asJson({
      name: text(body.name),
      email: text(body.email),
      phone: text(body.phone),
      date: text(body.date),
      time: text(body.time),
    }),
  }).execute();
  return ok({ notice: "Test drive booked" });
}

async function checkout(ctx, searchParams) {
  const row = vehicleOf(
    await ctx.db
      .selectFrom("vehicles")
      .selectAll()
      .where("id", "=", Number(searchParams.get("vehicle")))
      .where("listed", "=", true)
      .executeTakeFirst(),
  );
  if (!row) return fail(404, "That car is not on the list");
  return ok({ car: plate(row) });
}

async function placeOrder(ctx, body) {
  const row = vehicleOf(
    await ctx.db
      .selectFrom("vehicles")
      .selectAll()
      .where("id", "=", Number(body.vehicle))
      .where("listed", "=", true)
      .executeTakeFirst(),
  );
  if (!row) return fail(404, "That car is not on the list");
  const color = (row.record.availableColors ?? []).find((item) => item.name === body.color);
  if (!color) return fail(400, "Choose a paint from the sticker");
  if (!text(body.licenseAddress) || !body.financing || !body.payment) {
    return fail(400, "Address, financing, and payment are required");
  }
  const catalogUpgrades = upgradesOf(row.record);
  const upgradeIndex = new Map(catalogUpgrades.map((u) => [`${u.group}:${u.name}`, u]));
  const chosen = [];
  const posted = Array.isArray(body.upgrades) ? body.upgrades : [];
  for (const value of posted) {
    const item = upgradeIndex.get(value);
    if (!item) return fail(400, "An upgrade is not on this car");
    chosen.push(item);
  }
  let trade = null;
  if (body.tradeCondition) {
    trade = {
      make: text(body.tradeMake),
      model: text(body.tradeModel),
      year: Number(body.tradeYear),
      mileage: Number(body.tradeMileage),
      condition: body.tradeCondition,
    };
    if (!trade.make || !trade.model || !Number.isFinite(trade.year) || !Number.isFinite(trade.mileage)) {
      return fail(400, "Trade-in needs make, model, year, and mileage");
    }
    if (!ctx.catalog.conditions.some((item) => item.value === trade.condition)) {
      return fail(400, "Choose a trade-in condition from the list");
    }
  }
  const upgradeCents = chosen.reduce((sum, item) => sum + item.cents, 0);
  const subtotal = row.price_cents + upgradeCents;
  let discount = 0;
  let discountCode = "";
  if (text(body.discount)) {
    discountCode = text(body.discount);
    const code = await ctx.db.selectFrom("discounts").selectAll().where("code", "=", discountCode).executeTakeFirst();
    if (!code) return fail(400, "That discount code is not on the desk");
    try {
      discount = discountCents(parseJson(code.record), subtotal, today());
    } catch (error) {
      return fail(400, error.message);
    }
  }
  let tradeCents = 0;
  if (trade) {
    try {
      tradeCents = Math.round(tradeInValue(ctx.trade, trade, new Date().getFullYear()) * 100);
    } catch (error) {
      return fail(400, error.message);
    }
  }
  const total = Math.max(0, subtotal - discount - tradeCents);
  const plan = ctx.catalog.financing.find((item) => item.value === body.financing);
  const payment = ctx.catalog.payments.find((item) => item.value === body.payment);
  if (!plan || !payment) return fail(400, "Choose financing and payment from the list");
  await ctx.db.insertInto("orders").values({
    user_id: ctx.user.id,
    vehicle_id: row.id,
    total_cents: total,
    status: ctx.catalog.orderStatuses[0],
    record: asJson({
      color: color.name,
      upgrades: chosen,
      licenseAddress: text(body.licenseAddress),
      financing: plan.label,
      payment: payment.label,
      discountCode,
      discountCents: discount,
      tradeInCents: tradeCents,
    }),
  }).execute();
  return ok({ notice: "Order placed", totalCents: total });
}

async function orders(ctx) {
  let query = ctx.db
    .selectFrom("orders")
    .innerJoin("vehicles", "vehicles.id", "orders.vehicle_id")
    .select([
      "orders.id",
      "orders.status",
      "orders.total_cents",
      "orders.record",
      "vehicles.record as vehicle",
    ])
    .orderBy("orders.id", "desc");
  if (!ctx.user.caps.manageSalesOrders) query = query.where("orders.user_id", "=", ctx.user.id);
  const rows = await query.execute();
  return ok({
    orders: rows.map((row) => {
      const car = parseJson(row.vehicle);
      return {
        id: row.id,
        status: row.status,
        totalCents: row.total_cents,
        model: car?.model ?? "",
        make: car?.make ?? "",
        record: parseJson(row.record),
      };
    }),
    canManage: Boolean(ctx.user.caps.manageSalesOrders),
  });
}

async function setOrderStatus(ctx, id, body) {
  if (!ctx.catalog.orderStatuses.includes(body.status)) return fail(400, "That status is not on the list");
  await ctx.db.updateTable("orders").set({ status: body.status }).where("id", "=", Number(id)).execute();
  return ok({ notice: "Order updated" });
}

function coverInput(body) {
  return {
    brand: body.brand,
    type: body.type,
    age: body.age,
    experience: body.experience,
    paymentMethod: body.payment,
    drivers: body.drivers,
    effective: body.effective,
  };
}

async function quoteCover(ctx, body) {
  try {
    const input = coverInput(body);
    if (input.effective < addDays(today(), ctx.rules.dateOffset)) {
      throw new Error("The effective date is too soon");
    }
    const result = reservePrice(ctx.rules, ctx.quotes, input);
    return ok({
      amountCents: Math.round(result.amount * 100),
      basis: result.basis,
      input,
      steps: (result.steps ?? []).map((step) => ({
        label: step.label,
        cents: Math.round(step.amount * 100),
      })),
    });
  } catch (error) {
    return fail(400, error.message);
  }
}

async function bindPolicy(ctx, body) {
  if (body.vehicle) {
    const row = vehicleOf(
      await ctx.db.selectFrom("vehicles").selectAll().where("id", "=", Number(body.vehicle)).executeTakeFirst(),
    );
    const plan = row?.record.insurancePlans?.[Number(body.plan)];
    if (!row || !plan) return fail(400, "That plan is not on the sticker");
    await ctx.db.insertInto("policies").values({
      user_id: ctx.user.id,
      vehicle_id: row.id,
      annual_cents: Math.round(Number(plan.annualPremium) * 100),
      status: ctx.catalog.policyFallback,
      record: asJson({ planName: plan.planName, source: "sticker" }),
    }).execute();
    return ok({ notice: "Plan bound" });
  }
  let priced;
  const input = coverInput(body);
  try {
    if (input.effective < addDays(today(), ctx.rules.dateOffset)) throw new Error("The effective date is too soon");
    priced = reservePrice(ctx.rules, ctx.quotes, input);
  } catch (error) {
    return fail(400, error.message);
  }
  const applicant = applicantOf(body);
  if (body.details === "yes" && !applicant) {
    return fail(400, "Name, email, and mobile are required");
  }
  await ctx.db.insertInto("policies").values({
    user_id: ctx.user.id,
    vehicle_id: null,
    annual_cents: Math.round(priced.amount * 100),
    status: ctx.catalog.policyFallback,
    record: asJson({ ...input, ...applicant, basis: priced.basis, source: "estimate" }),
  }).execute();
  const created = await ctx.db
    .selectFrom("policies")
    .select("id")
    .where("user_id", "=", ctx.user.id)
    .orderBy("id", "desc")
    .executeTakeFirst();
  return ok({ notice: "Cover bound", id: created?.id ?? null });
}

function applicantOf(body) {
  const person = {
    firstName: text(body.firstName),
    lastName: text(body.lastName),
    email: text(body.email),
    mobile: text(body.mobile),
    hkid: text(body.hkid),
    occupation: text(body.occupation),
  };
  if (!person.firstName || !person.lastName || !person.email.includes("@") || !person.mobile) {
    return null;
  }
  return person;
}

async function policies(ctx) {
  let query = ctx.db.selectFrom("policies").selectAll().orderBy("id", "desc");
  if (!ctx.user.caps.managePolicies) query = query.where("user_id", "=", ctx.user.id);
  const rows = await query.execute();
  const claims = await ctx.db.selectFrom("claims").selectAll().execute();
  const claimsByPolicy = new Map();
  for (const claim of claims) {
    const list = claimsByPolicy.get(claim.policy_id) ?? [];
    list.push(claim);
    claimsByPolicy.set(claim.policy_id, list);
  }
  return ok({
    canManage: Boolean(ctx.user.caps.managePolicies),
    canClaim: Boolean(ctx.user.caps.claims),
    policies: rows.map((row) => ({
      id: row.id,
      status: row.status,
      annualCents: row.annual_cents,
      record: parseJson(row.record),
      claims: (claimsByPolicy.get(row.id) ?? [])
        .map((claim) => ({
          id: claim.id,
          status: claim.status,
          record: parseJson(claim.record),
        })),
    })),
  });
}

async function setPolicyStatus(ctx, id, body) {
  if (!ctx.catalog.policyStatuses.includes(body.status)) return fail(400, "That status is not on the list");
  await ctx.db.updateTable("policies").set({ status: body.status }).where("id", "=", Number(id)).execute();
  return ok({ notice: "Policy updated" });
}

async function openClaim(ctx, body) {
  const policy = await ctx.db
    .selectFrom("policies")
    .selectAll()
    .where("id", "=", Number(body.policy))
    .executeTakeFirst();
  if (!policy || (policy.user_id !== ctx.user.id && !ctx.user.caps.managePolicies)) {
    return fail(403, "That policy is not yours");
  }
  if (!text(body.incident) || !text(body.description)) {
    return fail(400, "A claim needs a date and a description");
  }
  const record = { incident: text(body.incident), description: text(body.description) };
  for (const key of [
    "driverName",
    "licenseNumber",
    "driverId",
    "time",
    "location",
    "policeFile",
    "passengers",
    "witnessName",
    "witnessPhone",
    "injured",
  ]) {
    if (text(body[key])) record[key] = text(body[key]);
  }
  await ctx.db.insertInto("claims").values({
    policy_id: policy.id,
    user_id: ctx.user.id,
    status: ctx.catalog.claimStatuses[0],
    record: asJson(record),
  }).execute();
  return ok({ notice: "Claim opened" });
}

async function setClaimStatus(ctx, id, body) {
  if (!ctx.catalog.claimStatuses.includes(body.status)) return fail(400, "That status is not on the list");
  await ctx.db.updateTable("claims").set({ status: body.status }).where("id", "=", Number(id)).execute();
  return ok({ notice: "Claim updated" });
}

async function inventory(ctx) {
  const rows = (await ctx.db.selectFrom("vehicles").selectAll().orderBy("id").execute()).map(vehicleOf);
  const drives = (await ctx.db.selectFrom("test_drives").selectAll().orderBy("id", "desc").execute()).map((row) => ({
    id: row.id,
    vehicleId: row.vehicle_id,
    record: parseJson(row.record),
  }));
  return ok({
    cars: rows.map((row) => ({
      ...plate(row),
      price: row.price_cents / 100,
    })),
    drives,
    inquiries: (ctx.catalog.inquiries ?? []).map((item) => ({
      subject: item.subject ?? "",
      status: item.status ?? "",
    })),
  });
}

async function saveVehicle(ctx, id, body) {
  const price = Number(body.price);
  if (!Number.isFinite(price) || price < 0) return fail(400, "Price must be a number");
  await ctx.db
    .updateTable("vehicles")
    .set({ price_cents: Math.round(price * 100), listed: body.listed === "yes" })
    .where("id", "=", Number(id))
    .execute();
  return ok({ notice: "Car updated" });
}

async function discounts(ctx) {
  const rows = (await ctx.db.selectFrom("discounts").selectAll().execute()).map((row) => ({
    code: row.code,
    record: parseJson(row.record),
  }));
  const types = [...new Set(rows.map((row) => row.record.discount_type).filter(Boolean))];
  return ok({
    codes: rows.map((row) => ({
      code: row.code,
      type: row.record.discount_type,
      value: row.record.value,
      until: row.record.expiration_date ?? "",
      status: row.record.status,
      description: row.record.description ?? "",
    })),
    types,
  });
}

async function addDiscount(ctx, body) {
  const rows = (await ctx.db.selectFrom("discounts").selectAll().execute()).map((row) => parseJson(row.record));
  const types = new Set(rows.map((row) => row.discount_type));
  if (!types.has(body.type)) return fail(400, "Choose a discount type from the list");
  const code = text(body.code);
  if (!code || !text(body.description) || !Number.isFinite(Number(body.value))) {
    return fail(400, "Code, value, and description are required");
  }
  await ctx.db.insertInto("discounts").values({
    code,
    record: asJson({
      code,
      discount_type: body.type,
      value: Number(body.value),
      currency: rows[0]?.currency ?? "",
      expiration_date: body.expiration || null,
      status: rows.find((row) => String(row.status).toLowerCase() === "active")?.status ?? rows[0].status,
      usage_count: 0,
      description: text(body.description),
    }),
  }).execute();
  return ok({ notice: "Code added" });
}

async function accounts(ctx) {
  const rows = await ctx.db.selectFrom("users").select(["id", "email", "role", "status"]).orderBy("id").execute();
  return ok({
    self: ctx.user.id,
    accounts: rows.map((row) => ({
      id: row.id,
      email: row.email,
      role: row.role,
      status: row.status,
    })),
  });
}

async function saveAccount(ctx, id, body) {
  if (Number(id) === ctx.user.id) return fail(400, "You cannot change your own account here");
  const role = branchNamed(ctx.layout.branches, body.role)?.role;
  const statuses = new Set(ctx.catalog.users.map((row) => row.status));
  if (!role || !statuses.has(body.status)) return fail(400, "Choose a role and status from the list");
  await ctx.db.updateTable("users").set({ role, status: body.status }).where("id", "=", Number(id)).execute();
  return ok({ notice: "Account updated" });
}

async function statistics(ctx) {
  return ok(await counts(ctx.db));
}

async function saveProfile(ctx, body) {
  const profile = { ...(ctx.user.profile ?? {}) };
  const skip = new Set(["password", "orders", "id", "role", "status", "email", "currentPassword", "newPassword", "passwordRepeat"]);
  for (const key of Object.keys(profile)) {
    if (skip.has(key) || typeof profile[key] === "object") continue;
    if (Object.prototype.hasOwnProperty.call(body, key)) profile[key] = text(body[key]);
  }
  const nextPassword = text(body.newPassword);
  const repeat = text(body.passwordRepeat);
  const current = String(body.currentPassword ?? "");
  let replaced = false;
  if (nextPassword || repeat || current.trim()) {
    if (nextPassword.length < 8 || nextPassword !== repeat) {
      return fail(400, "Password must be at least 8 characters and match");
    }
    const row = await ctx.db
      .selectFrom("users")
      .select("password_hash")
      .where("id", "=", ctx.user.id)
      .executeTakeFirst();
    if (!row || !(await verifyPassword(current, row.password_hash))) {
      return fail(400, "Current password is wrong");
    }
    replaced = true;
  }
  await ctx.db.updateTable("users").set({ profile: asJson(profile) }).where("id", "=", ctx.user.id).execute();
  if (replaced) {
    await replacePassword(ctx.db, ctx.user.id, await hashPassword(nextPassword));
    return ok({ notice: "Password replaced. Sign in again." }, [clearCookie()]);
  }
  return ok({ notice: "Profile saved", profile });
}
