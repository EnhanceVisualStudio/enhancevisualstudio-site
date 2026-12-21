// Run on a developer machine with Playwright and the local preview server.
const assert = require("node:assert/strict");
const { chromium } = require(process.env.EVS_PLAYWRIGHT_MODULE || "playwright");
const origin = "http://127.0.0.1:8000";
(async () => {
  const browser = await chromium.launch({ ...(process.env.EVS_CHROME_EXECUTABLE ? { executablePath: process.env.EVS_CHROME_EXECUTABLE } : {}), headless: true });
  const results = [];
  try {
    for (const width of [320, 390, 768, 1440]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      const errors = [];
      page.on("pageerror", error => errors.push(error.message));
      let mode = "success", attempts = 0, submissions = [];
      await page.route("**/*", async route => {
        const request = route.request(), url = new URL(request.url());
        if (url.origin !== origin) return route.abort();
        if (url.pathname === "/api/studio/availability") {
          const duration = Number(url.searchParams.get("duration"));
          return route.fulfill({ json: { ok: true, date: url.searchParams.get("date"), duration,
            amount: duration / 60 * 5000, starts: [480, 510, 750, 1080].filter(start => start + duration <= 1200) } });
        }
        if (url.pathname !== "/api/studio/reservations") return route.continue();
        attempts++;
        const data = request.postDataJSON(); submissions.push(data);
        if (mode === "notification-failed") return route.fulfill({ status: 503, json: { ok: false, error: "Your time may be held, but the studio notification could not be confirmed. Do not send payment. Retry without changing your details." } });
        return route.fulfill({ status: 201, json: { ok: true, reference: "EVS-R-11111111-1111-1111-1111-111111111111",
          status: "pending", date: data.date, start: data.start, duration: data.duration, amount: data.duration / 60 * 5000,
          payment: { method: data.paymentMethod, label: "MAJORITY", recipient:"Raheim Romario D.",url:"https://pay.majority.com/pay/raheimruls", instructions: "Local test instructions. No payment should be sent." },
          message: "Your time is held pending payment verification. The studio will confirm by email." } });
      });
      await page.goto(origin + "/studio-rental.html");
      await page.locator("#rental-times button").first().waitFor();
      assert.equal(await page.locator("[type=submit]").isDisabled(), true);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true, "No horizontal overflow at " + width);
      if (width < 1080) {
        await page.locator(".menu-button").click();
        assert.equal(await page.getByRole("link", { name: "Rent the Studio", exact: true }).first().isVisible(), true);
        await page.locator(".menu-button").click();
      }
      await page.locator("#rental-duration").selectOption("150");
      await page.waitForFunction(() => document.querySelector("#summary-total").textContent === "$125");
      await page.locator("#rental-times button").first().click();
      await page.locator("#rental-name").fill("Local Browser Test");
      await page.locator("#rental-email").fill("test@example.invalid");
      await page.locator("#rental-people").fill("3");
      await page.locator("#rental-message").fill("A mocked studio portrait test session.");
      assert.equal(await page.locator("#payment-link").isVisible(),false);
      await page.locator("[name=agreement]").check();
      mode = "notification-failed";
      await page.locator("[type=submit]").click();
      await page.waitForFunction(() => document.querySelector("#rental-status").textContent.includes("may be held"));
      assert.equal(await page.locator("#rental-name").isDisabled(), true, "Uncertain retries preserve exact details");
      assert.equal(await page.locator("[type=submit]").isDisabled(), false);
      mode = "success";
      await page.locator("[type=submit]").click();
      await page.locator("#rental-result").waitFor();
      assert.deepEqual(submissions[0], submissions[1], "Retry must include all fields and the same request ID");
      assert.equal(attempts, 2);
      assert((await page.locator("#reservation-details").innerText()).includes("$125"));
      assert((await page.locator("#rental-result .eyebrow").innerText()).toLowerCase().includes("payment pending"));
      assert.equal(await page.locator("#payment-link").getAttribute("href"),"https://pay.majority.com/pay/raheimruls");
      assert((await page.locator("#payment-recipient").innerText()).includes("Raheim Romario D."));
      assert((await page.locator("#reservation-details").innerText()).includes("EVS-R-"));
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth+1),true);
      assert.deepEqual(errors, []);
      results.push({ width, pendingReservation: true, retryPreserved: true });
      await page.close();
    }
    console.log(JSON.stringify({ ok: true, results, realPayments: 0, realEmails: 0 }));
  } finally { await browser.close(); }
})().catch(error => { console.error(error.message); process.exitCode = 1; });
