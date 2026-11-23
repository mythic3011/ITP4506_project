import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scryptAsync = promisify(scrypt);
const KEYLEN = 32;

export async function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  const hash = (await scryptAsync(String(password), salt, KEYLEN)).toString("hex");
  return `${salt}:${hash}`;
}

export async function verifyPassword(password, stored) {
  const [salt, hash] = String(stored ?? "").split(":");
  if (!salt || !hash) return false;
  const next = await scryptAsync(String(password), salt, KEYLEN);
  const prev = Buffer.from(hash, "hex");
  if (next.length !== prev.length) return false;
  return timingSafeEqual(next, prev);
}

export function newSession() {
  return {
    id: randomBytes(32).toString("hex"),
    csrf: randomBytes(16).toString("hex"),
  };
}

export function statusBlocksSignIn(status) {
  return /^inactive$/i.test(String(status ?? "").trim());
}

export function readCookie(header, name) {
  const parts = String(header ?? "").split(";").map((part) => part.trim());
  const hit = parts.find((part) => part.startsWith(`${name}=`));
  return hit ? decodeURIComponent(hit.slice(name.length + 1)) : "";
}

export function sessionCookie(id, maxAge) {
  return `sid=${encodeURIComponent(id)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}`;
}

export function clearCookie() {
  return "sid=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0";
}
