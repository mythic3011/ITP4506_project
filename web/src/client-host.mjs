import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
};

function fail(res, error) {
  console.error(error instanceof Error ? error.message : "client failed");
  if (!res.headersSent) {
    res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
  }
  res.end("The client failed");
}

function cacheControl(file) {
  const base = path.basename(file);
  if (base === "index.html" || file.endsWith(".html")) return "no-cache";
  if (/\.[0-9a-f]{8,}\./i.test(base)) return "public, max-age=31536000, immutable";
  return "public, max-age=3600";
}

function sendFile(res, method, file) {
  const type = TYPES[path.extname(file).toLowerCase()] ?? "application/octet-stream";
  res.writeHead(200, { "Content-Type": type, "Cache-Control": cacheControl(file) });
  if (method === "HEAD") {
    res.end();
    return;
  }
  const stream = fs.createReadStream(file);
  stream.on("error", (error) => fail(res, error));
  stream.pipe(res);
}

function safeFile(root, pathname) {
  const rel = decodeURIComponent(pathname).replace(/^\/+/, "");
  if (!rel || rel.split("/").includes("..")) return null;
  const file = path.join(root, rel);
  const rootWithSep = root.endsWith(path.sep) ? root : root + path.sep;
  if (file !== root && !file.startsWith(rootWithSep)) return null;
  return file;
}

function staticClient(distDir) {
  const index = path.join(distDir, "index.html");
  return function serve(req, res, next) {
    if (req.method !== "GET" && req.method !== "HEAD") return next();
    const pathname = String(req.url ?? "/").split("?")[0];
    const file = safeFile(distDir, pathname);
    let stat = null;
    try {
      if (file) stat = fs.statSync(file);
    } catch {
      stat = null;
    }
    if (stat?.isFile()) {
      sendFile(res, req.method, file);
      return;
    }
    const last = pathname.split("/").pop() ?? "";
    if (last.includes(".")) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not found");
      return;
    }
    sendFile(res, req.method, index);
  };
}

async function devClient(clientRoot, httpServer) {
  const entry = path.join(clientRoot, "node_modules/vite/dist/node/index.js");
  const { createServer } = await import(pathToFileURL(entry).href);
  const vite = await createServer({
    root: clientRoot,
    configFile: path.join(clientRoot, "vite.config.js"),
    appType: "custom",
    server: {
      middlewareMode: true,
      hmr: { server: httpServer },
    },
  });
  httpServer.on("close", () => {
    vite.close().catch((error) => {
      console.error(error instanceof Error ? error.message : "client close failed");
    });
  });
  const indexPath = path.join(clientRoot, "index.html");
  return function serve(req, res, next) {
    vite.middlewares(req, res, (error) => {
      if (error) {
        fail(res, error);
        return;
      }
      if (req.method !== "GET" && req.method !== "HEAD") {
        next();
        return;
      }
      fs.promises
        .readFile(indexPath, "utf8")
        .then((html) => vite.transformIndexHtml(req.url ?? "/", html))
        .then((html) => {
          if (res.headersSent) return;
          res.writeHead(200, {
            "Content-Type": "text/html; charset=utf-8",
            "Cache-Control": "no-store",
          });
          if (req.method === "HEAD") res.end();
          else res.end(html);
        })
        .catch((indexError) => fail(res, indexError));
    });
  };
}

export async function openClient(clientRoot, httpServer) {
  const mode = process.env.LEGEND_CLIENT || "auto";
  if (mode === "off") return (_req, _res, next) => next();
  const distIndex = path.join(clientRoot, "dist/index.html");
  const viteEntry = path.join(clientRoot, "node_modules/vite/dist/node/index.js");
  if (mode === "dist" || (mode === "auto" && !fs.existsSync(viteEntry))) {
    if (!fs.existsSync(distIndex)) {
      throw new Error("The client build is missing. Install client dependencies or set LEGEND_CLIENT=off.");
    }
    return staticClient(path.join(clientRoot, "dist"));
  }
  if (!fs.existsSync(viteEntry)) {
    throw new Error("The client build is missing. Install client dependencies or set LEGEND_CLIENT=off.");
  }
  return devClient(clientRoot, httpServer);
}
