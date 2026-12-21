import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFile } from "node:fs/promises";
import { handleStudio } from "../worker/studio-rental.mjs";
import { studio, toUTC, availableStarts, slotKeys, rentalAmount, pacificDate, addDays } from "../assets/studio-schedule.mjs";

const sqlite = new DatabaseSync(":memory:");
sqlite.exec(await readFile(new URL("../worker/studio-schema.sql", import.meta.url), "utf8"));
function statement(sql, args = []) {
  return {
    sql, args,
    bind(...values) { return statement(sql, values); },
    async first() { return sqlite.prepare(sql).get(...args) ?? null; },
    async all() { return { results: sqlite.prepare(sql).all(...args) }; },
    async run() { return sqlite.prepare(sql).run(...args); },
  };
}
const db = {
  prepare: statement,
  withSession(value) { assert.equal(value, "first-primary"); return this; },
  async batch(statements) {
    sqlite.exec("BEGIN");
    try { const result = statements.map(s => sqlite.prepare(s.sql).run(...s.args)); sqlite.exec("COMMIT"); return result; }
    catch (e) { sqlite.exec("ROLLBACK"); throw e; }
  },
};
const ORIGIN = "https://www.enhancevisualstudio.com";
let sent = [];
const env = { STUDIO_BOOKING_ENABLED: "true", STUDIO_DB: db, ALLOWED_ORIGINS: ORIGIN,
  BOOKING_FROM: "bookings@enhancevisualstudio.com", INQUIRY_LIMITER: { limit: async () => ({ success: true }) },
  EMAIL: { send: async m => { sent.push(m); return { messageId: "mock-only" }; } },

};
// Exercise service-account signing and the real free/busy parser offline.
const pair=await crypto.subtle.generateKey({name:"RSASSA-PKCS1-v1_5",modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:"SHA-256"},true,["sign","verify"]);
env.GOOGLE_CALENDAR_SERVICE_ACCOUNT=JSON.stringify({private_key_id:"test",client_email:"test@evs-test.iam.gserviceaccount.com",private_key:Buffer.from(await crypto.subtle.exportKey("pkcs8",pair.privateKey)).toString("base64")});
let busy=[];
const originalFetch=globalThis.fetch;
globalThis.fetch=async (url,options)=>{
  if(url==="https://oauth2.googleapis.com/token"){
    const claims=JSON.parse(Buffer.from(options.body.get("assertion").split(".")[1],"base64url"));
    assert.equal(claims.scope,"https://www.googleapis.com/auth/calendar.events.freebusy");
    return Response.json({access_token:"mock",token_type:"Bearer",expires_in:3600});
  }
  assert.equal(url,"https://www.googleapis.com/calendar/v3/freeBusy");
  const {timeMin,timeMax,timeZone,items}=JSON.parse(options.body);
  assert.equal(timeZone,"America/Los_Angeles");
  assert.deepEqual(items,[{id:"bookenhancevisualstudio@gmail.com"}]);
  return Response.json({kind:"calendar#freeBusy",timeMin,timeMax,calendars:{[items[0].id]:busy?{busy}:{errors:[{reason:"notFound"}]}}});
};
const day = addDays(pacificDate(), 10);
const payload = (overrides = {}) => ({ requestId: crypto.randomUUID(), name: "Local rental test", email: "test@example.invalid", phone: "", people: "2",
  message: "A local test portrait session.", paymentMethod: "majority", date: day, start: 600, duration: 120, agreement: "on", website: "", ...overrides });
