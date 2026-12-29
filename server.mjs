import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT_DIR = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 8080;
const HOST = "0.0.0.0";

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

const BLOCKED_TOP_LEVEL = new Set([
  "scripts",
  "schemas",
  "examples",
  "server.mjs",
  "Procfile",
]);

function resolveStaticPath(urlPath) {
  let pathname;
  try {
    pathname = decodeURIComponent(urlPath.split("?")[0]);
  } catch {
    return { status: 400 };
  }

  if (pathname === "/" || pathname === "") {
    pathname = "/index.html";
  }

  const normalized = path.posix.normalize(pathname);
  if (!normalized.startsWith("/") || normalized.includes("\0")) {
    return { status: 400 };
  }

  const segments = normalized.slice(1).split("/").filter(Boolean);
  if (segments.length === 0) {
    return { status: 404 };
  }

  if (
    segments.some((seg) => seg === ".." || seg.startsWith(".")) ||
    BLOCKED_TOP_LEVEL.has(segments[0])
  ) {
    return { status: 404 };
  }

  const filePath = path.resolve(ROOT_DIR, ...segments);
  const rel = path.relative(ROOT_DIR, filePath);
  if (rel.startsWith("..") || path.isAbsolute(rel)) {
    return { status: 404 };
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext];
  if (!contentType) {
    return { status: 404 };
  }

  return { status: 200, filePath, contentType };
}

const server = http.createServer(async (req, res) => {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, {
      "Content-Type": "text/plain; charset=utf-8",
      Allow: "GET, HEAD",
    });
    res.end("Method Not Allowed");
    return;
  }

  const resolved = resolveStaticPath(req.url || "/");
  if (resolved.status !== 200) {
    res.writeHead(resolved.status, { "Content-Type": "text/plain; charset=utf-8" });
    res.end(resolved.status === 400 ? "Bad Request" : "Not Found");
    return;
  }

  try {
    const stat = await fs.stat(resolved.filePath);
    if (!stat.isFile()) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not Found");
      return;
    }

    const body = await fs.readFile(resolved.filePath);
    res.writeHead(200, {
      "Content-Type": resolved.contentType,
      "Content-Length": body.length,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": resolved.filePath.endsWith(".html")
        ? "no-cache"
        : "public, max-age=300",
    });
    if (req.method === "HEAD") {
      res.end();
    } else {
      res.end(body);
    }
  } catch (err) {
    if (err && err.code === "ENOENT") {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not Found");
      return;
    }
    res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Internal Server Error");
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Open Bingo listening on http://${HOST}:${PORT}`);
});

function shutdown() {
  server.close(() => process.exit(0));
}

process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
