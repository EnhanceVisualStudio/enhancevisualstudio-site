import { Miniflare } from "miniflare";
import { bundle } from "./build.mjs";
import fs from "node:fs";
import path from "node:path";
import { homedir } from "node:os";
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { Readable } from "node:stream";
const dir =
  process.env.EVS_PREVIEW_DIR || path.join(homedir(), ".evs-gallery-preview");
fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
function secret(file) {
  const p = path.join(dir, file);
  if (!fs.existsSync(p))
    fs.writeFileSync(p, randomBytes(32).toString("hex"), { mode: 0o600 });
  return fs.readFileSync(p, "utf8").trim();
}
const port = Number(process.env.PORT || 8791),
  host = process.env.EVS_LOCALHOST ? "localhost" : "127.0.0.1",
  origin = "http://" + host + ":" + port;
// Keep the remote integration preview separate from existing offline albums.
const remote = process.env.EVS_USE_DRIVE === "yes";
if (remote && (!process.env.EVS_DRIVE_DIR || port !== 8793))
  throw Error("Drive testing requires a separate directory and port 8793");
const auth = remote
  ? JSON.parse(
      fs.readFileSync(
        path.join(process.env.EVS_DRIVE_DIR, "grant.json"),
        "utf8",
      ),
    )
  : {};
if (remote && !auth.DRIVE_FOLDER) throw Error("Missing Drive authorization");
const mf = new Miniflare({
  modules: true,
  script: (await bundle("api.mjs", { write: false })).outputFiles[0].text,
  compatibilityDate: "2026-08-06",
  d1Databases: ["DB"],
  r2Buckets: remote ? [] : ["BUCKET"],
  d1Persist: path.join(dir, remote ? "drive-db" : "db"),
  r2Persist: path.join(dir, "objects"),
  bindings: {
    ...auth,
    ORIGIN: origin,
    LOCAL: "yes",
    LOCAL_CODE: secret("admin.txt"),
    SESSION_KEY: secret("session.key"),
    MAX_BYTES: process.env.MAX_BYTES || "8000000000",
  },
});
const db = await mf.getD1Database("DB");
for (const file of ["schema.sql", "security.sql", "watermark.sql"])
  for (const stmt of fs.readFileSync(file, "utf8").split(";"))
    if (stmt.trim()) await db.prepare(stmt).run();
const root = path.resolve("..");
const types = {
  ".css": "text/css",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".html": "text/html; charset=utf-8",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
};
createServer(async (req, res) => {
  try {
    if (req.headers.host !== host + ":" + port) throw Error();
    const u = new URL(req.url, origin);
    if (u.pathname.startsWith("/api/gallery/")) {
      const r = await mf.dispatchFetch(u.href, {
        method: req.method,
        headers: req.headers,
        body: ["PUT", "POST"].includes(req.method) ? req : undefined,
        duplex: "half",
      });
      res.writeHead(r.status, Object.fromEntries(r.headers));
      if (r.body) Readable.fromWeb(r.body).pipe(res);
      else res.end();
      return;
    }
    const name =
      u.pathname === "/"
        ? "index.html"
        : u.pathname.slice(1) + (path.extname(u.pathname) ? "" : ".html");
    if (
      !/^(?:[a-zA-Z0-9_-]+\.(?:html|js|css)|(?:assets|images)\/[\w./-]+)$/.test(
        name,
      ) ||
      name.includes("..") ||
      !types[path.extname(name)]
    )
      throw Error();
    const file = path.join(root, name);
    if (!fs.statSync(file).isFile()) throw Error();
    res.writeHead(200, {
      "Content-Type": types[path.extname(name)],
      "Referrer-Policy": "no-referrer",
      "Cache-Control": "no-store",
      "X-Frame-Options": "DENY",
    });
    fs.createReadStream(file).pipe(res);
  } catch {
    res.writeHead(404);
    res.end();
  }
}).listen(port, "127.0.0.1", () =>
  console.log("EVS preview " + origin + "/admin"),
);
