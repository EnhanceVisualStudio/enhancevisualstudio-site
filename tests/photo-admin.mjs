import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFile } from "node:fs/promises";
import { handleStudio } from "../worker/studio-rental.mjs";
import {
  studio,
  toUTC,
  availableStarts,
  slotKeys,
  rentalAmount,
  pacificDate,
  addDays,
} from "../assets/studio-schedule.mjs";

const sqlite = new DatabaseSync(":memory:");
sqlite.exec(
  await readFile(
    new URL("../worker/studio-schema.sql", import.meta.url),
    "utf8",
  ),
);
function statement(sql, args = []) {
  return {
    sql,
    args,
    bind(...values) {
      return statement(sql, values);
    },
    async first() {
      return sqlite.prepare(sql).get(...args) ?? null;
    },
    async all() {
      return { results: sqlite.prepare(sql).all(...args) };
    },
    async run() {
      return sqlite.prepare(sql).run(...args);
    },
  };
}
import {
  capturePhoto,
  photoAdmin,
  processPhoto,
} from "../worker/photo-admin.mjs";
sqlite.exec(
  await readFile(new URL("../worker/photo-admin.sql", import.meta.url), "utf8"),
);
const db = { prepare: statement, withSession: () => db },
  env = {
    STUDIO_DB: db,
    PHOTO_CALENDAR_ID: "example@group.calendar.google.com",
    STUDIO_PREVIEW: "true",
  };
const id = "EVS-ABCDEF01-ABCD",
  day = "2031-04-03",
  start = 600,
  minutes = 45;
await capturePhoto(env, id, {
  name: "Sample",
  email: "test@example.com",
  package: "essential",
});
const reply = (data, status = 200) => status;
async function act(action, revision, fields = {}, busy = false) {
  return photoAdmin(
    new Request("https://example.com", {
      method: "POST",
      body: JSON.stringify({
        action,
        id,
        revision,
        day,
        start,
        minutes,
        ...fields,
      }),
    }),
    env,
    db,
    reply,
    { waitUntil() {} },
    async () => (busy ? [] : [fields.start ?? start]),
  );
}
const slots = () =>
  sqlite.prepare("SELECT count(*) n FROM studio_slots").get().n;
const sent = [],
  sync = [],
  work = async (fail = false) =>
    processPhoto(
      { ...env, STUDIO_PREVIEW: "false" },
      null,
      async (e, r) => {
        if (fail) throw Error();
        sync.push(r.action);
      },
      async (e, email, ref, title, text) => sent.push(text),
    );
assert.equal(await act("confirm", 0, {}, true), 409);
sqlite.exec(
  "INSERT INTO studio_slots VALUES('2031-04-03/660','2031-04-03',660,NULL,'occupied')",
);
assert.equal(await act("confirm", 0), 409);
sqlite.exec("DELETE FROM studio_slots");
assert.equal(await act("confirm", 0), 200);
assert.equal(slots(), 3);
assert.equal(await act("cancel", 0), 409);
await work();
assert.equal(sent.length, 1);
assert.equal(await act("reschedule", 1, { start: 630 }), 200);
assert.equal(slots(), 4);
await work(true);
assert.equal(sent.length, 1);
assert.equal(slots(), 4);
sqlite.exec("UPDATE photo_sessions SET due=0");
await work();
assert.equal(slots(), 3);
assert.equal(await act("cancel", 2), 200);
await work();
assert.equal(slots(), 0);
assert.deepEqual(sync, ["confirm", "reschedule", "cancel"]);
assert.equal(sent.length, 3);
assert.match(sent[1], /10:30/);
assert.match(sent[2], /cancelled/);
delete env.PHOTO_CALENDAR_ID;
await capturePhoto(env, "EVS-12345678-1234", {
  name: "Minimal",
  email: "test@example.com",
});
const local = { id: "EVS-12345678-1234", siteOnly: true };
assert.equal(await act("confirm", 0, { ...local, siteOnly: false }), 409);
assert.equal(await act("confirm", 0, local), 200);
await work();
assert.equal(slots(), 3);
assert.equal(await act("reschedule", 1, { ...local, start: 660 }), 200);
await work();
assert.equal(slots(), 3);
assert.equal(await act("cancel", 2, local), 200);
await work();
assert.equal(sync.length, 3);
assert.equal(sent.length, 6);
assert.equal(slots(), 0);
const pair = await crypto.subtle.generateKey(
  {
    name: "RSASSA-PKCS1-v1_5",
    modulusLength: 2048,
    publicExponent: new Uint8Array([1, 0, 1]),
    hash: "SHA-256",
  },
  true,
  ["sign", "verify"],
);
env.GOOGLE_CALENDAR_SERVICE_ACCOUNT = JSON.stringify({
  private_key_id: "test",
  client_email: "test@evs-test.iam.gserviceaccount.com",
  private_key: Buffer.from(
    await crypto.subtle.exportKey("pkcs8", pair.privateKey),
  ).toString("base64"),
});
const originalFetch = globalThis.fetch;
globalThis.fetch = async (url, options) => {
  if (url === "https://oauth2.googleapis.com/token") {
    const claims = JSON.parse(
      Buffer.from(options.body.get("assertion").split(".")[1], "base64url"),
    );
    assert.equal(
      claims.scope,
      "https://www.googleapis.com/auth/calendar.events",
    );
    return Response.json({
      access_token: "mock",
      token_type: "Bearer",
      expires_in: 3600,
    });
  }
  assert(
    url.startsWith(
      "https://www.googleapis.com/calendar/v3/calendars/example%40group.calendar.google.com/events",
    ),
  );
  if (options.method === "GET")
    return saved
      ? Response.json({ ...saved, etag: "mock" })
      : new Response(null, { status: 404 });
  mutations.push(options.method);
  if (options.method !== "POST")
    assert.equal(options.headers["If-Match"], "mock");
  saved = options.body ? JSON.parse(options.body) : null;
  return Response.json({});
};
let saved;
const mutations = [];
const { syncPhoto } = await import("../worker/calendar.mjs");
env.PHOTO_CALENDAR_ID = "example@group.calendar.google.com";
const event = { id, day, start, minutes, revision: 1, action: "confirm" };
await syncPhoto(env, event);
assert.equal(saved.start.dateTime, "2031-04-03T17:00:00.000Z");
assert.equal(saved.visibility, "private");
await syncPhoto(env, event);
await syncPhoto(env, {
  ...event,
  revision: 2,
  action: "reschedule",
  day: "2031-01-04",
});
assert.equal(saved.start.dateTime, "2031-01-04T18:00:00.000Z");
await syncPhoto(env, { ...event, revision: 3, action: "cancel" });
assert.deepEqual(mutations, ["POST", "PATCH", "DELETE"]);
globalThis.fetch = originalFetch;
