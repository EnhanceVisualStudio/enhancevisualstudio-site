export const editorial = {
  enabled: true,
  opacity: 20,
  length: 12,
  orientation: "up",
  x: "right",
  y: "center",
};
let stamp;
async function signature() {
  const font = await new FontFace(
    "EVS Montserrat Light",
    "url(/assets/fonts/montserrat-light.woff2)",
    { weight: "300" },
  ).load();
  document.fonts.add(font);
  const text = "© Enhance Visual Studio";
  const canvas = document.createElement("canvas");
  const c = canvas.getContext("2d");
  function setup() {
    c.font = '300 160px "EVS Montserrat Light"';
    if ("letterSpacing" in c) c.letterSpacing = "10px";
    c.fillStyle = "#ffffff";
  }
  setup();
  const m = c.measureText(text);
  canvas.width = Math.ceil(m.actualBoundingBoxLeft + m.actualBoundingBoxRight);
  canvas.height = Math.ceil(
    m.actualBoundingBoxAscent + m.actualBoundingBoxDescent,
  );
  setup();
  c.fillText(text, m.actualBoundingBoxLeft, m.actualBoundingBoxAscent);
  return canvas;
}
export async function drawMark(c, style) {
  if (!style.enabled) return;
  const image = await (stamp ??= signature().catch((e) => {
    stamp = null;
    throw e;
  }));
  const { width: w, height: h } = c.canvas;
  const vertical = style.orientation !== "horizontal";
  const length = Math.min(
    (h * style.length) / 100,
    (vertical ? h : w) * 0.97,
    ((vertical ? w : h) * 0.97 * image.width) / image.height,
  );
  const thickness = (length * image.height) / image.width;
  const dx = (vertical ? thickness : length) / 2,
    dy = (vertical ? length : thickness) / 2;
  const x =
    style.x === "right"
      ? w * 0.985 - dx
      : style.x === "left"
        ? w * 0.015 + dx
        : w / 2;
  const y =
    style.y === "bottom"
      ? h * 0.985 - dy
      : style.y === "top"
        ? h * 0.015 + dy
        : h / 2;
  c.save();
  c.translate(x, y);
  c.rotate(
    ({ up: -1, down: 1, horizontal: 0 }[style.orientation] * Math.PI) / 2,
  );
  c.globalAlpha = style.opacity / 100;
  c.imageSmoothingEnabled = true;
  c.imageSmoothingQuality = "high";
  c.drawImage(image, -length / 2, -thickness / 2, length, thickness);
  c.restore();
}
export async function digest(file) {
  const raw = await file.arrayBuffer();
  if (raw.byteLength < 3 || new Uint8Array(raw, 0, 3).join() !== "255,216,255")
    throw Error("Invalid JPEG");
  return Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", raw)),
    (n) => n.toString(16).padStart(2, "0"),
  ).join("");
}
export async function resize(file, style, knownHash) {
  if (file.size > 64000000 || !/^.*\.jpe?g$/i.test(file.name))
    throw Error("Choose a JPEG up to 64 MB");
  const hash = knownHash || (await digest(file));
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
      await drawMark(c, style);
      const blob = await new Promise((ok, bad) =>
        canvas.toBlob(
          (b) => (b ? ok(b) : bad(Error("JPEG encoding failed"))),
          "image/jpeg",
          size === 520 ? 0.78 : 0.87,
        ),
      );
      if (blob.size > (size === 520 ? 600000 : 4000000))
        throw Error("Preview exceeds the size limit");
      files.push(blob);
      canvas.width = 1;
    }
  } finally {
    bitmap.close();
  }
  return { hash, files };
}
function select(id, label, choices) {
  return (
    "<label>" +
    label +
    '<select id="wm-' +
    id +
    '">' +
    Object.entries(choices)
      .map(([k, v]) => '<option value="' + k + '">' + v + "</option>")
      .join("") +
    "</select></label>"
  );
}
export function panel() {
  return `<details class="usage watermark"><summary>Watermark &amp; previews</summary>
 <p>© Enhance Visual Studio · Montserrat Light · white</p>
 <fieldset id="wm-controls" class="fields">
 <label><input id="wm-enabled" type="checkbox"> Watermark previews</label>
 <label>Opacity <output id="wm-alpha"></output><input id="wm-opacity" type="range" min="1" max="100"></label>
 <label>Length <output id="wm-size"></output> of height<input id="wm-length" type="range" min="5" max="60"></label>
 ${select("orientation", "Reading direction", { up: "Bottom to top", down: "Top to bottom", horizontal: "Left to right" })}
 ${select("x", "Horizontal position", { left: "Left", center: "Center", right: "Right" })}
 ${select("y", "Vertical position", { top: "Top", center: "Center", bottom: "Bottom" })}
 <div class="wide bar"><button id="wm-reset">Editorial preset</button><button id="wm-default">Save as defaults</button></div>
 </fieldset>
 <label>Preview photograph<select id="wm-photo"></select></label>
 <div class="bar"><button id="wm-preview">Preview on photo</button><button id="wm-zoom" hidden>Actual pixels</button></div>
 <div class="wm-frame" hidden><img id="wm-sample" alt="Private example of the selected preview settings"></div>
 <p>Only previews and thumbnails change. Originals and gallery access stay intact. Keep this tab open. Interrupted batches can resume here.</p>
 <div class="bar"><button class="button" id="wm-apply">Regenerate previews</button><button id="wm-discard" hidden>Discard staged previews</button></div>
 <progress id="wm-progress" value="0" max="1" hidden></progress>
 <p role="status" id="wm-status"></p><ul id="wm-failed"></ul></details>`;
}
export async function controls({
  a,
  photos,
  done,
  call,
  route,
  $,
  safe,
  busy,
  lock,
}) {
  const el = (k) => $("#wm-" + k);
  let state = await call("wm/status" + route),
    style = state.job
      ? JSON.parse(state.job.style)
      : { ...editorial, ...JSON.parse(a.mark || "{}"), enabled: !!a.watermark };
  const status = (t) => (el("status").textContent = t);
  const photoList = () => photos().filter((p) => p.ready);
  const image = el("sample");
  let rendered = "",
    cache,
    version = 0,
    previewURL;
  function set(s) {
    style = { ...s };
    for (const k in editorial)
      if (k === "enabled") el(k).checked = s[k];
      else el(k).value = s[k];
    el("alpha").textContent = s.opacity + "%";
    el("size").textContent = s.length + "%";
  }
  set(style);
  const sync = () => {
    const selected = el("photo").value;
    el("photo").replaceChildren(
      ...photoList().map((p) => new Option(p.name, p.id)),
    );
    if (photoList().some((p) => p.id === selected))
      el("photo").value = selected;
    else if (photoList().some((p) => p.id === a.cover))
      el("photo").value = a.cover;
    el("preview").disabled = !photoList().length;
  };
  sync();
  const jobUI = () => {
    const job = state.job;
    el("controls").disabled = !!job;
    el("discard").hidden = job?.phase !== "building";
    el("apply").textContent = !job
      ? "Regenerate previews"
      : job.phase === "building"
        ? "Resume regeneration"
        : "Finish cleanup";
    if (job) {
      $(".watermark").open = true;
      status(
        job.phase === "building"
          ? state.files.filter((p) => p.ready).length +
              " previews staged. Resume to finish."
          : "Finish clearing temporary files.",
      );
    }
  };
  jobUI();
  async function source(id) {
    const r = await fetch("/api/gallery/admin/wm/source" + route + "&p=" + id, {
      cache: "no-store",
      signal: AbortSignal.timeout(180000),
    });
    if (!r.ok)
      throw Error(
        (await r.json().catch(() => ({}))).error || "Original unavailable",
      );
    const file = new File([await r.blob()], "original.jpg", {
      type: "image/jpeg",
    });
    const hash = await digest(file);
    if (hash !== r.headers.get("X-Original-SHA256"))
      throw Error("Original fingerprint mismatch");
    return { file, hash };
  }
  async function preview() {
    const id = el("photo").value,
      token = ++version;
    if (!id) return;
    status("Checking original…");
    if (cache?.id !== id) cache = { id, promise: source(id) };
    try {
      const { file, hash } = await cache.promise;
      const snapshot = JSON.stringify(style);
      const { files } = await resize(file, style, hash);
      if (token !== version) return;
      if (previewURL) URL.revokeObjectURL(previewURL);
      previewURL = URL.createObjectURL(files[1]);
      image.src = previewURL;
      await image.decode();
      if (token !== version) return;
      image.parentElement.hidden = false;
      el("zoom").hidden = false;
      rendered = snapshot;
      status("Private preview only. No changes applied.");
    } catch (e) {
      if (token === version) {
        cache = null;
        status(e.message);
      }
    }
  }
  let timer;
  function invalidate() {
    ++version;
    rendered = "";
    clearTimeout(timer);
    if (previewURL) timer = setTimeout(preview, 260);
  }
  el("preview").onclick = preview;
  el("photo").onchange = invalidate;
  el("zoom").onclick = () => {
    const frame = image.parentElement,
      zoom = frame.classList.toggle("zoom");
    el("zoom").textContent = zoom ? "Fit photo" : "Actual pixels";
    frame.scrollLeft =
      (frame.scrollWidth - frame.clientWidth) *
      { left: 0, center: 0.5, right: 1 }[style.x];
    frame.scrollTop =
      (frame.scrollHeight - frame.clientHeight) *
      { top: 0, center: 0.5, bottom: 1 }[style.y];
  };
  el("controls").oninput = () => {
    const s = {};
    for (const k in editorial)
      s[k] =
        k === "enabled"
          ? el(k).checked
          : typeof editorial[k] === "number"
            ? +el(k).value
            : el(k).value;
    set(s);
    invalidate();
  };
  el("reset").onclick = () => {
    set(editorial);
    invalidate();
  };
  el("default").onclick = safe(async () => {
    await call("watermark-defaults", style);
    status("Default saved for future albums.");
  });
  const request = (action, job, id = "", data = {}) =>
    call("wm/" + action + route + "&job=" + job + "&p=" + id, data);
  async function run(discard) {
    if (busy()) return;
    let job = state.job?.job;
    const list = photoList();
    if (!job && list.length && rendered !== JSON.stringify(style)) {
      await preview();
      status(
        rendered
          ? "Review the preview, then select Regenerate previews again."
          : el("status").textContent,
      );
      return;
    }
    if (
      !job &&
      !confirm(
        "Apply these settings to " +
          list.length +
          " photographs in " +
          a.title +
          "? Only previews and thumbnails will be replaced.",
      )
    )
      return;
    if (
      discard &&
      !confirm("Discard this unfinished batch and keep the current previews?")
    )
      return;
    clearTimeout(timer);
    ++version;
    cache = null;
    el("preview").disabled = true;
    el("photo").disabled = true;
    lock(true);
    el("controls").disabled = true;
    el("apply").disabled = el("discard").disabled = true;
    const progress = el("progress");
    progress.hidden = false;
    progress.max = list.length || 1;
    progress.value = 0;
    el("failed").replaceChildren();
    try {
      if (!job) job = (await call("wm/begin" + route, { style })).job;
      if (discard) await request("discard", job);
      else if (!state.job || state.job.phase === "building") {
        const ready = new Set(
          state.files.filter((f) => f.ready).map((f) => f.photo),
        );
        let failures = 0;
        for (const p of list) {
          status(
            "Generating " +
              (progress.value + 1) +
              " of " +
              list.length +
              " · " +
              p.name,
          );
          try {
            if (!ready.has(p.id)) {
              const { file, hash } = await source(p.id);
              const parts = (await resize(file, style, hash)).files.slice(1);
              const staged = await request("stage", job, p.id, {
                hash,
                sizes: parts.map((f) => f.size),
              });
              if (!staged.ready) {
                for (const [i, k] of ["preview", "thumb"].entries()) {
                  const r = await fetch(
                    "/api/gallery/admin/wm/upload" +
                      route +
                      "&job=" +
                      job +
                      "&p=" +
                      p.id +
                      "&k=" +
                      k,
                    {
                      method: "PUT",
                      body: parts[i],
                      headers: { "Content-Type": "image/jpeg" },
                      signal: AbortSignal.timeout(180000),
                    },
                  );
                  if (!r.ok)
                    throw Error(
                      (await r.json().catch(() => ({}))).error ||
                        "Upload failed",
                    );
                }
                await request("finish", job, p.id);
              }
            }
          } catch (e) {
            const li = document.createElement("li");
            li.textContent = p.name + " · " + e.message;
            el("failed").append(li);
            failures++;
            if ([401, 409, 429].includes(e.status)) break;
          }
          progress.value++;
        }
        if (failures)
          throw Error(
            failures + " failed. Existing previews unchanged. Resume to retry.",
          );
        await request("commit", job);
      }
      progress.value = 0;
      while (!(await request("clean", job)).done) {
        progress.value++;
        status(
          "Cleaning temporary previews · " +
            progress.value +
            " of " +
            list.length,
        );
      }
      const discarded = discard || state.job?.phase === "discard";
      if (previewURL) URL.revokeObjectURL(previewURL);
      await done(discarded);
    } catch (e) {
      try {
        state = await call("wm/status" + route);
        jobUI();
      } catch {
        status("Reload the gallery to resume.");
        return;
      }
      status(e.message);
    } finally {
      lock(false);
      if (!image.isConnected) return;
      sync();
      el("photo").disabled = false;
      el("apply").disabled = el("discard").disabled = false;
    }
  }
  el("apply").onclick = () => run(false);
  el("discard").onclick = () => run(true);
  return sync;
}
