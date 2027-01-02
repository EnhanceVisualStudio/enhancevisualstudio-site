const root = document.querySelector("#evg"),
  body = document.querySelector("#evg-body"),
  heading = root.querySelector("h1"),
  note = document.querySelector("#evg-note");
export const $ = (s) => root.querySelector(s),
  esc = (x) =>
    String(x ?? "").replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
let toast;
export const say = (t) => {
  clearTimeout(toast);
  note.textContent = t;
  if (t) toast = setTimeout(() => (note.textContent = ""), 12000);
};
export const page = (title, html) => {
  heading.textContent = title;
  body.innerHTML = html;
  say("");
};
export const safe =
  (fn) =>
  async (...args) => {
    try {
      await fn(...args);
    } catch (e) {
      say(e.message);
      if (document.querySelector("dialog[open]"))
        $("#light-note").textContent = e.message;
    }
  };
const base = "/api/gallery/";
export async function api(path, data) {
  const res = await fetch(
    base + path,
    data
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        }
      : {},
  );
  const result = await res
    .json()
    .catch(() => ({ error: "Gallery service unavailable" }));
  if (!res.ok || result.error)
    throw Object.assign(Error(result.error || "Please retry"), {
      status: res.status,
    });
  return result;
}
export const img = (a, p, k = "thumb", admin = false) =>
  base +
  (admin ? "admin/" : "") +
  "media?a=" +
  encodeURIComponent(a) +
  "&p=" +
  p +
  "&k=" +
  k;
export const link = (a) => location.origin + "/events#" + a;
export const card = (a, admin = false) =>
  `<a class="album" href="#${a.share}">${a.cover ? '<img loading="lazy" src="' + img(a.share, a.cover, "preview", admin) + '" alt="">' : '<span class="blank">EVS</span>'}<div><small>${esc(a.event) || "Enhance Visual Studio"} · ${a.count} photographs</small><h2>${esc(a.title)}</h2><span>${admin ? (a.live ? "Published" : "Draft") + " · " + a.visibility : a.locked ? "Enter password →" : "View gallery →"}</span></div></a>`;
export function more(list, grid, render) {
  grid.replaceChildren();
  let i = 0;
  function next() {
    const end = Math.min(i + 36, list.length);
    for (; i < end; i++)
      grid.insertAdjacentHTML("beforeend", render(list[i], i));
    const button = $("#more");
    button.hidden = i === list.length;
    button.onclick = next;
  }
  next();
}
export const selected = () => new Set();
root.addEventListener(
  "load",
  (e) => {
    if (e.target.tagName === "IMG") e.target.classList.add("ready");
  },
  true,
);
const share = location.hash.slice(1);
window.addEventListener("hashchange", () => location.reload());
// Share only a ticketed original. A slow fetch can outlast transient activation.
function mobileShare(light, getOriginal, stop) {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if ((!ios && !/Android/.test(navigator.userAgent)) ||
      !navigator.share || !navigator.canShare || !window.File) return;
  try {
    if (!navigator.canShare({files: [new File(["x"], "photo.jpg", {type:"image/jpeg"})]})) return;
  } catch { return; }

  const button = document.createElement("button"),
    label = ios ? "Save to Photos" : "Share photo",
    note = light.querySelector("#light-note");
  button.id = "share-photo";
  button.textContent = label;
  const row = document.createElement("div");
  row.className = "photo-actions";
  light.querySelector(".bar").append(row);
  row.append(button, light.querySelector("#save"));
  let request, ready, expiry;
  function reset() {
    request?.abort();
    request = ready = null;
    clearTimeout(expiry);
    button.disabled = false;
    note.textContent = ios ? "Choose Save Image in the share sheet." : "";
  }
  button.onclick = async () => {
    stop();
    const current = request = new AbortController();
    const active = () => request === current && light.open && light.isConnected;
    button.disabled = true;
    clearTimeout(expiry);
    const readyOnTap = !!ready;
    let file = ready;
    ready = null;
    function retry() {
      ready = file;
      note.textContent = "Original ready. Tap " + label + " again." + (ios ? " Choose Save Image." : "");
      expiry = setTimeout(reset, 30000);
    }
    try {
      if (!file) {
        note.textContent = "Preparing original…";
        const {url, name} = await getOriginal();
        if (!active()) return;
        const response = await fetch(url, {
          signal: current.signal, cache:"no-store", mode:"same-origin", redirect:"error"
        });
        if (!response.ok) throw Error();
        const blob = await response.blob();
        if (!active()) return;
        const bytes = new Uint8Array(await blob.slice(0,2).arrayBuffer());
        if (!active()) return;
        if (bytes[0] !== 255 || bytes[1] !== 216) throw Error();
        file = new File([blob], /\.jpe?g$/i.test(name) ? name : "photo.jpg", {type:"image/jpeg"});
        if (!navigator.canShare({files:[file]})) throw Error();
        if (navigator.userActivation?.isActive === false) return retry();
      }
      note.textContent = ios ? "Choose Save Image in the share sheet." : "";
      await navigator.share({files:[file]});
    } catch (error) {
      if (!active() || error.name === "AbortError") return;
      if (!readyOnTap && file && error.name === "NotAllowedError") return retry();
      note.textContent = "Unable to share this photo. Try Download.";
    } finally {
      if (active()) button.disabled = false;
    }
  };
  return reset;
}

