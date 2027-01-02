const assert = require("node:assert/strict");
module.exports = async function testSharing(browser, url, pass, original) {
  for (const [agent, width, label] of [
    ["iPhone", 375, "Save to Photos"],
    ["Macintosh", 768, "Save to Photos"],
    ["Android", 360, "Share photo"],
    ["Desktop", 1280, null],
    ["iPhone unsupported", 320, null],
  ]) {
    const page = await browser.newPage({
      userAgent: agent,
      hasTouch: true,
      viewport: { width, height: 812 },
    });
    page.setDefaultTimeout(5000);
    await page.addInitScript(() => {
      Object.defineProperties(navigator, {
        platform: {
          value: navigator.userAgent === "Macintosh" ? "MacIntel" : "Linux",
        },
        maxTouchPoints: { value: 5 },
        canShare: {
          value: ({ files }) =>
            !navigator.userAgent.includes("unsupported") &&
            files[0].type === "image/jpeg",
        },
        share: {
          value: async ({ files: [file] }) => {
            if (window.cancelShare)
              throw new DOMException("Canceled", "AbortError");
            window.shared = Array.from(
              new Uint8Array(await file.arrayBuffer()),
            );
          },
        },
      });
    });
    await page.goto(url);
    await page.fill("#unlock input", pass);
    await page.click("#unlock button");
    await page.click('[data-view="0"]');
    assert.equal(await page.isVisible("#share-photo"), !!label);
    assert(await page.isVisible("#save"));
    if (label) {
      assert.equal(await page.innerText("#share-photo"), label);
      assert(
        await page.evaluate(
          () => document.querySelector("#light").scrollWidth <= innerWidth,
        ),
      );
      if (agent === "iPhone" && process.env.EVS_SCREENSHOT)
        await page.screenshot({ path: process.env.EVS_SCREENSHOT });
      await page.tap("#share-photo");
      await page.waitForFunction(() => window.shared);
      assert(
        Buffer.from(await page.evaluate(() => window.shared)).equals(original),
      );
      await page.evaluate(() => {
        window.shared = null;
        window.cancelShare = true;
      });
      await page.tap("#share-photo");
      await page.waitForSelector("#share-photo:enabled");
      assert.equal(await page.evaluate(() => window.shared), null);
      await page.evaluate(() => {
        window.cancelShare = false;
        Object.defineProperty(navigator, "userActivation", {
          value: { isActive: false },
        });
      });
      await page.tap("#share-photo");
      await page.getByText(/Original ready/).waitFor();
      await page.tap("#share-photo");
      await page.waitForFunction(() => window.shared);
      await page.evaluate(() => {
        window.shared = null;
      });
      await page.route("**/ticket?*", (route) =>
        route.fulfill({ status: 403, json: { error: "Denied" } }),
      );
      await page.tap("#share-photo");
      await page.getByText(/Try Download/).waitFor();
      assert.equal(await page.evaluate(() => window.shared), null);
    }
    await page.close();
    console.log("PASS", agent, width);
  }
};
