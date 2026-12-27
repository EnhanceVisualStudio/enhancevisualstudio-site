import { api, esc, page, say, safe, $ } from "./app.mjs";
import { timeLabel, pacificDate } from "../studio-schedule.mjs";
import { clockValue } from "../photo-schedule.mjs";
const route = "admin/sessions";
export async function sessions(signout) {
  page(
    "Photography sessions",
    `<div class="bar"><a href="/admin">Galleries</a><a href="#rentals">Studio rentals</a>${signout}</div>
 <p>Pacific time · Requests stay open until you confirm or cancel. Manage session changes here to keep availability and email in sync.</p>
 <div id="filters" class="bar">${["Pending", "Confirmed", "Cancelled"].map((x) => `<button data-status="${x.toLowerCase()}">${x}</button>`).join("")}<button id="refresh">Refresh</button></div>
 <div id="sessions" aria-live="polite"></div>`,
  );
  const box = $("#sessions");
  let status = "pending",
    offset = 0,
    version = 0,
    saving = false;
  async function load() {
    const n = ++version;
    box.textContent = "Loading sessions…";
    $("#filters")
      .querySelectorAll("[data-status]")
      .forEach((b) =>
        b.setAttribute("aria-pressed", String(b.dataset.status === status)),
      );
    const { rows, more, calendar } = await api(
      route + "?status=" + status + "&offset=" + offset,
    );
    if (n !== version) return;
    box.innerHTML =
      (calendar
        ? ""
        : "<p>Google Calendar connection pending. No calendar changes will be made.</p>") +
      (rows
        .map((r, i) => {
          const d = r.details,
            active = r.status === "confirmed",
            current = r.day
              ? r.day +
                " · " +
                timeLabel(r.start) +
                " – " +
                timeLabel(r.start + r.minutes) +
                " PT"
              : "";
          const failed = r.attempts >= 5 && r.due && r.due * 1000 < Date.now();
          const editable =
            r.status !== "cancelled" &&
            (!r.revision || r.sent || (failed && r.synced));
          const time = active ? clockValue(r.start) : d.time || d.alternateTime;
          return `<section class="usage">
 <strong>${esc(d.service)} · ${esc(d.package)}</strong><h2>${esc(d.name)}</h2>
 <p>${esc(d.email)}<br>${esc(d.location)}<br><small>${esc(r.id)}</small></p>
 <p>Requested · ${esc(d.preferredDate || "Flexible")} ${esc(d.time)}${d.alternateDate ? "<br>Alternate · " + esc(d.alternateDate) + " " + esc(d.alternateTime) : ""}</p>
 <strong>${esc(current)}</strong>
 ${r.revision ? `<p>${r.synced ? (r.synced === 2 ? "Website only · " : r.day ? "Calendar updated · " : "") + (r.sent ? "Email sent" : "Email pending") : "Calendar update pending · email held"}</p>` : ""}
 ${failed ? '<button data-action="retry">Retry update</button>' : ""}
 ${
   editable
     ? `<label>Session date<input type="date" min="${pacificDate()}" value="${esc(r.day || d.preferredDate || d.alternateDate)}"></label>
 <label>Start time (Pacific)<select name="start"><option value="">Select time</option>${Array.from(
   { length: 24 },
   (_, i) => 480 + i * 30,
 )
   .map(
     (m) =>
       `<option value="${m}" ${clockValue(m) === time ? "selected" : ""}>${timeLabel(m)}</option>`,
   )
   .join("")}</select></label>
 <label>Duration<select name="minutes"><option value="">Select duration</option>${[30, 45, ...Array.from({ length: 23 }, (_, i) => 60 + i * 30)].map((m) => `<option value="${m}" ${m === (r.minutes || d.minutes) ? "selected" : ""}>${m} minutes</option>`).join("")}</select></label>
 <div class="bar"><button class="button" data-action="${active ? "reschedule" : "confirm"}">${active ? "Reschedule" : "Confirm"} &amp; email</button><button data-action="cancel">Cancel &amp; email</button></div>`
     : ""
 }
 </section>`;
        })
        .join("") || `<p>No ${status} sessions on this page.</p>`) +
      `<div class="bar">${offset ? '<button id="previous">Previous</button>' : ""}${more ? '<button id="next">Next</button>' : ""}</div>`;
    box.querySelectorAll("section").forEach((el, i) =>
      el.querySelectorAll("button").forEach(
        (b) =>
          (b.onclick = safe(async () => {
            if (saving || n !== version) return;
            const r = rows[i],
              action = b.dataset.action,
              body = {
                action,
                id: r.id,
                revision: r.revision,
                siteOnly: !calendar,
              };
            let when = r.day ? r.day + " " + timeLabel(r.start) : "";
            if (["confirm", "reschedule"].includes(action)) {
              const day = el.querySelector("input").value,
                start = Number(el.querySelector("[name=start]").value),
                minutes = Number(el.querySelector("[name=minutes]").value);
              if (!day || !start || !minutes || start + minutes > 1200)
                return say(
                  "Select a date, time and duration within studio hours.",
                );
              Object.assign(body, { day, start, minutes });
              when =
                day +
                " " +
                timeLabel(start) +
                " – " +
                timeLabel(start + minutes) +
                " PT";
            }
            if (
              !confirm(
                [
                  calendar
                    ? ""
                    : "Website and email only. Google Calendar will not be updated.",
                  action.toUpperCase() +
                    " this session and email the customer?",
                  r.details.name,
                  r.details.email,
                  when,
                  r.id,
                ].join("\n"),
              )
            )
              return;
            saving = true;
            b.disabled = true;
            try {
              await api(route, body);
              say("Saved. Refresh to check calendar and email status.");
              offset = 0;
              status =
                action === "cancel"
                  ? "cancelled"
                  : action === "retry"
                    ? status
                    : "confirmed";
              await load();
            } finally {
              saving = false;
              b.disabled = false;
            }
          })),
      ),
    );
    for (const [id, step] of [
      ["previous", -20],
      ["next", 20],
    ])
      if ($("#" + id))
        $("#" + id).onclick = safe(async () => {
          offset += step;
          await load();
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
