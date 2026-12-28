import { api, esc, page, say, safe, $, img, link, card, more } from "./app.mjs";
import { qr } from "./vendor.mjs";
const call = (p, d) => api("admin/" + p, d);
const input = (name, label, type = "text", value = "", attr = "") =>
  `<label>${label}<input name="${name}" type="${type}" value="${esc(value)}" ${attr}></label>`;
const check = (name, label, on) =>
  input(name, label, "checkbox", "1", on ? "checked" : "");
const pretty = (n) => (n / 1e9).toFixed(3) + " GB";
const signout = '<button id="signout">Sign out</button>';
export async function start() {
  let state;
  try {
    state = await call("list");
  } catch (e) {
    if (
      ![
        "127.0.0.1",
        "localhost",
        "www.enhancevisualstudio.com",
        "evs-client-galleries-preview.bookenhancevisualstudio.workers.dev",
      ].includes(location.hostname) ||
      e.status !== 401
    )
      throw e;
    page(
      "Studio access",
      '<form id="login">' +
        input(
          "code",
          "Studio administrator access key",
          "password",
          "",
          'required autocomplete="current-password"',
        ) +
        '<button class="button">Sign in</button></form>',
    );
    if (window.PublicKeyCredential?.parseRequestOptionsFromJSON) {
      $("#login").insertAdjacentHTML(
        "afterend",
        '<button id="passkey">Sign in with a passkey</button>',
      );
      $("#passkey").onclick = safe(async () => {
        const { options, id } = await api("passkey", { begin: true });
        const credential = await navigator.credentials.get({
          publicKey: PublicKeyCredential.parseRequestOptionsFromJSON(options),
        });
        await api("passkey", { id, response: credential.toJSON() });
        await start();
      });
    }
    $("#login").onsubmit = safe(async (e) => {
      e.preventDefault();
      await api("login", { code: $("#login input").value });
      await start();
    });
    return;
  }
  const a = state.albums.find((x) => x.share === location.hash.slice(1));
  if (location.hash === "#security") await security();
  else if (location.hash === "#rentals")
    await (await import("./rentals.mjs")).rentals(signout);
  else if (location.hash === "#sessions")
    await (await import("./sessions.mjs")).sessions(signout);
  else if (a || location.hash === "#new") await edit(a);
  else {
    const { used, cap, reads = 0, writes = 0, maxA, maxB } = state;
    const room = state.drive ? (state.drive.available ?? 0) : cap;
    const alert =
      room < 1.6e9 || Math.max(used / cap, reads / maxB, writes / maxA) >= 0.8;
    page(
      "Gallery manager",
      `<div class="bar"><a href="#new" class="button">Create album +</a><a href="#sessions">Photography sessions</a><a href="#rentals">Studio rentals</a><a href="#security">Security</a>${signout}</div>
 <section class="usage"><strong>${alert ? "Approaching gallery limit · " : ""}${pretty(used)} reserved / ${pretty(cap)}</strong>
 <progress value="${used}" max="${cap}"></progress>
 <p>${pretty(Math.min(room, Math.max(0, cap - used)))} available to galleries · ${state.drive?.unavailable ? "Drive unavailable — uploads paused" : state.drive ? pretty(state.drive.free) + " free in Drive, including a 5 GB reserve" : "Local test storage"}</p>
 <small>${state.local ? "Local simulation · " : ""}This month · ${writes} write reservations / ${maxA} · ${reads} reads / ${maxB}. Gallery estimates only. Google Drive and Cloudflare apply separate quotas.</small></section>
 <div class="albums">${state.albums.map((x) => card(x, true)).join("")}</div>`,
    );
  }
  if ($("#signout"))
    $("#signout").onclick = safe(async () => {
      await api("logout", {});
      location.href =
        state.local || state.hosted ? "/admin" : "/cdn-cgi/access/logout";
    });
}
async function security() {
  const { registered, activity } = await call("security");
  const action = registered ? "Remove passkey" : "Add passkey";
  page(
    "Security",
    `<div class="bar"><a href="/admin">Back to dashboard</a>${signout}</div>
    <section class="usage"><h2>Administrator passkey</h2>
    <p>${registered ? "One passkey registered. Removing it also signs out other devices." : "Use a device passkey as an alternative to your admin key. Keep the admin key for recovery."}</p>
    ${
      registered || window.PublicKeyCredential?.parseCreationOptionsFromJSON
        ? '<form id="key-settings">' +
          input(
            "code",
            "Re-enter your admin key",
            "password",
            "",
            "required autocomplete=current-password",
          ) +
          '<button class="button">' +
          action +
          "</button></form>"
        : "<p>Use a current browser to enroll.</p>"
    }</section>
    <section class="usage"><h2>Recent security activity</h2>
    <p>Up to 25 successful sign-ins and passkey changes, in your device’s local time.</p>
    <ul>${activity.map((item) => "<li>" + esc(new Date(item.time * 1000).toLocaleString()) + " · " + esc(item.action) + "</li>").join("")}</ul></section>`,
  );
  if (location.hostname === "www.enhancevisualstudio.com") {
    const panel = document.createElement("section");
    panel.className = "usage";
    panel.innerHTML =
      '<h2>Booking checks</h2><p role="status">Checking both calendars and recent outgoing updates…</p>';
    $("#evg-body").append(panel);
    checkBookings(panel.querySelector("p"));
  }
  const form = $("#key-settings");
  if (form)
    form.onsubmit = safe(async (e) => {
      e.preventDefault();
      const code = form.elements.code.value;
      form.reset();
      if (registered) {
        if (
          !confirm(
            "Remove the passkey and sign out other devices? Keep your admin key to sign back in.",
          )
        )
          return;
        await call("remove-passkey", { code });
      } else {
        const { options, id } = await call("register", { begin: true, code });
        const credential = await navigator.credentials.create({
          publicKey: PublicKeyCredential.parseCreationOptionsFromJSON(options),
        });
        await call("register", { id, response: credential.toJSON() });
      }
      await start();
    });
}
async function checkBookings(output) {
  try {
    const { addDays, pacificDate } = await import("../studio-schedule.mjs");
    const day = addDays(pacificDate(), 2);
    const issues = [];
    for (const route of [
      "availability?duration=120",
      "photography?package=essential",
    ]) {
      const r = await fetch("/api/studio/" + route + "&date=" + day, {
        cache: "no-store",
      });
      if (!r.ok || !Array.isArray((await r.json()).starts))
        issues.push(route.split("?")[0] + " calendar unavailable");
    }
    let pending = 0,
      failed = 0,
      total = 0;
    for (const route of [
      "sessions?status=confirmed",
      "sessions?status=cancelled",
      "rentals?status=confirmed",
      "rentals?status=pending",
    ]) {
      const { rows } = await call(route);
      for (const row of rows) {
        if (route.startsWith("sessions") && !row.revision) continue;
        total++;
        if (row.sent || row.sent_at) continue;
        if (row.attempts >= 5 && (!row.due || row.due * 1000 <= Date.now()))
          failed++;
        else pending++;
      }
    }
    output.textContent =
      (issues.length ? issues.join(", ") : "Both availability checks passed") +
      ". Recent updates checked: " +
      total +
      ". Unsent or pending: " +
      pending +
      ". Review needed: " +
      failed +
      ". Checks up to 20 records per status. Sending status does not confirm inbox delivery.";
  } catch {
    output.textContent =
      "Check incomplete. Review Photography sessions and Studio rentals directly.";
  }
}
async function edit(a) {
  const route = "?a=" + a?.share;
  const op = (action, id = "", data = {}) =>
    call(action + route + "&p=" + id, data);
  const expires = a?.expires
    ? new Date(
        a.expires * 1000 -
          new Date(a.expires * 1000).getTimezoneOffset() * 60000,
      )
        .toISOString()
        .slice(0, 16)
    : "";
  page(
    a?.title || "New collection",
    `
 <div class="bar"><a href="/admin">← Albums</a>${signout}</div>
 <form id="settings" class="fields">
 ${input("title", "Album name", "text", a?.title, 'required maxlength="130"')}
 ${input("event", "Event date", "date", a?.event)}
 <label class="wide">Description<textarea maxlength="1500" name="description">${esc(a?.description)}</textarea></label>
 <label>Gallery access<select name="visibility">${["private", "public"].map((v) => "<option " + ((a?.visibility === "unlisted" ? (a.locked ? "private" : "public") : a?.visibility) === v ? "selected" : "") + ">" + v + "</option>").join("")}</select></label>
 <div>
 <label>Gallery expiration<select id="expiry-mode">
 <option value="never">No expiration</option>
 <option value="scheduled" ${expires ? "selected" : ""}>Set an expiration date</option>
 </select></label>
 <div id="expiry-date">${input("expires", "Expires · device local time", "datetime-local", expires)}</div>
 </div>
 ${input("pass", a?.locked ? "New password · blank keeps existing" : "Password · required for private sharing", "password", "", 'minlength="12" maxlength="150" autocomplete="new-password"')}
 ${a?.locked ? check("clear", "Remove password", false) : ""}
 ${check("downloads", "Allow original downloads", a?.downloads ?? true)}
 ${check("watermark", "Watermark previews before upload", a?.watermark)}
 ${a ? check("live", "Publish in Client Galleries", a.live) : ""}
 <small class="wide">Drafts are visible only here. To switch to public, remove any existing password. Original JPEGs include embedded metadata.</small>
 <p class="wide">Publishing lists the name, date, photo count and cover for everyone. Private galleries require a password. The first upload is the initial cover. Use Set cover to change it before publishing.</p>
 <button class="button">${a ? "Save settings" : "Create draft"}</button></form>
 ${
   !a
     ? ""
     : `<section class="usage"><strong>${a.live ? "Published" : "Unpublished draft"} · ${a.count} photographs</strong><p>${a.visits} visits · ${a.delivered} original requests · ${a.locked ? "Password set" : "No password set"}</p>
 <div class="bar"><button id="copy">Copy link</button><a id="qr" download="EVS-gallery.svg">Download QR</a><a target="_blank" rel="noopener" href="${link(a.share)}">Client view ↗</a><button id="revoke">Revoke link</button></div></section>
 <label id="drop">Drop JPEG files here or select files<input id="files" type="file" multiple accept="image/jpeg"></label>
 <small>Save settings first. Up to 64 MB per original. To resume after closing the page, select the same files again.</small>
 <progress id="progress" value="0" max="1"></progress><p role="status" id="upload"></p><button hidden id="retry">Retry failed uploads</button>
 <div class="bar"><button id="remove">Delete selected</button><button id="delete">Delete album</button></div>
 <div class="manage-grid"></div><button id="more">Show more</button>`
 }`,
  );
  const mode = $("#expiry-mode");
  const dateField = $("#expiry-date input");
  function syncExpiry() {
    const scheduled = mode.value === "scheduled";
    $("#expiry-date").hidden = !scheduled;
    dateField.disabled = !scheduled;
    dateField.required = scheduled;
  }
  mode.onchange = syncExpiry;
  syncExpiry();
  $("#settings").onsubmit = safe(async (e) => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.target));
    if (
      d.live &&
      !a?.live &&
      !confirm(
        d.visibility === "private"
          ? "Publish the cover, title, date and photo count? All other photos will require the password."
          : "Publish all photographs for anyone to view?",
      )
    )
      return;
    if (
      (d.clear ||
        (a?.live &&
          a.visibility !== "public" &&
          d.visibility === "public" &&
          d.live)) &&
      !confirm("Confirm this change to client access?")
    )
      return;
    const saved = await call("save", {
      ...d,
      id: a?.id,
      expires:
        mode.value === "never"
          ? 0
          : d.expires === expires
            ? a.expires
            : Date.parse(d.expires) / 1000,
    });
    if (!a) {
      const s = await call("list");
      location.hash = s.albums.find((x) => x.id === saved.id).share;
    } else {
      await start();
      say("Settings saved.");
    }
  });
  if (!a) return;
  const code = qr(0, "M");
  code.addData(link(a.share));
  code.make();
  $("#qr").href =
    "data:image/svg+xml;charset=utf-8," +
    encodeURIComponent(code.createSvgTag(8, 32));
  $("#copy").onclick = safe(async () => {
    await navigator.clipboard.writeText(link(a.share));
    say("Link copied. Send the password separately.");
  });
  $("#revoke").onclick = safe(async () => {
    if (confirm("Disable this link and unpublish the album?")) {
      await op("revoke");
      location.href = "/admin";
    }
  });
  const grid = $(".manage-grid"),
    checked = new Set();
  let photos = [],
    working = false,
    failures = [];
  async function refresh() {
    photos = (await call("album" + route)).photos;
    more(
      photos,
      grid,
      (
        p,
        i,
      ) => `<article data-id="${p.id}">${p.ready ? '<img loading="lazy" src="' + img(a.share, p.id, "thumb", true) + '" alt="">' : "Incomplete · reselect file to resume"}
 <label><input type="checkbox" ${checked.has(p.id) ? "checked" : ""}>${esc(p.name)}</label>
 ${p.ready ? `<div class="bar"><button data-act="cover">${a.cover === p.id ? "★ Cover" : "Set cover"}</button><button data-act="up" aria-label="Move earlier">←</button><button data-act="down" aria-label="Move later">→</button></div>` : ""}</article>`,
    );
  }
  grid.onchange = (e) => {
    let id = e.target.closest("article").dataset.id;
    if (e.target.checked) checked.add(id);
    else checked.delete(id);
  };
  grid.onclick = safe(async (e) => {
    const act = e.target.dataset.act;
    if (!act || working) return;
    const id = e.target.closest("article").dataset.id;
    if (act === "cover") {
      if (
        a.live &&
        !confirm("Show this cover photograph publicly in Client Galleries?")
      )
        return;
      await op("cover", id);
      a.cover = id;
    } else await op("move", id, { up: act === "up" });
    await refresh();
    const i = photos.findIndex((x) => x.id === id);
    while (grid.children.length <= i && !$("#more").hidden) $("#more").click();
    grid.children[i]?.scrollIntoView({ block: "center" });
  });
  async function remove(album) {
    if (working) return;
    const ids = album ? photos.map((x) => x.id) : [...checked];
    if (!album && !ids.length) return say("Select photographs first.");
    if (
      !confirm(
        "Permanently delete " +
          ids.length +
          " photographs" +
          (album ? " and the album “" + a.title + "”" : "") +
          "?",
      )
    )
      return;
    working = true;
    try {
      if (album) await op("hide");
      for (const [i, id] of ids.entries()) {
        say("Deleting " + (i + 1) + " of " + ids.length);
        await op("remove", id);
      }
      if (album) await op("remove");
      location.href = album
        ? "/admin"
        : location.href.split("#")[0] + "#" + a.share;
      if (!album) location.reload();
    } finally {
      working = false;
    }
  }
  $("#remove").onclick = safe(() => remove(false));
  $("#delete").onclick = safe(() => remove(true));
  async function batch(files) {
    if (working) return;
    working = true;
    failures = [];
    $("#retry").hidden = true;
    let done = 0;
    const progress = $("#progress"),
      status = $("#upload");
    progress.max = files.length;
    progress.value = 0;
    const queue = [...files];
    const worker = async () => {
      while (queue.length) {
        const file = queue.shift();
        try {
          const parts = await resize(file, a.watermark);
          let error;
          for (let retry = 0; retry < 3; retry++) {
            try {
              const r = await op("reserve", "", {
                name: file.name,
                fingerprint: parts.hash,
                sizes: parts.files.map((x) => x.size),
                watermark: a.watermark,
              });
              if (!r.done) {
                for (let i = 0; i < 3; i++) {
                  if (!r.urls[i]) continue;
                  const put = await fetch(r.urls[i], {
                    method: "PUT",
                    headers: {
                      "Content-Type": "image/jpeg",
                      "If-None-Match": "*",
                    },
                    body: parts.files[i],
                    signal: AbortSignal.timeout(180000),
                  });
                  if (!put.ok)
                    throw Error(
                      (await put.json().catch(() => ({}))).error ||
                        "Storage upload failed",
                    );
                }
                await op("finish", r.id);
              }
              error = null;
              break;
            } catch (e) {
              error = e;
              if (e.status && e.status < 500) break;
              await new Promise((r) => setTimeout(r, 500 * 2 ** retry));
            }
          }
          if (error) throw error;
        } catch (e) {
          failures.push(file);
          say(file.name + " · " + e.message);
        }
        progress.value = ++done;
        status.textContent =
          done +
          " / " +
          files.length +
          " processed · " +
          failures.length +
          " failed";
      }
    };
    try {
      status.textContent = "Preparing originals…";
      await Promise.all(
        Array.from(
          { length: matchMedia("(max-width: 820px)").matches ? 1 : 2 },
          worker,
        ),
      );
      if (!failures.length) {
        await start();
        say("Batch complete. " + done + " files processed.");
      } else {
        $("#retry").hidden = false;
        await refresh();
      }
    } finally {
      working = false;
    }
  }
  $("#files").onchange = safe((e) => batch([...e.target.files]));
  $("#retry").onclick = safe(() => batch(failures));
  $("#drop").ondragover = (e) => e.preventDefault();
  $("#drop").ondrop = safe((e) => {
    e.preventDefault();
    return batch([...e.dataTransfer.files]);
  });
  const form = $("#settings");
  form.addEventListener(
    "submit",
    (e) => {
      if (working) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    },
    true,
  );
  await refresh();
}
async function resize(file, wm) {
  if (file.size > 64000000 || !/^.*\.jpe?g$/i.test(file.name))
    throw Error("Choose a JPEG up to 64 MB");
  const raw = await file.arrayBuffer(),
    signature = new Uint8Array(raw, 0, 3);
  if (signature[0] !== 255 || signature[1] !== 216 || signature[2] !== 255)
    throw Error("Invalid JPEG");
  const hash = Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", raw)),
    (n) => n.toString(16).padStart(2, "0"),
  ).join("");
  const bitmap = await createImageBitmap(file, {
    imageOrientation: "from-image",
  });
  const files = [file];
  try {
    for (const size of [2048, 520]) {
      const scale = Math.min(1, size / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const c = canvas.getContext("2d");
      c.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      if (wm) {
        c.textAlign = "center";
        c.fillStyle = "rgba(255,255,255,.65)";
        c.shadowBlur = 5;
        c.shadowColor = "black";
        c.font = "600 " + Math.max(10, canvas.width / 27) + "px sans-serif";
        c.fillText(
          "ENHANCE VISUAL STUDIO",
          canvas.width / 2,
          canvas.height * 0.87,
        );
      }
      files.push(
        await new Promise((ok, bad) =>
          canvas.toBlob(
            (b) => (b ? ok(b) : bad(Error("Image encoding failed"))),
            "image/jpeg",
            size === 520 ? 0.78 : 0.87,
          ),
        ),
      );
      canvas.width = 1;
    }
  } finally {
    bitmap.close();
  }
  return { hash, files };
}
