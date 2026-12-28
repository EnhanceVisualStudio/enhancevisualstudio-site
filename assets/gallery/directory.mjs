import { api, esc, page, $ } from "./app.mjs";

const lock =
  '<svg aria-hidden="true" width="16" height="18" viewBox="0 0 16 18" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="2" y="7" width="12" height="10" rx="2"/><path d="M4 7V5a4 4 0 0 1 8 0v2M8 11v2"/></svg>';
const date = new Intl.DateTimeFormat("en-US", {
  month: "long",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});
function tile(a) {
  const title = esc(a.title);
  return `<a class="collection" href="#${a.share}">
 <div class="evs-cover"><img src="/api/gallery/cover?a=${a.share}" loading="lazy" decoding="async" alt="">
 <span class="access">${a.locked ? lock + " Private" : "Public"}</span></div>
 <div class="evs-info"><h2>${title}</h2>
 <p>${a.event && Number.isFinite(Date.parse(a.event)) ? `<time datetime="${esc(a.event)}">${date.format(new Date(a.event))}</time> · ` : ""}${a.count} photograph${a.count === 1 ? "" : "s"}</p>
 <span class="view-gallery">View Gallery <span aria-hidden="true">↗</span></span></div></a>`;
}
export async function directory() {
  page(
    "Client Galleries",
    `
 <p class="dir-intro">Browse all published galleries. Public collections open directly. For private collections, enter the password from your photographer.</p>
 <div class="dir-tools">
 <label class="find-gallery"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>
 <input type="search" id="gallery-search" aria-label="Search galleries by name" placeholder="Search galleries by name" autocomplete="off"></label>
 <div class="bar" role="group" aria-label="Filter galleries by access">${["All", "Public", "Private"].map((f) => `<button aria-pressed="${f === "All"}" data-access="${f}">${f}</button>`).join("")}</div></div>
 <p class="dir-count" role="status">Loading galleries…</p>
 <div class="directory"></div><div id="dir-empty" hidden></div>`,
  );
  const search = $("#gallery-search"),
    buttons = $(".dir-tools").querySelectorAll("button"),
    grid = $(".directory"),
    empty = $("#dir-empty");
  let filter = "All",
    albums;
  try {
    albums = await api("list");
  } catch {
    $(".dir-count").textContent =
      "Galleries couldn’t load. Please refresh to try again.";
    empty.hidden = false;
    empty.innerHTML = '<a href="/events">Retry</a>';
    return;
  }
  const cards = albums.map((a) => {
    const template = document.createElement("template");
    template.innerHTML = tile(a);
    return template.content.firstElementChild;
  });
  const normalize = (s) =>
    s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
  function render() {
    const query = normalize(search.value);
    const shown = cards.filter(
      (_, i) =>
        normalize(albums[i].title).includes(query) &&
        (filter === "All" ||
          Boolean(albums[i].locked) === (filter === "Private")),
    );
    grid.replaceChildren(...shown);
    buttons.forEach((b) =>
      b.setAttribute("aria-pressed", String(b.dataset.access === filter)),
    );
    $(".dir-count").textContent =
      shown.length +
      " " +
      (shown.length === 1 ? "gallery" : "galleries") +
      " · Newest first";
    empty.hidden = shown.length > 0;
    if (!shown.length) {
      empty.innerHTML = albums.length
        ? "<h2>No matching galleries</h2><button>Clear search and filters</button>"
        : '<h2>No galleries published yet</h2><p>Looking for a recent session? <a href="/contact">Contact the studio</a></p>';
      if (albums.length)
        empty.querySelector("button").onclick = () => {
          search.value = "";
          filter = "All";
          render();
          search.focus();
        };
    }
  }
  buttons.forEach(
    (b) =>
      (b.onclick = () => {
        filter = b.dataset.access;
        render();
      }),
  );
  search.oninput = render;
  render();
}
