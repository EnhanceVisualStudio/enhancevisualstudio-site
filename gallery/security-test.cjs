const { chromium } = require(process.env.EVS_PLAYWRIGHT_MODULE || "playwright"),
  assert = require("node:assert/strict"),
  fs = require("node:fs");
(async () => {
  const b = await chromium.launch({
    executablePath: process.env.EVS_CHROME_EXECUTABLE,
  });
  const p = await b.newPage({ viewport: { width: 390, height: 844 } });
  try {
    p.setDefaultTimeout(4800);
    const session = await p.context().newCDPSession(p);
    await session.send("WebAuthn.enable");
    await session.send("WebAuthn.addVirtualAuthenticator", {
      options: {
        protocol: "ctap2",
        transport: "internal",
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
        automaticPresenceSimulation: true,
      },
    });
    const base = "http://localhost:" + process.env.PORT;
    const code = fs
      .readFileSync(process.env.EVS_PREVIEW_DIR + "/admin.txt", "utf8")
      .trim();
    p.on("pageerror", (e) => console.log(e.message));
    p.on("dialog", (d) => d.accept());
    await p.goto(base + "/admin");
    assert.equal(
      (await p.request.get(base + "/api/gallery/admin/security")).status(),
      401,
    );
    await p.fill("#login input", code);
    await p.click("#login button");
    await p.click('[href="#security"]');
    const submit = async () => {
      await p.fill("#key-settings input", code);
      await p.click("#key-settings button");
    };
    await submit();
    await p.waitForSelector("text=One passkey registered", {
      state: "visible",
    });
    await p.click("#signout");
    await p.click("#passkey");
    await p.click('[href="#security"]');
    await p.waitForSelector('li:has-text("Passkey sign-in")');
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await submit();
    await p.waitForSelector('li:has-text("Passkey removed")');
    await p.goto(base + "/cookies");
    await p.evaluate(() => {
      localStorage.setItem("evs-" + crypto.randomUUID(), "[]");
      localStorage.setItem("other", "1");
    });
    await p.click("#clear-favorites");
    assert.equal(
      await p.evaluate(() => Object.keys(localStorage).join()),
      "other",
    );
    console.log(
      "PASS private history, enrollment, sign-out, passkey login, removal, favorites isolation",
    );
  } catch (e) {
    console.log(
      await p
        .locator("#evg-note")
        .textContent({ timeout: 300 })
        .catch(() => ""),
    );
    throw e;
  } finally {
    await b.close();
  }
})();
