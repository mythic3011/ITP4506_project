import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { Kysely, sql } from "kysely";
import { PgliteDialect } from "./dialect.mjs";
import { hashPassword } from "./auth.mjs";

export async function openDatabase(dataDir) {
  fs.mkdirSync(dataDir, { recursive: true });
  const client = new PGlite(path.join(dataDir, "desk"));
  const db = new Kysely({ dialect: new PgliteDialect(client) });
  return db;
}

async function tableExists(db, name) {
  const result = await sql`select to_regclass(${`public.${name}`}) as name`.execute(db);
  return Boolean(result.rows[0]?.name);
}

async function createTables(db) {
  await db.schema
    .createTable("users")
    .addColumn("id", "integer", (col) => col.primaryKey())
    .addColumn("email", "text", (col) => col.notNull().unique())
    .addColumn("password_hash", "text", (col) => col.notNull())
    .addColumn("role", "text", (col) => col.notNull())
    .addColumn("status", "text", (col) => col.notNull())
    .addColumn("desk_key", "text", (col) => col.notNull().defaultTo(""))
    .addColumn("profile", "jsonb", (col) => col.notNull())
    .execute();
  await db.schema
    .createTable("sessions")
    .addColumn("id", "text", (col) => col.primaryKey())
    .addColumn("user_id", "integer", (col) => col.notNull().references("users.id"))
    .addColumn("csrf", "text", (col) => col.notNull())
    .addColumn("expires_at", "timestamptz", (col) => col.notNull())
    .execute();
  await db.schema
    .createTable("vehicles")
    .addColumn("id", "integer", (col) => col.primaryKey())
    .addColumn("listed", "boolean", (col) => col.notNull().defaultTo(true))
    .addColumn("price_cents", "integer", (col) => col.notNull())
    .addColumn("record", "jsonb", (col) => col.notNull())
    .execute();
  await db.schema
    .createTable("discounts")
    .addColumn("code", "text", (col) => col.primaryKey())
    .addColumn("record", "jsonb", (col) => col.notNull())
    .execute();
  await db.schema
    .createTable("wishlists")
    .addColumn("user_id", "integer", (col) => col.notNull().references("users.id"))
    .addColumn("vehicle_id", "integer", (col) => col.notNull().references("vehicles.id"))
    .addPrimaryKeyConstraint("wishlists_pk", ["user_id", "vehicle_id"])
    .execute();
  await db.schema
    .createTable("test_drives")
    .addColumn("id", "serial", (col) => col.primaryKey())
    .addColumn("user_id", "integer", (col) => col.notNull().references("users.id"))
    .addColumn("vehicle_id", "integer", (col) => col.notNull().references("vehicles.id"))
    .addColumn("record", "jsonb", (col) => col.notNull())
    .addColumn("created_at", "timestamptz", (col) => col.notNull().defaultTo(sql`now()`))
    .execute();
  await db.schema
    .createTable("orders")
    .addColumn("id", "serial", (col) => col.primaryKey())
    .addColumn("user_id", "integer", (col) => col.notNull().references("users.id"))
    .addColumn("vehicle_id", "integer", (col) => col.notNull().references("vehicles.id"))
    .addColumn("total_cents", "integer", (col) => col.notNull())
    .addColumn("status", "text", (col) => col.notNull())
    .addColumn("record", "jsonb", (col) => col.notNull())
    .addColumn("created_at", "timestamptz", (col) => col.notNull().defaultTo(sql`now()`))
    .execute();
  await db.schema
    .createTable("policies")
    .addColumn("id", "serial", (col) => col.primaryKey())
    .addColumn("user_id", "integer", (col) => col.notNull().references("users.id"))
    .addColumn("vehicle_id", "integer")
    .addColumn("annual_cents", "integer", (col) => col.notNull())
    .addColumn("status", "text", (col) => col.notNull())
    .addColumn("record", "jsonb", (col) => col.notNull())
    .addColumn("created_at", "timestamptz", (col) => col.notNull().defaultTo(sql`now()`))
    .execute();
  await db.schema
    .createTable("claims")
    .addColumn("id", "serial", (col) => col.primaryKey())
    .addColumn("policy_id", "integer", (col) => col.notNull().references("policies.id"))
    .addColumn("user_id", "integer", (col) => col.notNull().references("users.id"))
    .addColumn("status", "text", (col) => col.notNull())
    .addColumn("record", "jsonb", (col) => col.notNull())
    .addColumn("created_at", "timestamptz", (col) => col.notNull().defaultTo(sql`now()`))
    .execute();
}

