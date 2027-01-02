const fs = require("node:fs"),
  assert = require("node:assert/strict"),
  { chromium } = require(process.env.EVS_PLAYWRIGHT_MODULE || "playwright"),
  { unzipSync } = require("fflate"),
  crypto = require("node:crypto");
const origin = "http://127.0.0.1:8792",
  dir = process.env.EVS_PREVIEW_DIR,
  count = Number(process.env.COUNT || 4);
(async () => {
  const b = await chromium.launch({
    executablePath: process.env.EVS_CHROME_EXECUTABLE,
  });
  const pass = crypto.randomUUID();
  try {
    const p = await b.newPage(),
      g = await b.newPage({
        viewport: { width: 390, height: 844 },
        hasTouch: true,
      });
    for (const tab of [p, g]) {
      tab.setDefaultTimeout(6500);
      tab.on("pageerror", (e) => console.error(e.message));
      tab.on("response", (r) => {
        if (r.status() >= 400 && r.status() !== 401)
          console.log(r.url().split("?")[0], r.status());
      });
    }
    await p.goto(origin + "/admin");
    await p.fill("#login input", fs.readFileSync(dir + "/admin.txt", "utf8"));
    await p.click("#login button");
    await p.click('a[href="#new"]');
    assert.equal(await p.inputValue("#expiry-mode"), "never");
    assert(await p.isHidden("[name=expires]"));
    await p.selectOption("#expiry-mode", "scheduled");
    assert(
      await p
        .locator("[name=expires]")
        .evaluate((el) => el.validity.valueMissing),
    );
    await p.fill("[name=expires]", "2035-10-12T16:30");
    await p.fill("[name=title]", "Gallery QA " + count);
    await p.fill("[name=event]", "2026-08-11");
    await p.fill("[name=pass]", pass);
    await p.check("[name=watermark]");
    await p.click("#settings button");
    await p.waitForSelector("#files");
    assert.equal(await p.inputValue("#expiry-mode"), "scheduled");
    assert.equal(await p.inputValue("[name=expires]"), "2035-10-12T16:30");
    await p.selectOption("#expiry-mode", "never");
    await p.click("#settings button");
    await p.getByText("Settings saved.", { exact: true }).waitFor();
    await p.reload();
    await p.waitForSelector("#files");
    assert.equal(await p.inputValue("#expiry-mode"), "never");
    assert(await p.isHidden("[name=expires]"));
    const share = p.url().split("#")[1],
      url = origin + "/events#" + share;
    const req = async (path) => g.request.get(origin + "/api/gallery/" + path);
    assert.equal((await req("admin/list")).status(), 401);
    assert.equal((await req("album?a=" + share)).status(), 404);
    const originals = await p.evaluate((n) => {
      let dt = new DataTransfer(),
        c = document.createElement("canvas");
      c.width = 300;
      c.height = 200;
      const ctx = c.getContext("2d");
      let first;
      for (let i = 0; i < n; i++) {
        ctx.fillStyle = "hsl(" + i * 33 + " 44% 26%)";
        ctx.fillRect(0, 0, 300, 200);
        ctx.fillStyle = "white";
        ctx.font = "32px Georgia";
        ctx.fillText("Test " + i, 40, 100);
        let jpeg = c.toDataURL("image/jpeg").split(",")[1];
        if (!i) first = jpeg;
        dt.items.add(
          new File(
            [Uint8Array.from(atob(jpeg), (x) => x.charCodeAt(0))],
            i + ".jpg",
            { type: "image/jpeg" },
          ),
        );
      }
      const picker = document.querySelector("#files");
      picker.files = dt.files;
      picker.dispatchEvent(new Event("change"));
      return first;
    }, count);
    await p.waitForFunction(
      () =>
        document
          .querySelector("#evg-note")
          .textContent.includes("Batch complete") ||
        (!document.querySelector("#retry")?.hidden &&
          document.querySelector("#retry")),
      null,
      { timeout: 300000 },
    );
    console.log(await p.innerText("#evg-note"), await p.innerText("#upload"));
    assert((await p.innerText("#evg-note")).includes("Batch complete"));
    p.once("dialog", (d) => d.accept());
    await p.check("[name=live]");
    await p.click("#settings button");
    await p.waitForFunction(() =>
      document.querySelector("#evg-note").textContent.includes("saved"),
    );
    assert((await (await req("list")).text()).includes(share));
    const album = async () => (await req("album?a=" + share)).json();
    await g.goto(origin + "/events");
    const directoryCard = g.locator('.collection[href="#' + share + '"]');
    await directoryCard.waitFor();
    assert.match(await directoryCard.innerText(), /Private/);
    await g.fill("#gallery-search", "Gallery QA " + count);
    await g.click("[data-access=Public]");
    assert.equal(await directoryCard.count(), 0);
    await g.click("[data-access=Private]");
    await directoryCard.focus();
    await g.keyboard.press("Enter");
    await g.waitForURL(url);
    const media =
      "media?a=" +
      share +
      "&p=" +
      (await p.locator("article").first().getAttribute("data-id"));
    assert.equal((await req(media + "&k=thumb")).status(), 401);
    await g.fill("#unlock input", "wrong");
    await g.click("#unlock button");
    await g.getByText("Incorrect password").waitFor();
    await g.fill("#unlock input", pass);
    await g.click("#unlock button");
    await g.waitForSelector(".heart");
    const data = await album();
    assert.equal(data.photos.length, count);
    assert.equal(await g.locator("article").count(), Math.min(36, count));
    assert.equal((await req(media + "&k=original")).status(), 403);
    await g.locator(".heart").first().click();
    await g.click("#fav");
    assert.equal(await g.locator("article").count(), 1);
    await g.click("#fav");
    await g.locator(".pick input").first().check();
    await g.locator("[data-view]").first().click();
    await g.keyboard.press("ArrowRight");
    assert((await g.innerText("#position")).includes("2 /"));
    await g.keyboard.press("ArrowLeft");
    let download = async (selector) => {
      let [file] = await Promise.all([
        g.waitForEvent("download"),
        g.click(selector),
      ]);
      return fs.readFileSync(await file.path());
    };
    let original = await download("#save");
    await require("./share-test.cjs")(b, url, pass, original);
    assert(
      original.equals(Buffer.from(originals, "base64")) ||
        data.photos[0].name !== "0.jpg",
    );
    await g.keyboard.press("Escape");
    await g.click("#chosen");
    assert(
      Object.values(unzipSync(await download("#archives button")))[0].every(
        (x, i) => x === original[i],
      ),
    );
    if (count <= 10) {
      await g.click("#all");
      const contents = unzipSync(await download("#archives button"));
      assert.equal(Object.keys(contents).length, count);
      assert(
        Object.values(contents).some((bytes) =>
          Buffer.from(bytes).equals(Buffer.from(originals, "base64")),
        ),
      );
      const [qr] = await Promise.all([
        p.waitForEvent("download"),
        p.click("#qr"),
      ]);
      assert(fs.readFileSync(await qr.path(), "utf8").includes("<svg"));
      const tile = p.locator(".manage-grid article").nth(1);
      const second = await tile.getAttribute("data-id");
      p.once("dialog", (d) => d.accept());
      await tile.locator("[data-act=cover]").click();
      await tile.getByText("★ Cover").waitFor();
      assert.equal((await album()).cover, second);
      await tile.locator("[data-act=up]").click();
      await p
        .locator(".manage-grid article:first-child[data-id='" + second + "']")
        .waitFor();
      await g.locator("[data-view]").first().click();
      const cdp = await g.context().newCDPSession(g);
      const touch = (type, touchPoints) =>
        cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
      await touch("touchStart", [{ x: 310, y: 305 }]);
      await touch("touchMove", [{ x: 70, y: 305 }]);
      await touch("touchEnd", []);
      await g.waitForFunction(() =>
        document.querySelector("#position").textContent.startsWith("2 /"),
      );
      await touch("touchStart", [
        { x: 140, y: 300 },
        { x: 180, y: 300 },
      ]);
      await touch("touchMove", [
        { x: 110, y: 300 },
        { x: 210, y: 300 },
      ]);
      await g.waitForFunction(() =>
        document.querySelector(".stage img").style.transform.includes("scale"),
      );
      await touch("touchEnd", []);
      await g.click("#play");
      await g.waitForFunction(() =>
        document.querySelector("#position").textContent.startsWith("3 /"),
      );
      await g.click("#close");
    }
    for (let width of [320, 390, 768, 1440]) {
      for (let t of [p, g]) {
        await t.setViewportSize({ width, height: 850 });
        assert(
          await t.evaluate(
            () =>
              document.documentElement.scrollWidth <= innerWidth &&
              document.querySelector(".site-scroll").scrollWidth <= innerWidth,
          ),
          "overflow " + width,
        );
      }
    }
    await g.reload();
    await g.waitForSelector(".heart");
    assert((await g.innerText("#fav")).includes("1"));
    p.once("dialog", (d) => d.accept());
    await p.click("#revoke");
    await p.waitForSelector(".albums");
    assert.equal((await req(media + "&k=thumb")).status(), 404);
    console.log(
      "PASS",
      count,
      "private, password, permissions, selected ZIP, favorite, keyboard, layout, revocation",
    );
  } finally {
    await b.close();
  }
})();
