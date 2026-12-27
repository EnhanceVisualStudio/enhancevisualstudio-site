import {
  studio,
  validDate,
  toUTC,
  timeLabel,
} from "../assets/studio-schedule.mjs";
import { durationFor } from "../assets/photo-schedule.mjs";
import { catalog } from "../assets/booking-catalog.mjs";
import { calendarStarts, syncPhoto } from "./calendar.mjs";
import { sendReceipt } from "./confirmations.mjs";

export async function capturePhoto(env, id, data) {
  const {
    name,
    email,
    service,
    package: pack,
    location,
    preferredDate,
    time,
    alternateDate,
    alternateTime,
    sessionMinutes,
  } = data;
  const details = {
    name,
    email,
    service: catalog.services[service],
    package: catalog.packages[pack],
    location,
    preferredDate,
    time,
    alternateDate,
    alternateTime,
    minutes: durationFor(pack, sessionMinutes),
  };
  await env.STUDIO_DB.prepare(
    "INSERT INTO photo_sessions(id,details) VALUES(?,?)",
  )
    .bind(id, JSON.stringify(details))
    .run();
}
export async function photoAdmin(
  req,
  env,
  db,
  reply,
  ctx,
  check = calendarStarts,
) {
  const q = new URL(req.url).searchParams;
  if (req.method === "GET") {
    const status = q.get("status") || "pending",
      offset = Number(q.get("offset"));
    if (
      !["pending", "confirmed", "cancelled"].includes(status) ||
      !Number.isSafeInteger(offset) ||
      offset < 0
    )
      return reply({ error: "Invalid filter" }, 400);
    const { results } = await db
      .prepare(
        "SELECT * FROM photo_sessions WHERE status=? ORDER BY created DESC,id LIMIT 21 OFFSET ?",
      )
      .bind(status, offset)
      .all();
    return reply({
      calendar: !!env.PHOTO_CALENDAR_ID,
      rows: results
        .slice(0, 20)
        .map((r) => ({ ...r, details: JSON.parse(r.details) })),
      more: results.length > 20,
    });
  }
  const { id, revision, action, day, start, minutes, siteOnly } =
    await req.json();
  const conflict = () =>
    reply(
      {
        error:
          "Session changed or time unavailable. Refresh and check the current details.",
      },
      409,
    );
  if (
    !/^EVS-[A-F0-9]{8}-[A-F0-9]{4}$/.test(id) ||
    !Number.isSafeInteger(revision)
  )
    return conflict();
  const row = await db
    .prepare("SELECT * FROM photo_sessions WHERE id=? AND revision=?")
    .bind(id, revision)
    .first();
  if (!row) return conflict();
  if (action === "retry") {
    const ok = await db
      .prepare(
        "UPDATE photo_sessions SET due=unixepoch(),attempts=0 WHERE id=? AND revision=? AND sent IS NULL AND attempts>=5 AND due<=unixepoch() RETURNING id",
      )
      .bind(id, revision)
      .first();
    if (!ok) return conflict();
  } else {
    if (
      row.status === "cancelled" ||
      !["cancel", row.status === "pending" ? "confirm" : "reschedule"].includes(
        action,
      )
    )
      return conflict();
    if (
      !env.PHOTO_CALENDAR_ID &&
      (siteOnly !== true || (row.synced === 1 && row.day))
    )
      return reply({ error: "Calendar not connected. Refresh first." }, 409);
    const cancel = action === "cancel";
    if (!cancel) {
      if (
        !validDate(day) ||
        !Number.isInteger(start) ||
        start % 30 ||
        start < 480 ||
        !Number.isInteger(minutes) ||
        !(minutes === 45 || durationFor("custom", minutes)) ||
        start + minutes > 1200 ||
        toUTC(day, start) * 1000 <= Date.now()
      )
        return reply(
          { error: "Choose a future time within 8 am–8 pm Pacific." },
          400,
        );
      if (!(await check(day, minutes, [start], env)).includes(start))
        return conflict();
    }
    try {
      const changed = await db
        .prepare(
          `UPDATE photo_sessions SET status=?,day=?,start=?,minutes=?,revision=revision+1,action=?,synced=?,sent=NULL,due=unixepoch(),attempts=0
 WHERE id=? AND revision=? AND (revision=0 OR sent IS NOT NULL OR (synced>0 AND attempts>=5 AND due<=unixepoch())) RETURNING id`,
        )
        .bind(
          cancel ? "cancelled" : "confirmed",
          cancel ? row.day : day,
          cancel ? row.start : start,
          cancel ? row.minutes : minutes,
          action,
          !env.PHOTO_CALENDAR_ID ? 2 : Number(cancel && !row.day),
          id,
          revision,
        )
        .first();
      if (!changed) return conflict();
    } catch (e) {
      if (String(e).includes("UNIQUE")) return conflict();
      throw e;
    }
  }
  ctx.waitUntil(processPhoto(env, id));
  return reply({ ok: true });
}

export async function processPhoto(
  env,
  target = null,
  sync = syncPhoto,
  send = sendReceipt,
) {
  if (!env.STUDIO_DB || env.STUDIO_PREVIEW === "true") return;
  const db = env.STUDIO_DB.withSession("first-primary");
  const row = await db
    .prepare(
      `UPDATE photo_sessions SET attempts=attempts+1,due=unixepoch()+180
 WHERE id=(SELECT id FROM photo_sessions WHERE due<=unixepoch() AND attempts<5 AND (? IS NULL OR id=?) ORDER BY due LIMIT 1) RETURNING *`,
    )
    .bind(target, target)
    .first();
  if (!row) return;
  const { id, revision, attempts, day, start, minutes } = row;
  const update = (sql) =>
    db
      .prepare(
        "UPDATE photo_sessions SET " +
          sql +
          " WHERE id=? AND revision=? AND attempts=? RETURNING id",
      )
      .bind(id, revision, attempts)
      .first();
  try {
    if (!row.synced) {
      await sync(env, row);
      if (!(await update("synced=1"))) return;
    }
    if (!env.MAIL_REFRESH_TOKEN && send === sendReceipt) throw Error();
    const { email } = JSON.parse(row.details);
    const title = {
      confirm: "Photography session confirmed",
      reschedule: "Photography session rescheduled",
      cancel: day
        ? "Photography session cancelled"
        : "Photography request cancelled",
    }[row.action];
    const text = [
      title + ".",
      "Reference: " + id,
      day
        ? day +
          " · " +
          timeLabel(start) +
          " – " +
          timeLabel(start + minutes) +
          " Pacific time"
        : "",
      row.action === "cancel"
        ? "This request is closed."
        : "Reply to this email to coordinate location and arrival details.",
      "Enhance Visual Studio\r\nPose. Click. Enhance",
    ]
      .filter(Boolean)
      .join("\r\n\r\n");
    await send(env, email, id, title, text);
    await update("sent=unixepoch(),due=NULL");
  } catch {
    console.error("Photo sync or delivery failed", id, attempts);
  }
}
