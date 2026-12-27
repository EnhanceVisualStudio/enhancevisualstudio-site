import { photoAdmin } from "./photo-admin.mjs";
import { deliverRental } from "./rental-mail.mjs";
const origin = "https://www.enhancevisualstudio.com";
const reply = (data, status = 200) =>
  Response.json(data, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex",
      "Cross-Origin-Resource-Policy": "same-origin",
    },
  });
export async function rentalAdmin(req, env, ctx) {
  try {
    const url = new URL(req.url),
      post = req.method === "POST";
    if (
      url.origin !== origin ||
      env.STUDIO_PREVIEW === "true" ||
      !env.ADMIN_AUTH ||
      (!post && req.method !== "GET") ||
      (post &&
        (req.headers.get("origin") !== origin ||
          req.headers.get("content-type") !== "application/json" ||
          !(
            Number(req.headers.get("content-length")) > 0 &&
            Number(req.headers.get("content-length")) <= 1024
          )))
    )
      return reply({ error: "Invalid request" }, 403);
    const cookie = req.headers
      .get("cookie")
      ?.match(/(?:^|; *)evsa=[^;]+/)?.[0]
      .replace(/^; */, "");
    const unauthorized = () =>
      reply({ error: "Sign in again to manage rentals." }, 401);
    if (!cookie) return unauthorized();
    // Validate the current, revocable admin session on every read and write.
    const auth = await env.ADMIN_AUTH.fetch(
      origin + "/api/gallery/admin/list",
      { headers: { cookie }, redirect: "manual" },
    );
    if (auth.status !== 200 || (await auth.json()).hosted !== true)
      return unauthorized();
    const db = env.STUDIO_DB.withSession("first-primary");
    if (url.pathname === "/api/gallery/admin/sessions") return await photoAdmin(req,env,db,reply,ctx);
    if (!post) {
      const status = url.searchParams.get("status") || "pending",
        offset = Number(url.searchParams.get("offset"));
      if (
        !["pending", "confirmed", "cancelled"].includes(status) ||
        !Number.isSafeInteger(offset) ||
        offset < 0
      )
        return reply({ error: "Invalid filter" }, 400);
      const { results } = await db
        .prepare(
          `SELECT r.id,r.day,r.start_minute,r.duration,r.amount_cents,r.status,
 json_extract(r.request_json,'$.name') AS name,json_extract(r.request_json,'$.email') AS email,
 m.sent_at,m.attempts,CASE WHEN m.attempts>=5 AND m.due<=unixepoch() THEN NULL ELSE m.due END AS due FROM studio_reservations r LEFT JOIN rental_mail m ON m.reservation_id=r.id AND m.phase=r.status
 WHERE r.status=? AND payment_method='majority' ORDER BY r.day DESC,r.start_minute DESC,r.id LIMIT 21 OFFSET ?`,
        )
        .bind(status, offset)
        .all();
      return reply({ rows: results.slice(0, 20), more: results.length > 20 });
    }
    const { id, action, cents, sentAt } = await req.json();
    if (
      !/^EVS-R-[A-F0-9-]{36}$/.test(id) ||
      !Number.isSafeInteger(cents) ||
      !["confirm", "cancel", "resend"].includes(action)
    )
      return reply({ error: "Check the reservation and amount." }, 400);
    let changed;
    if (action === "resend") {
      // One retry per displayed delivery, never replace a queued or leased send.
      if (sentAt !== null && !Number.isSafeInteger(sentAt))
        return reply({ error: "Refresh first." }, 400);
      changed = await db
        .prepare(
          `INSERT INTO rental_mail(reservation_id,phase)
 SELECT id,'confirmed' FROM studio_reservations WHERE id=? AND status='confirmed' AND amount_cents=? AND payment_method='majority'
 ON CONFLICT(reservation_id,phase) DO UPDATE SET due=unixepoch(),attempts=0,sent_at=NULL
 WHERE (due IS NULL OR (attempts>=5 AND due<=unixepoch())) AND sent_at IS ? AND (sent_at<=unixepoch()-60 OR (sent_at IS NULL AND attempts>=5))
 RETURNING reservation_id`,
        )
        .bind(id, cents, sentAt)
        .first();
    } else {
      // D1 triggers release the slots or queue the verified email atomically.
      changed = await db
        .prepare(
          `UPDATE studio_reservations SET status=? WHERE id=? AND status='pending'
 AND amount_cents=? AND payment_method='majority' RETURNING id`,
        )
        .bind(action === "confirm" ? "confirmed" : "cancelled", id, cents)
        .first();
    }
    if (!changed)
      return reply(
        {
          error:
            "No change. Check the amount and refresh. Allow one minute between emails.",
        },
        409,
      );
    if (action !== "cancel") ctx.waitUntil(deliverRental(env, fetch, id));
    return reply({ ok: true });
  } catch {
    return reply(
      { error: "Could not verify the result. Refresh before retrying." },
      503,
    );
  }
}
