import { catalog } from "./assets/booking-catalog.mjs";

const menu = document.querySelector(".menu-button");
const navigation = document.querySelector("#site-nav");
const narrowScreen = matchMedia("(max-width: 1080px)");

function setMenu(open) {
  navigation.hidden = narrowScreen.matches && !open;
  menu.setAttribute("aria-expanded", String(open));
}

function syncMenu() {
  if (narrowScreen.matches && navigation.contains(document.activeElement)) menu.focus();
  if (!narrowScreen.matches && document.activeElement === menu) navigation.querySelector("a").focus();
  setMenu(false);
}

menu.hidden = false;
syncMenu();
narrowScreen.addEventListener("change", syncMenu);
menu.addEventListener("click", () => setMenu(menu.getAttribute("aria-expanded") === "false"));

const params = new URLSearchParams(location.search);
const filterBar = document.querySelector("#gallery-filters");

if (filterBar) {
  const gallery = document.querySelector("#gallery");
  const figures = [...gallery.querySelectorAll("figure")];
  const filters = [...filterBar.querySelectorAll("[data-filter]")];
  const counter = document.querySelector("#gallery-count");
  const lightbox = document.querySelector(".lightbox");
  const photo = lightbox.querySelector("img");
  const photoCount = lightbox.querySelector(".lightbox-count");
  let visible = [];
  let index = 0;
  let opener;

  const album = document.querySelector("#album");
  album.addEventListener("change", () => filter("all"));
  let start;
  photo.addEventListener("touchstart", e => { start = e.touches.length === 1 ? e.touches[0] : null; });
  photo.addEventListener("touchend", e => {
    if (!start) return;
    const delta = e.changedTouches[0].clientX - start.clientX;
    if (Math.abs(delta) > 55 && Math.abs(delta) > Math.abs(e.changedTouches[0].clientY - start.clientY)) updatePhoto(delta > 0 ? -1 : 1);
    start = null;
  });

  function filter(category) {
    filters.forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.filter === category)));
    figures.forEach((figure) => {
      figure.hidden = album.value ? !figure.dataset.albums.split(" ").includes(album.value) : category !== "all" && !figure.dataset.categories.split(" ").includes(category);
    });
    visible = figures.filter((figure) => !figure.hidden).map((figure) => figure.querySelector("a"));
    for (const control of lightbox.querySelectorAll("[data-advance]")) {
      control.disabled = visible.length < 2;
    }
    counter.textContent = visible.length === 1 ? "1 photograph" : visible.length + " photographs";
  }

  function updatePhoto(next) {
    index = (next + visible.length) % visible.length;
    const link = visible[index];
    photo.alt = link.querySelector("img").alt;
    photo.src = link.href;
    photoCount.textContent = (index + 1) + " of " + visible.length;
  }

  filterBar.hidden = false;
  counter.hidden = false;
  const requested = params.get("category");
  filter(filters.some((button) => button.dataset.filter === requested) ? requested : "all");
  filterBar.addEventListener("click", (event) => {
    const button = event.target.closest("[data-filter]");
    if (button) { album.value = ""; filter(button.dataset.filter); }
  });

  if (typeof lightbox.showModal === "function") {
    const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
    photo.addEventListener("load", () => {
      if (lightbox.open && !reduceMotion.matches) {
        photo.animate([{ opacity: 0.55 }, { opacity: 1 }], { duration: 220, easing: "ease-out" });
      }
    });
    gallery.addEventListener("click", (event) => {
      const link = event.target.closest(".gallery-image");
      if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      opener = link;
      updatePhoto(visible.indexOf(link));
      lightbox.showModal();
    });
    lightbox.addEventListener("click", (event) => {
      if (event.target.closest(".lightbox-close")) lightbox.close();
      const button = event.target.closest("[data-advance]");
      if (button) updatePhoto(index + Number(button.dataset.advance));
    });
    lightbox.addEventListener("keydown", (event) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      updatePhoto(index + (event.key === "ArrowLeft" ? -1 : 1));
    });
    lightbox.addEventListener("close", () => {
      photo.removeAttribute("src");
      opener.focus({ preventScroll: true });
    });
  }
}

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !document.querySelector("dialog[open]") &&
      narrowScreen.matches && menu.getAttribute("aria-expanded") === "true") {
    setMenu(false);
    menu.focus();
  }
});