async function guest() {
  if (!share) return (await import("./directory.mjs")).directory();
  if (!/^[a-f0-9-]{36}$/.test(share)) throw Error("Check your gallery link.");
  const route = "?a=" + share;
  let a;
  try {
    a = await api("album" + route, {});
  } catch (e) {
    page(
      e.status === 401 ? "Private collection" : "Gallery unavailable",
      e.status === 401
        ? `<a href="/events">← All galleries</a><form id="unlock"><label>Gallery password<input type="password" autocomplete="current-password" required></label><button class="button">Open gallery</button></form>`
        : '<a href="/contact">Contact the studio for a new link</a>',
    );
    if ($("#unlock"))
      $("#unlock").onsubmit = safe(async (ev) => {
        ev.preventDefault();
        say("");
        try{await api("unlock" + route, { pass: $("#unlock input").value });}
        catch(e){$("#unlock input").focus();$("#unlock input").select();throw e}
        await guest();
      });
    return;
  }
  const all = a.photos,
    byId = new Map(all.map((p) => [p.id, p])),
    key = "evs-" + share;
  let fav = new Set(),
    chosen = selected(),
    focus = 0,
    list = all,
    only = false,
    timer,
    serial = 0;
  try {
    fav = new Set(
      JSON.parse(localStorage.getItem(key) || "[]").filter((id) =>
        byId.has(id),
      ),
    );
  } catch {}
  page(
    a.title,
    `<p class="kicker">${a.event ? esc(a.event) + " · " : ""}${all.length} photograph${all.length === 1 ? "" : "s"}</p><p class="copy">${esc(a.description)}</p>
 <div class="bar"><button id="fav">♡ Favorites</button>${a.downloads ? '<button id="all">Download all</button><button id="chosen" disabled>Download selected</button>' : ""}<a href="/events">All galleries</a></div>
 <div id="archives"></div><div class="masonry"></div><button id="more">Show more</button>
 <dialog id="light"><div class="stage"><img alt=""></div><div class="bar"><button id="prev" aria-label="Previous">‹</button><span id="position"></span><button id="nextPhoto" aria-label="Next">›</button><button id="heart" aria-label="Favorite"></button><button id="play">Play</button>${a.downloads ? '<button id="save">Download</button>' : ""}<button id="close" aria-label="Close">×</button></div><span id="light-note" role="status"></span></dialog>`,
  );
  const grid = $(".masonry"),
    light = $("#light"),
    stage = $(".stage"),
    full = $(".stage img");
  function update() {
    $("#fav").textContent =
      (only ? "Show all" : "♡ Favorites") + " · " + fav.size;
    $("#fav").setAttribute("aria-pressed", only);
    if (a.downloads) {
      $("#chosen").textContent = "Download selected · " + chosen.size;
      $("#chosen").disabled = !chosen.size;
      $("#all").disabled = !all.length;
    }
  }
  function draw() {
    list = only ? all.filter((p) => fav.has(p.id)) : all;
    more(
      list,
      grid,
      (p, i) =>
        `<article><button data-view="${i}"><img loading="lazy" decoding="async" src="${img(share, p.id)}" alt="${esc(a.title)} — photograph ${i + 1}"></button><button class="heart" aria-label="Favorite ${i + 1}" data-fav="${p.id}" aria-pressed="${fav.has(p.id)}">${fav.has(p.id) ? "♥" : "♡"}</button>${a.downloads ? '<label class="pick"><input type="checkbox" aria-label="Select ' + (i + 1) + '" data-id="' + p.id + '" ' + (chosen.has(p.id) ? "checked" : "") + "></label>" : ""}</article>`,
    );
    if (!list.length)
      grid.textContent = only
        ? "Tap a heart to save favorites on this device."
        : "No photos yet.";
    update();
  }
  function toggle(id) {
    if (fav.has(id)) fav.delete(id);
    else fav.add(id);
    try {
      localStorage.setItem(key, JSON.stringify([...fav]));
    } catch {
      say("Favorites available for this visit only.");
    }
    const button = grid.querySelector('[data-fav="' + id + '"]');
    if (button) {
      button.textContent = fav.has(id) ? "♥" : "♡";
      button.setAttribute("aria-pressed", fav.has(id));
    }
    update();
  }
  grid.onclick = (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.fav) {
      toggle(b.dataset.fav);
      if (only) draw();
    } else {
      light.showModal();
      view(+b.dataset.view);
    }
  };
  grid.onchange = (e) => {
    const x = e.target;
    if (x.checked) chosen.add(x.dataset.id);
    else chosen.delete(x.dataset.id);
    update();
  };
  $("#fav").onclick = () => {
    only = !only;
    draw();
  };
  function view(n) {
    focus = (n + list.length) % list.length;
    let p = list[focus];
    serial++;
    full.src = img(share, p.id, "preview");
    full.alt = a.title + " — " + p.name;
    full.style.transform = "";
    $("#position").textContent = focus + 1 + " / " + list.length;
    $("#heart").textContent = fav.has(p.id) ? "♥" : "♡";
    $("#light-note").textContent = "";
    resetShare?.();
  }
  $("#heart").onclick = () => {
    toggle(list[focus].id);
    $("#heart").textContent = fav.has(list[focus].id) ? "♥" : "♡";
  };
  $("#prev").onclick = () => view(focus - 1);
  $("#nextPhoto").onclick = () => view(focus + 1);
  function stop() {
    clearInterval(timer);
    timer = null;
    $("#play").textContent = "Play";
  }
  $("#play").onclick = () => {
    if (timer) return stop();
    timer = setInterval(() => view(focus + 1), 4500);
    $("#play").textContent = "Pause";
  };
  $("#close").onclick = () => light.close();
  light.onclose = () => {
    resetShare?.();
    stop();
    if (only) draw();
  };
  light.onkeydown = (e) => {
    if (e.key === "ArrowLeft") view(focus - 1);
    if (e.key === "ArrowRight") view(focus + 1);
  };
  let touch,
    dist = (ts) =>
      Math.hypot(ts[0].clientX - ts[1].clientX, ts[0].clientY - ts[1].clientY);
  stage.ontouchstart = (e) => {
    stop();
    touch = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
      d: e.touches.length === 2 ? dist(e.touches) : 0,
      n: serial,
    };
  };
  stage.ontouchmove = (e) => {
    if (touch?.d && e.touches.length === 2)
      full.style.transform =
        "scale(" + Math.min(5, Math.max(1, dist(e.touches) / touch.d)) + ")";
  };
  stage.ontouchend = (e) => {
    if (!touch) return;
    let dx = e.changedTouches[0].clientX - touch.x;
    if (
      !touch.d &&
      touch.n === serial &&
      Math.abs(dx) > 55 &&
      Math.abs(dx) > Math.abs(e.changedTouches[0].clientY - touch.y)
    )
      view(focus + (dx < 0 ? 1 : -1));
    if (!e.touches.length) {
      full.style.transform = "";
      touch = null;
    }
  };
  const ticket = async (p) =>
    img(share, p.id, "original") +
    "&sig=" +
    encodeURIComponent((await api("ticket" + route + "&p=" + p.id, {})).token);
  const resetShare = a.downloads ? mobileShare(light, async () => {
    const photo = list[focus];
    return {url: await ticket(photo), name: photo.name};
  }, stop) : null;
  if (a.downloads) {
    $("#save").onclick = safe(async () => {
      let x = document.createElement("a");
      x.href = await ticket(list[focus]);
      x.download = "";
      x.click();
    });
    const zip = safe(async (photos) => {
      const { archives } = await import("./zip.mjs");
      archives(photos, ticket, $("#archives"));
      $("#archives").scrollIntoView({ block: "center" });
    });
    $("#all").onclick = () => zip(all);
    $("#chosen").onclick = () => zip(all.filter((p) => chosen.has(p.id)));
  }
  draw();
}
safe(async () => {
  if (root.dataset.mode === "admin")
    await (await import("./manage.mjs")).start();
  else await guest();
})();
