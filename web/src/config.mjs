import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

export function loadConfig(overrides = {}) {
  const protoRoot =
    overrides.protoRoot ??
    process.env.PROTO_ROOT ??
    path.resolve(here, "../../prototype");
  const dataDir =
    overrides.dataDir ?? process.env.DATA_DIR ?? path.resolve(here, "../data");
  const port = Number(overrides.port ?? process.env.PORT ?? 8080);
  if (!Number.isInteger(port) || port <= 0) {
    throw new Error("PORT must be a positive integer");
  }
  return { protoRoot, dataDir, port };
}
