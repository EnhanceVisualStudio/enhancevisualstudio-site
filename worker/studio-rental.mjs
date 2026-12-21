import { calendarStarts } from "./calendar.mjs";
import { studio, validDate, pacificDate, addDays, availableStarts, rentalAmount, slotKeys, timeLabel } from "../assets/studio-schedule.mjs";

const INBOX = "hello@enhancevisualstudio.com";
const METHODS = { majority: "MAJORITY" };
const UNAVAILABLE = "Studio booking is temporarily unavailable. Please email " + INBOX + ".";
const json = (status, body, headers = {}) => Response.json(body, { status,
  headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...headers } });
const fail = (status, error, headers) => json(status, { ok: false, error }, headers);

function validate(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw Error("Complete your reservation details.");
  const lengths = { requestId: 36, name: 120, email: 254, phone: 30, people: 4, message: 1400, paymentMethod: 8, date: 10, agreement: 3, website: 200 };
  const data = {};
  for (const [key, limit] of Object.entries(lengths)) {
    const value = input[key] ?? "";
    if (typeof value !== "string" || value.length > limit ||
        (key === "message" ? /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/ : /[\x00-\x1f\x7f]/).test(value)) throw Error("Check your reservation details.");
    data[key] = value.trim();
  }
  if (!/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(data.requestId) || data.website) throw Error("This reservation could not be accepted.");
  if (!data.name || !/^[^\s@<>(),:;"\x00-\x1f]+@[a-z\d-]+(?:\.[a-z\d-]+)+$/i.test(data.email)) throw Error("Enter your name and a valid email address.");
  if (!/^[1-9]\d{0,3}$/.test(data.people) || data.message.length < 10) throw Error("Enter your crew size and at least 10 characters about your shoot.");
  if (!Object.hasOwn(METHODS, data.paymentMethod) || data.agreement !== "on") throw Error("Choose a payment method and accept the reservation notice.");
  data.start = input.start;
  data.duration = input.duration;
  rentalAmount(data.duration);
  if (!Number.isInteger(data.start)) throw Error("Choose an available starting time.");
  validateDay(data.date);
  return data;
}

function validateDay(day) {
  const today = pacificDate();
  if (!validDate(day) || day < today || day > addDays(today, studio.advanceDays)) throw Error("Choose a valid date within the next 90 days.");
}

async function readInput(request) {
  const reader = request.body?.getReader();
  if (!reader) throw Error("Complete your reservation details.");
  const chunks = []; let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 8192) { await reader.cancel(); throw new RangeError("Reservation too large."); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size); let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
}

function paymentDetails(row, env) {
  const info = { method:"majority", label:"MAJORITY", recipient:"Raheim Romario D." };
  if (row.status !== "pending") return info;
  if (env.STUDIO_PREVIEW === "true") return {...info,instructions:"Test hold only. No payment is due. The live link will open MAJORITY."};
  return {...info,url:"https://pay.majority.com/pay/raheimruls",
    instructions:"Pay the full amount above in USD. Check the recipient and include your reference with the transfer if possible. Keep your reference. If you already paid, wait for the studio to verify receipt."};
}

function responseFor(row, env) {
  return { ok: true, reference: row.id, status: row.status, date: row.day,
    start: row.start_minute, duration: row.duration, amount: row.amount_cents,
    payment: paymentDetails(row, env),
    message: env.STUDIO_PREVIEW === "true" ? "Preview only. No real studio time was reserved." : row.status === "confirmed" ? "The studio has confirmed your reservation." :
      "Your time is held pending payment verification. The studio will confirm by email after verifying your payment. Sending a transfer does not automatically confirm your booking." };
}

async function notify(row, data, env) {
  if (row.notified_at || env.STUDIO_PREVIEW === "true") return;
  const text = ["New Enhance Visual Studio rental reservation", "Reference: " + row.id,
    "Status: PENDING — verify payment before confirming", "Name: " + data.name, "Email: " + data.email,
    "Phone: " + (data.phone || "Not supplied"), "Date: " + data.date,
    "Pacific time: " + timeLabel(data.start) + " – " + timeLabel(data.start + data.duration),
    "Duration: " + data.duration / 60 + " hours", "Rental total: $" + (row.amount_cents / 100).toFixed(2),
    "Payment method: " + METHODS[data.paymentMethod], "People: " + data.people,
    "Reservation notice accepted: yes", "", data.message,
    "", "Confirm payment in the receiving account. A screenshot or customer statement is not payment verification.",
    "This pending reservation blocks the selected time and its 30-minute cleanup buffer until staff confirm or cancel it.",
  ].join("\n");
  const receipt = await env.EMAIL.send({ from: env.BOOKING_FROM, to: INBOX, replyTo: data.email,
    subject: row.id + " New Enhance Visual Studio rental reservation", text });
  if (!receipt?.messageId) throw Error("Notification unconfirmed");
  await env.STUDIO_DB.prepare("UPDATE studio_reservations SET notified_at = ? WHERE id = ?")
    .bind(Math.floor(Date.now() / 1000), row.id).run();
}

export async function handleStudio(request, env, checkCalendar = calendarStarts) {
  const url = new URL(request.url);
  const availability = url.pathname === "/api/studio/availability";
  const reserve = url.pathname === "/api/studio/reservations";
  if (!availability && !reserve) return fail(404, "Endpoint not found.");
  const method = availability ? "GET" : "POST";
  if (request.method !== method) return fail(405, "Use " + method + " for this endpoint.", { Allow: method });
  // No invented availability or payment acceptance when setup is incomplete.
  if (env.STUDIO_BOOKING_ENABLED !== "true" || !env.STUDIO_DB || !env.INQUIRY_LIMITER ||
      !env.EMAIL?.send || !env.BOOKING_FROM) return fail(503, UNAVAILABLE);
  const origins = (env.ALLOWED_ORIGINS || "").split(",").map(value => value.trim());
  const origin = request.headers.get("Origin");
  if ((reserve && !origins.includes(origin)) || (origin && !origins.includes(origin))) return fail(403, "This origin is not allowed.");
  if (reserve && request.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase() !== "application/json") return fail(415, "Send JSON reservation details.");
  try {
    const limit = await env.INQUIRY_LIMITER.limit({ key: (availability ? "studio-read:" : "studio-reserve:") + (request.headers.get("CF-Connecting-IP") || "unknown") });
    if (!limit.success) return fail(429, "Please wait a minute before trying again.", { "Retry-After": "60" });
    // Avoid stale replicas when showing availability or checking a retry.
    const db = env.STUDIO_DB.withSession ? env.STUDIO_DB.withSession("first-primary") : env.STUDIO_DB;
    if (availability) {
      const day = url.searchParams.get("date");
      const duration = Number(url.searchParams.get("duration"));
      try { validateDay(day); rentalAmount(duration); } catch (e) { return fail(400, e.message); }
      const { results } = await db.prepare("SELECT slot FROM studio_slots WHERE day = ?").bind(day).all();
      return json(200, { ok: true, date: day, duration, amount: rentalAmount(duration),
        starts: await checkCalendar(day, duration, availableStarts(day, duration, results.map(row => row.slot)), env), timeZone: studio.timeZone });
    }
    let data;
    try { data = validate(await readInput(request)); }
    catch (error) { return fail(error instanceof RangeError ? 413 : 400, error instanceof SyntaxError || error instanceof TypeError ? "Check your reservation details." : error.message); }
    const serialized = JSON.stringify(data);
    let row = await db.prepare("SELECT * FROM studio_reservations WHERE request_id = ?").bind(data.requestId).first();
    if (!row && !availableStarts(data.date,data.duration).includes(data.start)) return fail(400,"Choose a future time within studio hours.");
    if ((!row || row.status === "pending") && !(await checkCalendar(data.date,data.duration,[data.start],env)).includes(data.start)) {
      return fail(409, row ? "Availability changed. Do not pay. Contact the studio about your hold." : "This time was just reserved or blocked. Choose another time.");
    }
    if (row) {
      if (row.request_json !== serialized) return fail(409, "This request reference was already used. Refresh the page to start a new reservation.");
      if (row.status === "cancelled") return fail(409, "This reservation was cancelled. Refresh the page to start a new reservation.");
    } else {
      if (!availableStarts(data.date, data.duration).includes(data.start)) return fail(400, "Choose a future time within studio hours.");
      const id = "EVS-R-" + crypto.randomUUID().toUpperCase();
      const amount = rentalAmount(data.duration);
      const statements = [db.prepare("INSERT INTO studio_reservations (id, request_id, request_json, day, start_minute, duration, amount_cents, payment_method, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
        .bind(id, data.requestId, serialized, data.date, data.start, data.duration, amount, data.paymentMethod, Math.floor(Date.now() / 1000))];
      for (const key of slotKeys(data.date, data.start, data.duration)) statements.push(db.prepare("INSERT INTO studio_slots (slot, day, minute, reservation_id) VALUES (?, ?, ?, ?)")
        .bind(key, data.date, Number(key.split("/")[1]), id));
      try { await db.batch(statements); }
      catch (error) {
        // A unique slot constraint makes concurrent overlapping reservations atomic.
        if (!/UNIQUE constraint failed/i.test(error.message || "")) throw error;
        const duplicate = await db.prepare("SELECT * FROM studio_reservations WHERE request_id = ?").bind(data.requestId).first();
        if (duplicate?.request_json === serialized && duplicate.notified_at && duplicate.status !== "cancelled") return json(201,responseFor(duplicate,env));
        if (duplicate?.request_json === serialized) return fail(503,"Your time may be held. Retry with the same details.");
        return fail(409, "That time was just reserved. Check available times and choose another slot.");
      }
      row = { id, day: data.date, start_minute: data.start, duration: data.duration, amount_cents: amount, payment_method: data.paymentMethod, status: "pending" };
    }
    try { await notify(row, data, { ...env, STUDIO_DB: db }); }
    catch {
      return fail(503, "Your time may be held, but the studio notification could not be confirmed. Do not send payment. Retry without changing your details or email " + INBOX + " before starting again.");
    }
    return json(201, responseFor(row, env));
  } catch {
    console.error(JSON.stringify({ event: "evs_studio_booking_failure" }));
    return fail(503, UNAVAILABLE);
  }
}