const form = document.querySelector(".request-form");

if (form) {
  const service = form.elements.namedItem("service");
  const packageField = form.elements.namedItem("package");
  const status = form.querySelector(".form-status");
  const submit = form.querySelector('button[type="submit"]');

  function syncPackages() {
    const available = catalog.packageServices[service.value] || [];
    for (const option of packageField.options) {
      option.disabled = option.value !== "custom" && !available.includes(option.value);
    }
    if (packageField.selectedOptions[0]?.disabled) packageField.value = "custom";
  }

  const requestedService = params.get("service");
  const requestedPackage = params.get("package");
  if (Object.hasOwn(catalog.services, requestedService)) service.value = requestedService;

  if (packageField) {
    if (Object.hasOwn(catalog.packages, requestedPackage)) {
      if (requestedPackage !== "custom" && !service.value) {
        service.value = requestedPackage === "creative-campaign" ? "branding" : "portraits";
      }
      packageField.value = requestedPackage;
    }
    syncPackages();
    service.addEventListener("change", syncPackages);

    const todayParts = new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit",
    }).formatToParts(new Date());
    const parts = Object.fromEntries(todayParts.map(({ type, value }) => [type, value]));
    for (const name of ["preferredDate", "alternateDate"]) {
      form.elements.namedItem(name).min = parts.year + "-" + parts.month + "-" + parts.day;
    }
  }

  const panels = [...form.querySelectorAll("[data-step]")];
  let step = 0;
  function showStep(index, focus = true) {
    step = index;
    panels.forEach((panel, i) => { panel.hidden = i !== step; });
    const progress = form.querySelector("#progress");
    progress.textContent = "Step " + (step + 1) + " / 4";
    form.querySelector("#back").hidden = !step;
    form.querySelector("#next").hidden = step === 3;
    submit.hidden = step !== 3;
    if (focus) progress.focus();
    if (step !== 3) return;
    const review = form.querySelector("#review");
    review.replaceChildren();
    function row(label, value) {
      const line = document.createElement("p");
      const key = document.createElement("strong");
      key.textContent = label;
      line.append(key, document.createTextNode(value));
      review.append(line);
    }
    for (const field of form.querySelectorAll("[data-step] input, select, textarea")) {
      if (field.disabled || field.type === "checkbox" || !field.value || (field.name==="sessionMinutes" && !form.elements.preferredDate.value && !form.elements.alternateDate.value)) continue;
      row(field.labels[0].firstChild.textContent, field.files ? field.files.length + " selected" : field.selectedOptions?.[0].textContent || field.value);
    }
    const price = catalog.prices[packageField.value];
    row("Photography", price ? "$" + price : "Custom quote");
    row("Extras", form.elements.extras.value ? "Quote requested" : "None selected");
    row("Studio rental", "Quoted separately if needed");
    row("Travel & production", "Quoted separately if needed");
    row("Discounts", "None applied");
    row("Estimated total", price ? "$" + price + " before any additional charges" : "By quote");
    row("Required retainer", "Amount to be confirmed");
    row("Remaining balance", "Confirmed after quote and retainer");
  }
  if (panels.length) {
    const collection = catalog.collections[params.get("collection")];
    if (typeof collection === "string") form.elements.message.value = collection + " — ";
    if (form.querySelector(".photo-calendar")) {
      const dates = form.querySelectorAll(".session-date input");
      dates.forEach(field=>field.disabled=true);
      import("./assets/photo-times.mjs").then(({enableTimes})=>{
        dates.forEach(field=>field.disabled=false);
        enableTimes(form);
      }).catch(()=>{
        form.querySelector("#length-note").textContent="Availability unavailable. Refresh the page or submit a flexible inquiry.";
      });
    }
    showStep(0, false);
    form.noValidate = true;
    form.querySelector("#next").onclick = () => {
      for (const field of panels[step].querySelectorAll("input,select,textarea")) if (!field.reportValidity()) return;
      showStep(step + 1);
    };
    form.querySelector("#back").onclick = () => showStep(step - 1);
  }
  form.hidden = false;
  const fallback = "Your request could not be confirmed. Please try again or email hello@enhancevisualstudio.com.";

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (submit.disabled) return;
    if (panels.length && step < 3) return form.querySelector("#next").click();
    if (!form.reportValidity()) return;
    const data = Object.fromEntries(new FormData(form));
    data.kind = form.dataset.kind;
    const files = [...(form.querySelector("#photos")?.files || [])];
    const fingerprint = JSON.stringify([data,files.map(file => [file.name,file.size,file.lastModified])]);
    if (form.lastSent === fingerprint) {
      status.textContent = "Already submitted. Please email the studio for changes.";
      return;
    }
    submit.disabled = true;
    form.querySelectorAll("button:not(.session-slots button)").forEach(b => b.disabled = true);
    delete status.dataset.state;
    status.textContent = "Sending your request…";
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20000);

    try {
      if (files.length > 2) throw Error("Choose up to two images.");
      if (files.length) {
        data.images = [];
        for (const file of files) data.images.push(await makePreview(file));
      }
      const response = await fetch("/api/inquiry", {
        method: "POST",
        headers: { ...(files.length ? {"X-EVS-Previews":"1"} : {}), "Content-Type": "application/json", "Accept": "application/json" },
        body: JSON.stringify(data),
        credentials: "omit",
        signal: controller.signal,
      });
      const result = await response.json();
      if (!response.ok || result.ok !== true || typeof result.message !== "string") {
        if (panels.length && (response.status === 409 || (result.error || "").includes("check availability"))) {
          showStep(1);
          form.dispatchEvent(new Event("refresh-times"));
        }
        throw new Error(typeof result.error === "string" ? result.error : fallback);
      }
      form.lastSent = fingerprint;
      form.reset();
      if (panels.length) showStep(0);
      if (packageField) syncPackages();
      status.textContent = result.message;
    } catch (error) {
      status.dataset.state = "error";
      status.textContent = error.name === "AbortError"
        ? "Delivery could not be confirmed in time. Your request may still have arrived. Please email hello@enhancevisualstudio.com before sending it again."
        : error.name === "SyntaxError" || error instanceof TypeError ? fallback : error.message;
    } finally {
      clearTimeout(timeout);
      form.querySelectorAll("button:not(.session-slots button)").forEach(b => b.disabled = false);
    }
  });
}