export async function migrate(db) {
  if (!(await tableExists(db, "users"))) await createTables(db);
  await ensureIndexes(db);
}

async function ensureIndexes(db) {
  const statements = [
    "create index if not exists sessions_user_id_idx on sessions (user_id)",
    "create index if not exists sessions_expires_at_idx on sessions (expires_at)",
    "create index if not exists orders_user_id_idx on orders (user_id)",
    "create index if not exists orders_vehicle_id_idx on orders (vehicle_id)",
    "create index if not exists policies_user_id_idx on policies (user_id)",
    "create index if not exists claims_user_id_idx on claims (user_id)",
    "create index if not exists claims_policy_id_idx on claims (policy_id)",
    "create index if not exists test_drives_user_id_idx on test_drives (user_id)",
  ];
  for (const statement of statements) {
    await sql.raw(statement).execute(db);
  }
}

export function asJson(value) {
  return sql`cast(${JSON.stringify(value)} as jsonb)`;
}

export async function seed(db, catalog) {
  const existing = await db
    .selectFrom("users")
    .select((eb) => eb.fn.countAll().as("count"))
    .executeTakeFirst();
  if (Number(existing.count) > 0) return;
  const users = [];
  for (const user of catalog.users) {
    users.push({
      id: user.id,
      email: user.email,
      password_hash: await hashPassword(user.password),
      role: user.role,
      status: user.status,
      desk_key: user.deskKey,
      profile: asJson(user.profile),
    });
  }
  const vehicles = catalog.vehicles.map((vehicle) => ({
    id: vehicle.id,
    listed: true,
    price_cents: vehicle.priceCents,
    record: asJson(vehicle.record),
  }));
  const discounts = catalog.discounts.map((code) => ({
    code: code.code,
    record: asJson(code),
  }));
  await db.transaction().execute(async (trx) => {
    if (users.length) await trx.insertInto("users").values(users).execute();
    if (vehicles.length) await trx.insertInto("vehicles").values(vehicles).execute();
    if (discounts.length) await trx.insertInto("discounts").values(discounts).execute();
  });
}

export function parseJson(value) {
  if (value == null) return null;
  if (typeof value === "string") return JSON.parse(value);
  return value;
}

export async function counts(db) {
  const users = await db
    .selectFrom("users")
    .select(["role", "status"])
    .select((eb) => eb.fn.countAll().as("count"))
    .groupBy(["role", "status"])
    .execute();
  const vehicles = await db
    .selectFrom("vehicles")
    .select((eb) => eb.fn.countAll().as("count"))
    .where("listed", "=", true)
    .executeTakeFirst();
  const orders = await db
    .selectFrom("orders")
    .select((eb) => [eb.fn.countAll().as("count"), eb.fn.sum("total_cents").as("sum")])
    .executeTakeFirst();
  const policies = await db
    .selectFrom("policies")
    .select((eb) => eb.fn.countAll().as("count"))
    .executeTakeFirst();
  const claims = await db
    .selectFrom("claims")
    .select("status")
    .select((eb) => eb.fn.countAll().as("count"))
    .groupBy("status")
    .execute();
  return {
    accounts: users.map((row) => ({
      role: row.role,
      status: row.status,
      count: Number(row.count),
    })),
    listedCars: Number(vehicles?.count ?? 0),
    orders: Number(orders?.count ?? 0),
    orderCents: Number(orders?.sum ?? 0),
    policies: Number(policies?.count ?? 0),
    claims: claims.map((row) => ({ status: row.status, count: Number(row.count) })),
  };
}

export async function insertUser(db, values) {
  return db.transaction().execute(async (trx) => {
    await sql`lock table users in exclusive mode`.execute(trx);
    const row = await sql`select coalesce(max(id), 0) + 1 as id from users`.execute(trx);
    const id = Number(row.rows[0].id);
    await trx.insertInto("users").values({ ...values, id }).execute();
    return id;
  });
}

export async function replacePassword(db, userId, passwordHash) {
  await db.transaction().execute(async (trx) => {
    await trx
      .updateTable("users")
      .set({ password_hash: passwordHash })
      .where("id", "=", userId)
      .execute();
    await trx.deleteFrom("sessions").where("user_id", "=", userId).execute();
  });
}
