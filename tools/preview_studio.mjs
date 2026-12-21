// Local demonstration only. No real email, payment, production bindings, or persistence.
import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve, extname, sep } from "node:path";
import {handleStudio} from "../worker/studio-rental.mjs";
import worker from "../worker/inquiry.mjs";
import { pacificDate, addDays, slotKeys } from "../assets/studio-schedule.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const origin = "http://127.0.0.1:8000";
const sqlite = new DatabaseSync(":memory:");
sqlite.exec(await readFile(new URL("../worker/studio-schema.sql", import.meta.url), "utf8"));
function statement(sql, args = []) {
  return { sql, args, bind(...values) { return statement(sql, values); },
    async first() { return sqlite.prepare(sql).get(...args) ?? null; },
    async all() { return { results: sqlite.prepare(sql).all(...args) }; },
    async run() { return sqlite.prepare(sql).run(...args); } };
}
const db = { prepare: statement, withSession() { return this; }, async batch(statements) {
  sqlite.exec("BEGIN");
  try { const result = statements.map(s => sqlite.prepare(s.sql).run(...s.args)); sqlite.exec("COMMIT"); return result; }
  catch(e) { sqlite.exec("ROLLBACK"); throw e; }
} };
const day = addDays(pacificDate(), 1);
for (const key of slotKeys(day, 600, 120)) sqlite.prepare("INSERT INTO studio_slots (slot, day, minute, block_label) VALUES (?, ?, ?, ?)")
  .run(key, day, Number(key.split("/")[1]), "Sample occupied time");
const env = { STUDIO_PREVIEW:"true", STUDIO_BOOKING_ENABLED: "true", STUDIO_DB: db, ALLOWED_ORIGINS: origin,
  INQUIRY_LIMITER: { limit: async () => ({ success: true }) }, BOOKING_FROM: "preview@example.invalid",
  EMAIL: { send: async () => ({ messageId: "LOCAL-PREVIEW-ONLY" }) } };
const types = { ".html": "text/html; charset=utf-8", ".mjs": "text/javascript", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".webp": "image/webp", ".jpg": "image/jpeg", ".xml": "application/xml" };
createServer(async (request, response) => {
  const url = new URL(request.url, origin);
  try {
    if (url.pathname.startsWith("/api/")) {
      const chunks = []; for await (const chunk of request) chunks.push(chunk);
      const body = Buffer.concat(chunks);
      const input = new Request(url, { method: request.method, headers: { ...request.headers, "CF-Connecting-IP": "192.0.2.99" }, ...(body.length ? { body } : {}) });
      const result = url.pathname.startsWith("/api/studio/") ? await handleStudio(input,env,async (_,__,starts)=>starts) : await worker.fetch(input, env);
      response.writeHead(result.status, Object.fromEntries(result.headers));
      response.end(Buffer.from(await result.arrayBuffer())); return;
    }
    let pathname = decodeURIComponent(url.pathname);
    if (pathname === "/") pathname = "/index.html";
    if (!extname(pathname)) pathname += ".html";
    const file = resolve(root, "." + pathname);
    if (!file.startsWith(root) || pathname.split("/").some(part => part.startsWith(".")) ||
        /^(\/worker\/|\/tools\/|\/tests\/|\/functions\/)/.test(pathname)) {
      response.writeHead(404); response.end("Not found"); return;
    }
    let content = await readFile(file);
    if (pathname.endsWith(".html")) content = Buffer.from(content.toString().replace("<main id=\"main\"", '<div role="note" style="padding:.7rem;text-align:center;background:#342913;color:#ffe6a6;font:600 .8rem system-ui">LOCAL PREVIEW · Sample availability · No real reservations, payments, or emails</div><main id="main"'));
    response.writeHead(200, { "Content-Type": types[extname(file)] || "text/plain", "Cache-Control": "no-store" });
    response.end(content);
  } catch { response.writeHead(404); response.end("Not found"); }
}).listen(8000, "127.0.0.1", () => console.log("Local demo: " + origin + "/studio-rental.html — sample availability; no emails or payments"));
