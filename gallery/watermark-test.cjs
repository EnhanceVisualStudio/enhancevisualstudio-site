const fs = require("node:fs"),
  assert = require("node:assert/strict");
const { chromium } = require(process.env.EVS_PLAYWRIGHT_MODULE || "playwright");
const site = "http://127.0.0.1:8792";
(async () => {
  const b = await chromium.launch({
    executablePath: process.env.EVS_CHROME_EXECUTABLE,
  });
  const page = await b.newPage({ viewport: { width: 1440, height: 920 } });
  const n = Number(process.env.COUNT || 3);
  page.on("dialog", (d) => d.accept());
  page.on("pageerror", (e) => console.log(e.message));
  page.setDefaultTimeout(10000);
  const $ = (s) => page.locator(s);
  const waitDone = async () => {
    await page.waitForFunction(
      () =>
        document.querySelector("#wm-status")?.textContent.includes("failed") ||
        !document.querySelector(".watermark")?.open,
      null,
      { timeout: 240000 },
    );
    await page.waitForSelector("#files");
  };
  try {
    await page.goto(site + "/admin");
    await page.fill(
      "#login input",
      fs
        .readFileSync(process.env.EVS_PREVIEW_DIR + "/admin.txt", "utf8")
        .trim(),
    );
    await page.click("#login button");
    await page.click('[href="#new"]');
    await page.fill("[name=title]", "Synthetic watermark test");
    await page.uncheck("[name=watermark]");
    await page.click("#settings button");
    await page.waitForSelector("#files");
    const share = page.url().split("#")[1],
      route = "?a=" + share;
    const api = async (k) =>
      (await page.request.get(site + "/api/gallery/admin/" + k)).json();
    const info = async () =>
      (await api("list")).albums.find((x) => x.share === share);
    const album = async () => (await api("album" + route)).photos;
    await page.evaluate((n) => {
      const dt = new DataTransfer();
      for (let i = 0; i < n; i++) {
        const c = document.createElement("canvas");
        const side = i < 3 ? 1200 : 240;
        c.width = i % 3 === 0 ? side * 0.66 : side;
        c.height = i % 3 === 1 ? side * 0.66 : side;
        const ctx = c.getContext("2d");
        ctx.fillStyle = "#252525";
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.fillStyle = "#eee";
        ctx.fillText("Studio test " + i, 40, 45);
        dt.items.add(
          new File(
            [
              Uint8Array.from(
                atob(c.toDataURL("image/jpeg").split(",")[1]),
                (c) => c.charCodeAt(0),
              ),
            ],
            i + ".jpg",
            { type: "image/jpeg" },
          ),
        );
      }
      const f = document.querySelector("#files");
      f.files = dt.files;
      f.dispatchEvent(new Event("change"));
    }, n);
    await page.waitForFunction(
      () =>
        document
          .querySelector("#evg-note")
          .textContent.includes("Batch complete"),
      null,
      { timeout: 240000 },
    );
    const before = await album(),
      a = await info();
    assert.equal(before.length, n);
    const path = "/api/gallery/admin/wm/source" + route + "&p=" + before[0].id;
    const clean = await (await page.request.get(site + path)).body();
    const guest = await b.newPage();
    assert.equal((await guest.request.get(site + path)).status(), 401);
    const preview = async (p) =>
      (
        await page.request.get(
          site +
            "/api/gallery/admin/media" +
            route +
            "&p=" +
            p.id +
            "&k=preview",
        )
      ).body();
    const unmarked = await preview(before[0]);
    await page.click(".watermark summary");
    await page.check("#wm-enabled");
    await page.click("#wm-preview");
    await page.waitForSelector("#wm-sample");
    await page.selectOption("#wm-orientation", "horizontal");
    await page.selectOption("#wm-x", "left");
    await page.selectOption("#wm-y", "bottom");
    await page.click("#wm-reset");
    await page.click("#wm-preview");
    await page.waitForFunction(() =>
      document
        .querySelector("#wm-status")
        .textContent.includes("Private preview"),
    );
    await page.click("#wm-default");
    await page.waitForFunction(() =>
      document
        .querySelector("#wm-status")
        .textContent.includes("Default saved"),
    );
    assert.equal(JSON.parse((await api("list")).defaults).opacity, 20);
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 850 });
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        "overflow " + width,
      );
    }
    await page.route(
      "**/wm/source**",
      async (r) =>
        r.fulfill({ status: 503, json: { error: "synthetic failure" } }),
      { times: 1 },
    );
    await page.click("#wm-apply");
    await page.waitForSelector("#wm-failed li", { timeout: 240000 });
    await page.waitForFunction(
      () => !document.querySelector("#wm-apply").disabled,
      null,
      { timeout: 240000 },
    );
    assert((await preview(before[0])).equals(unmarked));
    assert.equal((await info()).watermark, 0);
    console.log("PASS isolated failure, gallery unchanged", n);
    await page.click("#wm-apply");
    await waitDone();
    assert.equal((await info()).watermark, 1);
    assert.equal((await info()).live, 0);
    assert.equal((await info()).cover, a.cover);
    assert.deepEqual(
      (await album()).map((x) => [x.id, x.name]),
      before.map((x) => [x.id, x.name]),
    );
    assert((await (await page.request.get(site + path)).body()).equals(clean));
    for (const p of before.slice(0, 3)) {
      const buffer = await preview(p);
      const bounds = await page.evaluate(async (data) => {
        const bitmap = await createImageBitmap(
          await (await fetch("data:image/jpeg;base64," + data)).blob(),
        );
        const c = document.createElement("canvas");
        const w = (c.width = bitmap.width),
          h = (c.height = bitmap.height);
        const ctx = c.getContext("2d");
        ctx.drawImage(bitmap, 0, 0);
        const pixels = ctx.getImageData(0, 0, w, h).data;
        let ymin = h,
          ymax = 0,
          xmax = 0,
          peak = 0;
        for (let y = 0; y < h; y++)
          for (let x = Math.floor(w * 0.9); x < w; x++) {
            let v = pixels[(y * w + x) * 4];
            if (v > 41) {
              ymin = Math.min(ymin, y);
              ymax = Math.max(ymax, y);
              xmax = Math.max(xmax, x);
              peak = Math.max(peak, v);
            }
          }
        return [
          w,
          h,
          (ymax - ymin) / h,
          (ymin + ymax) / 2 / h,
          (w - xmax) / w,
          peak,
        ];
      }, buffer.toString("base64"));
      console.log(bounds);
      assert(
        Math.abs(bounds[2] - 0.12) < 0.016 &&
          Math.abs(bounds[3] - 0.5) < 0.01 &&
          Math.abs(bounds[4] - 0.015) < 0.01,
      );
    }
    await page.click(".watermark summary");
    await page.uncheck("#wm-enabled");
    await page.click("#wm-preview");
    await page.waitForSelector("#wm-sample");
    await page.click("#wm-apply");
    await waitDone();
    assert.equal((await info()).watermark, 0);
    assert((await preview(before[0])).equals(unmarked));
    console.log(
      "PASS original, draft, order, cover, mobile and desktop, reversible watermark",
      n,
    );
  } catch (e) {
    console.log(
      await page.evaluate(() => [
        document.querySelector("#evg-note")?.textContent,
        document.querySelector("#wm-status")?.textContent,
        document.querySelector("#wm-failed")?.textContent?.slice(0, 100),
      ]),
    );
    throw e;
  } finally {
    await b.close();
  }
})();
