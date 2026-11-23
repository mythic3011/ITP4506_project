import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadConfig } from "../src/config.mjs";
import { loadLayout } from "../src/discover.mjs";
import { routeTable } from "../src/server.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const srcDir = path.join(here, "../src");
const names = loadLayout(loadConfig().protoRoot).branches.map((branch) => branch["role"]);
let failed = false;

function fail(message) {
  console.error(message);
  failed = true;
}

for (const file of fs.readdirSync(srcDir).filter((name) => name.endsWith(".mjs"))) {
  const text = fs.readFileSync(path.join(srcDir, file), "utf8");
  if (/role\s*===/.test(text)) fail(`${file} compares a role directly`);
  for (const name of names) {
    if (text.includes(`"${name}"`) || text.includes(`'${name}'`)) {
      fail(`${file} hardcodes a role name`);
    }
  }
}

for (const route of routeTable) {
  if (route.auth === false || route.auth === "session") continue;
  if (!route.cap) fail(`${route.method} ${route.path} has no capability`);
}

if (failed) process.exit(1);
