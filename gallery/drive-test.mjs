import { drive } from "./drive.mjs";
import { DatabaseSync } from "node:sqlite";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const sqlite = new DatabaseSync(":memory:");
sqlite.exec(readFileSync(new URL("schema.sql", import.meta.url), "utf8"));
const db = {
  prepare: (s) => ({
    bind: (...params) => ({
      first: () => sqlite.prepare(s).get(...params),
      run: () => sqlite.prepare(s).run(...params),
    }),
  }),
};
let limit = 15e9,
  usage = 2_030_000_000,
  shared = false,
  denied = false,
  body = null,
  writes = 0,
  badHost = false;
const folder = "private-test-folder",
  file = "test-generated-file";
const test = {
  DRIVE_FOLDER: folder,
  DRIVE_CLIENT_ID: "mock",
  DRIVE_CLIENT_SECRET: "mock",
  DRIVE_REFRESH_TOKEN: "mock",
};
const store = drive(test, db, async (url, opts) => {
  assert.equal(opts.redirect, "manual");
  const u = new URL(url);
  if (u.hostname === "oauth2.googleapis.com")
    return Response.json({ access_token: "mock", expires_in: 3600 });
  assert.equal(u.hostname, "www.googleapis.com");
  assert.equal(opts.headers.Authorization, "Bearer mock");
  if (denied) return new Response(null, { status: 429 });
  if (u.pathname.endsWith("/about"))
    return Response.json({ storageQuota: { limit, usage } });
  if (u.pathname.endsWith(folder))
    return Response.json({
      mimeType: "application/vnd.google-apps.folder",
      shared,
      trashed: false,
      ownedByMe: true,
    });
  if (u.pathname.endsWith("generateIds")) return Response.json({ ids: [file] });
  if (u.pathname.endsWith(file)) {
    if (!body) return new Response(null, { status: 404 });
    if (opts.method === "DELETE") {
      body = null;
      return new Response(null, { status: 204 });
    }
    if (u.searchParams.get("alt")) return new Response(body);
    return Response.json({
      size: body.length,
      shared,
      parents: [folder],
      mimeType: "image/jpeg",
      trashed: false,
    });
  }
  if (opts.method === "POST") {
    assert.equal(JSON.parse(opts.body).id, file);
    return new Response(null, {
      headers: {
        location: badHost
          ? "https://example.invalid/"
          : u.origin + u.pathname + "?upload_id=mock",
      },
    });
  }
  assert.equal(opts.method, "PUT");
  writes++;
  body = opts.body;
  return Response.json({ id: file, size: body.length });
});
const data = new Uint8Array([255, 216, 255, 1, 2, 255, 217]),
  name = "sample/original",
  put = () => store.put(name, data, { size: data.length });
assert.equal((await store.quota()).available, 7_970_000_000);
limit = 15 * 1024 ** 3;
usage = 2_176_117_846;
const quota = await store.quota();
assert.equal(quota.free, 13_930_009_514);
assert.equal(quota.reserve, 5_000_000_000);
assert.equal(Math.min(8e9, quota.available), 8e9);
usage = limit - 5e9 + 1;
assert.equal((await store.quota()).available, 0);
limit = 15e9;
usage = 10e9;
await assert.rejects(put, (e) => e.status === 409);
usage = 2e9;
shared = true;
await assert.rejects(put);
shared = false;
badHost = true;
await assert.rejects(put);
badHost = false;
await put();
await put();
assert.equal(writes, 1);
assert.deepEqual(
  new Uint8Array(
    await new Response((await store.get(name)).body).arrayBuffer(),
  ),
  data,
);
shared = true;
await assert.rejects(store.get(name));
shared = false;
denied = true;
await assert.rejects(put);
await assert.rejects(store.get(name));
denied = false;
await store.delete([name]);
assert.equal(await store.head(name), null);
console.log(
  "PASS mock Google Drive quota, private folder, URL guard, idempotent upload, byte integrity, fail closed, deletion",
);
