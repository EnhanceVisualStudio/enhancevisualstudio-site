import fs from "node:fs";
import assert from "node:assert/strict";
const origin = "http://127.0.0.1:8792",
  base = origin + "/api/gallery/";
let cookie = "";
async function call(route, body, expected = 200, staff = false) {
  const headers = { origin, "Content-Type": "application/json" };
  if (staff) headers.cookie = cookie;
  const r = await fetch(base + route, {
    method: body ? "POST" : "GET",
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (route === "login" && r.ok)
    cookie = r.headers.get("set-cookie").split(";")[0];
  assert.equal(r.status, expected, route.split("?")[0]);
  return r.json();
}
const admin = (path, body, status = 200) =>
  call("admin/" + path, body, status, true);
await call("login", {
  code: fs.readFileSync(process.env.EVS_PREVIEW_DIR + "/admin.txt", "utf8"),
});
let a = {
  title: "Policy test",
  visibility: "private",
  live: true,
  downloads: false,
};
await admin("save", a, 400);
const usage = (await admin("list")).used;
a.event = "2026-02-18";
a.visibility = "public";
a.live = false;
const { id } = await admin("save", a);
a.id = id;
const share = (await admin("list")).albums.find((x) => x.id === id).share;
const route = "?a=" + share,
  listed = async () => (await call("list")).some((x) => x.share === share);
assert(!(await listed()));
await call("album" + route, null, 404);
await call("cover" + route, null, 404);
const body = {
  sizes: [8, 8, 8],
  name: "test.jpg",
  fingerprint: "a".repeat(64),
};
const p = await admin("reserve" + route, body);
const put = async (u, status = 200) =>
  assert.equal(
    (
      await fetch(origin + u, {
        method: "PUT",
        headers: { origin, "Content-Type": "image/jpeg" },
        body: new Uint8Array([255, 216, 255, 1, 2, 3, 255, 217]),
      })
    ).status,
    status,
  );
await put(p.urls[0] + "x", 403);
await put(p.urls[0]);
const media = route + "&p=" + p.id;
await admin("finish" + media, {}, 400);
const retry = await admin("reserve" + route, body);
assert.equal(retry.id, p.id);
assert.equal(retry.urls[0], null);
await put(retry.urls[1]);
await put(retry.urls[2]);
await admin("finish" + media, {});
assert.equal((await admin("reserve" + route, body)).done, true);
assert.equal((await admin("list")).used, usage + 24);
a.live = true;
await admin("save", a);
await call("album" + route);
await call("ticket" + media, {}, 403);
await admin("save", { ...a, visibility: "public", downloads: true });
assert(await listed());
let { token } = await call("ticket" + media, {});
let get = () =>
  fetch(
    base + "media" + media + "&k=original&sig=" + encodeURIComponent(token),
  );
assert.equal((await get()).status, 200);
await admin("save", { ...a, downloads: true });
assert.equal((await get()).status, 403);
await admin("save", { ...a, visibility: "public", expires: 1 });
assert(!(await listed()));
await call("album" + route, null, 404);
await call("media" + media + "&k=thumb", null, 404);
await admin("save", { ...a, visibility: "private", pass: crypto.randomUUID() });
const entry = (await call("list")).find((x) => x.share === share);
assert(entry.locked && entry.count === 1);
assert.deepEqual(Object.keys(entry).sort(), [
  "count",
  "event",
  "locked",
  "share",
  "title",
]);
const cover = await fetch(base + "cover" + route);
assert.equal(cover.status, 200);
assert.equal(cover.headers.get("content-type"), "image/jpeg");
assert.match(cover.headers.get("cache-control"), /no-store/);
for (const suffix of ["&p=" + p.id, "&k=original", "&k=preview", "&a=" + share])
  await call("cover" + route + suffix, null, 404);
for (const k of ["thumb", "preview", "original"])
  await call("media" + media + "&k=" + k, null, 401);
await call("ticket" + media, {}, 401);
await call("album" + route, null, 401);
await admin("remove" + media, {}, 400);
for (let i = 0; i < 7; i++)
  await call("unlock" + route, { pass: "incorrect" }, i < 6 ? 401 : 429);
await admin("hide" + route, {});
assert(!(await listed()));
await call("cover" + route, null, 404);
await admin("remove" + media, {});
await admin("remove" + route, {});
assert.equal((await admin("list")).used, usage);
console.log(
  "PASS private publish guard, guest access, public and private directory, cover isolation, signed PUT, retry, dedupe, download permission, invalidation, expiry, throttling, deletion and quota release",
);