const post = (data, overrides = {}) => new Request(ORIGIN + "/api/studio/reservations", {
  method: "POST", headers: { Origin: ORIGIN, "Content-Type": "application/json", "CF-Connecting-IP": "192.0.2.1", ...overrides.headers }, body: typeof data === "string" ? data : JSON.stringify(data),
});
const availability = (date = day, duration = 120) => new Request(ORIGIN + `/api/studio/availability?date=${date}&duration=${duration}`);
let checks = 0;
async function check(request, code, bindings = env) {
  const response = await handleStudio(request, bindings);
  assert.equal(response.status, code);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  checks++;
  return response.json();
}
try {
  assert.equal(rentalAmount(120), 10000);
  assert.equal(rentalAmount(150), 12500);
  assert.throws(() => rentalAmount(90));
  assert.throws(() => rentalAmount(121));
  assert.equal(toUTC("2027-01-15", 480), Date.parse("2027-01-15T16:00:00Z") / 1000);
  assert.equal(toUTC("2027-07-15", 480), Date.parse("2027-07-15T15:00:00Z") / 1000);
  assert.equal(toUTC("2027-03-14", 480), Date.parse("2027-03-14T15:00:00Z") / 1000);
  assert.equal(toUTC("2027-11-07", 480), Date.parse("2027-11-07T16:00:00Z") / 1000);
  checks += 8;
  const before = await check(availability(), 200);
  assert(before.starts.includes(600));
  assert(before.starts.includes(1080));
  assert(!before.starts.includes(1110));
  const first = payload();
  const reserved = await check(post(first), 201);
  assert.equal(reserved.amount, 10000);
  assert.equal(reserved.status, "pending");
  assert.equal(reserved.payment.recipient, "Raheim Romario D.");
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, "hello@enhancevisualstudio.com");
  assert.equal(sent[0].replyTo, first.email);
  assert(sent[0].text.includes("PENDING"));
  const {photographyTimes,checkPhotoRequest} = await import("../worker/photography.mjs");
  async function photo(date,pack,minutes=60,status=200){
    const response=await photographyTimes(new Request(ORIGIN+"/api/studio/photography?"+new URLSearchParams({date,package:pack,minutes})),env);
    assert.equal(response.status,status);
    return response.json();
  }
  const short=await photo(day,"essential");
  assert.equal(short.duration,45);
  assert(short.starts.includes(510) && short.starts.includes(750));
  assert(!short.starts.includes(540) && !short.starts.includes(720) && short.choices.includes(720));
  assert((await photo(day,"signature")).starts.includes(480));
  assert(!(await photo(day,"creative-campaign")).starts.includes(480));
  await photo(day,"custom",31,400);
  const inquiry={kind:"booking",preferredDate:day,time:"12:30",package:"essential"};
  assert.equal(await checkPhotoRequest(inquiry,env),undefined);
  assert.equal((await checkPhotoRequest({...inquiry,time:"12:00"},env))[0],409);
  const after = await check(availability(), 200);
  for (const start of [480, 510, 540, 570, 600, 630, 660, 690, 720]) assert(!after.starts.includes(start), "Overlap/cleanup must be unavailable: " + start);
  assert(after.starts.includes(750), "30 minutes after noon can start another rental");
  await check(post(payload({ start: 720 })), 409);
  const retry = await check(post(first), 201);
  assert.equal(retry.reference, reserved.reference);
  assert.equal(sent.length, 1, "Retry sends no duplicate notification");
  await check(post({ ...first, name: "Changed data" }), 409);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS count FROM studio_reservations").get().count, 1, "Failed slot batch rolls back reservation");
  const simultaneous = await Promise.all([check(post(payload({ start: 780 })), 201), check(post(payload({ start: 780 })), 409)]);
  assert.equal(simultaneous[0].status, "pending");
  assert.equal(reserved.payment.url,"https://pay.majority.com/pay/raheimruls");
  for (const method of ["bank","paypal","venmo","zelle"]) await check(post(payload({paymentMethod:method})),400);
  const invalid = [
    { duration: 90 }, { duration: "120" }, { start: 1199 }, { start: 1110 }, { start: 601 }, { start: "600" },
    { date: "2000-01-01" }, { date: "2027-02-30" }, { date: addDays(pacificDate(), 91) },
    { people: "0" }, { paymentMethod: "cash" }, { paymentMethod: "__proto__" }, { agreement: "" },
    { email: "test@example.com\nBcc: bad@example.com" }, { name: [] }, { message: "short" }, { website: "bot" }, { requestId: "guess" },
  ];
  for (const value of invalid) await check(post(payload(value)), 400);
  await check(post("{"), 400);
  await check(post(payload({ message: "a".repeat(9000) })), 413);
  await check(post(payload(), { headers: { Origin: "https://example.com" } }), 403);
  await check(post(payload(), { headers: { "Content-Type": "text/plain" } }), 415);
  await check(availability(day, 90), 400);
  await check(availability("2027-02-30"), 400);
  await check(new Request(ORIGIN + "/api/studio/reservations"), 405);
  await check(new Request(ORIGIN + "/api/studio/missing"), 404);
  for (const missing of [{ STUDIO_BOOKING_ENABLED: "false" }, { STUDIO_DB: null }, { BOOKING_FROM: "" }, { EMAIL: null }]) await check(availability(), 503, { ...env, ...missing });
  await check(availability(), 429, { ...env, INQUIRY_LIMITER: { limit: async () => ({ success: false }) } });
  const failureData = payload({ date: addDays(day, 5) });
  await check(post(failureData), 503, { ...env, EMAIL: { send: async () => { throw Error("PRIVATE ERROR"); } } });
  const retryNotification = await check(post(failureData), 201);
  assert.equal(retryNotification.status, "pending");
  const pending = await check(post({...first,status:"confirmed",paid:true}),201);
  assert.equal(pending.status,"pending");
  const update = sqlite.prepare("UPDATE studio_reservations SET status=? WHERE id=? AND status='pending' AND amount_cents=?");
  assert.equal(update.run("confirmed",reserved.reference,5000).changes,0);
  assert.equal(update.run("confirmed",reserved.reference,10000).changes,1);
  const confirmed = await check(post(first),201);
  assert.equal(confirmed.status,"confirmed");
  assert.equal(confirmed.payment.url,undefined);
  assert.throws(()=>sqlite.prepare("UPDATE studio_reservations SET status='cancelled' WHERE id=?").run(reserved.reference));
  await check(post(payload()),409);
  assert.equal(update.run("cancelled",retryNotification.reference,10000).changes,1);
  await check(post(failureData),409);
  await check(post({...failureData,requestId:crypto.randomUUID()}),201);
  const outage = {...env,GOOGLE_CALENDAR_SERVICE_ACCOUNT:undefined};
  await check(availability(),503,outage);
  await check(post(payload({date:addDays(day,8)})),503,outage);
  const freshDay=addDays(day,12);
  busy=[{start:new Date(toUTC(freshDay,630)*1000).toISOString(),end:new Date(toUTC(freshDay,720)*1000).toISOString()}];
  const free=(await check(availability(freshDay),200)).starts;
  assert(free.includes(480) && !free.includes(510) && !free.includes(720) && free.includes(750));
  assert(!(await photo(freshDay,"custom",120)).starts.includes(510));
  assert.equal((await checkPhotoRequest({...inquiry,alternateDate:freshDay,alternateTime:"11:00"},env))[0],409);
  busy[0].start=new Date(toUTC(freshDay,629)*1000).toISOString();
  await check(post(payload({date:freshDay,start:480})),409);
  busy=[{start:new Date(toUTC(freshDay,0)*1000).toISOString(),end:new Date(toUTC(freshDay,1440)*1000).toISOString()}];
  assert.deepEqual((await check(availability(freshDay),200)).starts,[]);
  busy=[{start:"invalid",end:"invalid"}];
  await check(availability(),503);
  busy=null;
  await photo(day,"essential",45,503);
  assert.equal((await checkPhotoRequest(inquiry,env))[0],503);
  await check(availability(),503);
  busy=[];
  // Staff blackout slots participate in the same uniqueness constraint.
  for (const key of slotKeys(addDays(day, 7), 480, 120)) sqlite.prepare("INSERT INTO studio_slots (slot, day, minute, block_label) VALUES (?, ?, ?, ?)").run(key, addDays(day, 7), Number(key.split("/")[1]), "Owner shoot");
  const blocked = await check(availability(addDays(day, 7)), 200);
  assert(!blocked.starts.includes(480));
  await check(post(payload({ date: addDays(day, 7), start: 480 })), 409);
  // Holds have no automatic expiry: a late manual payment cannot collide with a new booking.
  assert(!availableStarts(day, 120, slotKeys(day, 600, 120), 0).includes(600));
  assert.equal(studio.bufferMinutes, 30);
  console.log(JSON.stringify({ ok: true, checks, realSQLite: true, mockedEmails: sent.length, externalPayments: 0 }));
} finally { globalThis.fetch=originalFetch; sqlite.close(); }
