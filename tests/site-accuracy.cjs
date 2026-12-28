const assert = require("node:assert/strict");
const { chromium } = require(process.env.EVS_PLAYWRIGHT_MODULE || "playwright");
const origin = process.env.EVS_TEST_SITE || "http://127.0.0.1:8792";

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.EVS_CHROME_EXECUTABLE });
  try {
    const page = await browser.newPage();
    await page.goto(origin + "/", { waitUntil: "domcontentloaded" });
    await page.evaluate(() => document.fonts.ready);
    for (const width of [320, 390, 600, 760, 768, 1024, 1280, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      const title = await page.locator("#home-title").evaluate(el => {
        const range = document.createRange();
        range.selectNodeContents(el);
        const rects = [...range.getClientRects()];
        return {
          text: el.textContent,
          aligned: Math.max(...rects.map(r => r.top)) < Math.min(...rects.map(r => r.bottom)),
          fits: rects.every(r => r.left >= 0 && r.right <= innerWidth) &&
            el.scrollWidth <= el.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth,
        };
      });
      assert.deepEqual(title, { text: "Pose. Click. Enhance", aligned: true, fits: true }, String(width));
    }
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      for (const path of ["events", "faq", "privacy", "policies", "contact", "book", "studio-rental"]) {
        const response = await page.goto(origin + "/" + path, { waitUntil: "domcontentloaded" });
        assert.equal(response.status(), 200);
        if (path === "events") await page.waitForSelector("#gallery-search");
        if (path === "faq") await page.locator("summary").filter({hasText:"Where is my gallery?"}).click();
        await page.evaluate(() => document.fonts.ready);
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), path + " " + width);
      }
    }
    console.log("PASS slogan, directory, FAQ, privacy, policies, contact and booking layouts", origin);
  } finally {
    await browser.close();
  }
})();
