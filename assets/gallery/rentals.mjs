import { api, esc, page, say, safe, $ } from "./app.mjs";
import { timeLabel } from "../studio-schedule.mjs";
const route = "admin/rentals";
export async function rentals(signout) {
  page(
    "Studio rentals",
    `<div class="bar"><a href="/admin">Galleries</a><a href="#sessions">Photography sessions</a>${signout}</div>
 <p>Pacific time · Verify the full transfer in MAJORITY before confirming. The confirmation includes your private studio address.</p>
 <div class="bar" id="filters">${["Pending", "Confirmed", "Cancelled"].map((x) => `<button data-status="${x.toLowerCase()}">${x}</button>`).join("")}<button id="refresh">Refresh</button></div>
 <div id="rentals" aria-live="polite"></div>`,
  );
  const box = $("#rentals");
  let status = "pending",
    offset = 0,
    version = 0,
    saving = false;
  async function load() {
    const n = ++version;
    box.textContent = "Loading rentals…";
    $("#filters")
      .querySelectorAll("[data-status]")
      .forEach((b) =>
        b.setAttribute("aria-pressed", String(b.dataset.status === status)),
      );
    const { rows, more } = await api(
      route + "?status=" + status + "&offset=" + offset,
    );
    if (n !== version) return;
    box.innerHTML =
      (rows
        .map((r, i) => {
          const amount = (r.amount_cents / 100).toFixed(2);
          const state = r.sent_at
            ? "Sent to Gmail for delivery"
            : r.due
              ? "Queued · refresh to check"
              : r.attempts >= 5
                ? "Delivery uncertain · check Sent before retrying"
                : "No delivery recorded";
          return `<section class="usage">
 <small>${esc(r.day)} · ${timeLabel(r.start_minute)} – ${timeLabel(r.start_minute + r.duration)} PT</small>
 <h2>${esc(r.name)}</h2><strong>$${amount} USD · MAJORITY</strong>
 <p>${esc(r.email)}<br><small>${esc(r.id)}</small></p>
 ${status === "cancelled" ? "Unpaid hold released" : `<p>${status === "pending" ? "Payment instructions" : "Confirmation"} · ${state}</p>`}
 ${
   status === "pending"
     ? `<label>Amount received in MAJORITY (USD)<input id="amount${i}" inputmode="decimal" autocomplete="off" placeholder="Enter exact amount"></label>
 <div class="bar"><button class="button" data-row="${i}" data-action="confirm">Confirm &amp; email</button><button data-row="${i}" data-action="cancel">Cancel unpaid hold</button></div>`
     : status === "confirmed" && !r.due
       ? `<button data-row="${i}" data-action="resend">${r.sent_at ? "Resend" : "Send"} confirmation</button>`
       : ""
 }
 </section>`;
        })
        .join("") || `<p>No ${status} rentals on this page.</p>`) +
      `<div class="bar">${offset ? '<button id="previous">Previous</button>' : ""}${more ? '<button id="next">Next</button>' : ""}</div>`;
    box.querySelectorAll("[data-action]").forEach(
      (b) =>
        (b.onclick = safe(async () => {
          if (saving || n !== version) return;
          const { row, action } = b.dataset,
            r = rows[row],
            cents = r.amount_cents;
          if (action === "confirm") {
            const value = $("#amount" + row).value.trim();
            if (
              !/^\d+(\.\d{1,2})?$/.test(value) ||
              Math.round(Number(value) * 100) !== cents
            ) {
              $("#amount" + row).focus();
              return say("Enter the exact full payment received in MAJORITY.");
            }
          }
          const question =
            action === "cancel"
              ? "Verify no payment arrived. Cancel this unpaid hold and release the time?"
              : action === "confirm"
                ? "Have you verified full payment in MAJORITY? Confirm and email the private address?"
                : "Send another confirmation with the private address?";
          if (
            !confirm(
              [
                question,
                r.name,
                r.email,
                r.day +
                  " " +
                  timeLabel(r.start_minute) +
                  " PT · $" +
                  (cents / 100).toFixed(2),
                r.id,
              ].join("\n"),
            )
          )
            return;
          saving = true;
          b.disabled = true;
          try {
            await api(route, { id: r.id, cents, action, sentAt: r.sent_at });
            say(
              action === "cancel"
                ? "Unpaid hold released."
                : action === "confirm"
                  ? "Payment confirmed. Email queued."
                  : "Confirmation queued.",
            );
            await load();
          } finally {
            saving = false;
            b.disabled = false;
          }
        })),
    );
    for (const [id, step] of [
      ["previous", -20],
      ["next", 20],
    ])
      if ($("#" + id))
        $("#" + id).onclick = safe(async () => {
          offset += step;
          await load();
          $("#refresh").focus();
        });
  }
  $("#filters")
    .querySelectorAll("button")
    .forEach(
      (b) =>
        (b.onclick = safe(async () => {
          if (saving) return;
          if (b.dataset.status) {
            status = b.dataset.status;
            offset = 0;
          }
          await load();
        })),
    );
  await load();
}