const dropdown = document.querySelector(".dropdown");
document.addEventListener("click", event => {
  if (!dropdown.contains(event.target) || event.target.closest("a")) dropdown.open = false;
});
dropdown.addEventListener("keydown", event => {
  if (event.key === "Escape") {
    event.stopPropagation();
    dropdown.open = false;
    dropdown.querySelector("summary").focus();
  }
});

async function makePreview(file) {
  if (file.size > 8000000 || !["image/jpeg","image/png","image/webp"].includes(file.type)) {
    throw Error("Choose JPEG, PNG or WebP files under 8 MB.");
  }
  const image = await createImageBitmap(file).catch(() => { throw Error("Unable to read this image. Choose another file."); });
  const scale = Math.min(1,480 / Math.max(image.width,image.height));
  const canvas = document.createElement("canvas");
  const width = canvas.width = Math.max(1,Math.round(image.width * scale));
  const height = canvas.height = Math.max(1,Math.round(image.height * scale));
  const ctx = canvas.getContext("2d",{alpha:false});
  ctx.drawImage(image,0,0,width,height);
  image.close();
  const rgba = ctx.getImageData(0,0,width,height).data;
  let rgb = "";
  for (let i=0;i<rgba.length;i+=4) rgb += String.fromCharCode(rgba[i],rgba[i+1],rgba[i+2]);
  return {width,height,pixels:btoa(rgb)};
}
