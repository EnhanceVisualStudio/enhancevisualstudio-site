const { chromium } = require(process.env.EVS_PLAYWRIGHT_MODULE || "playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
(async () => {
  const {default:worker} = await import("../worker/inquiry.mjs");
  const browser = await chromium.launch({executablePath:process.env.EVS_CHROME_EXECUTABLE});
  const page = await browser.newPage();
  const origin = "http://127.0.0.1:8000";
  const errors = [], sent = [];
  page.setDefaultTimeout(5000);
  page.on("pageerror", e => errors.push(e.message));
  await page.route("**/*", async route => {
    const req = route.request(), url = new URL(req.url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname !== "/api/inquiry") return route.continue();
    const request = new Request(req.url(),{method:"POST",headers:{...req.headers(),"CF-Connecting-IP":"192.0.2.41"},body:req.postData()});
    const response = await worker.fetch(request,{ALLOWED_ORIGINS:origin,BOOKING_FROM:"test@example.invalid",INQUIRY_LIMITER:{limit:async()=>({success:true})},EMAIL:{send:async m=>{sent.push(m);return {messageId:"mock"}}}});
    await route.fulfill({status:response.status,json:await response.json()});
  });
  try {
    for(const width of [320,390,768,1440]){
      await page.setViewportSize({width,height:840});
      for(const file of fs.readdirSync(".").filter(f=>f.endsWith(".html"))){
        await page.goto(origin+"/"+file,{waitUntil:"domcontentloaded"});
        if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1)) errors.push([width,file]);
        if(file==="about.html"){
          assert.equal(await page.textContent("#founder-name"),"Raheim Dunkley");
          assert(!(await page.title()).includes("Meet Raheim"));
          await page.locator(".founder img").evaluate(img=>img.decode());
        }
        if(file==="book.html") assert.equal(await page.locator('#service option[value="studio-rental"]').count(),0);
        if(file==="contact.html"){
          assert.equal(await page.textContent('#service option[value="studio"]'),"Studio Photography");
          await page.selectOption("#service",{label:"Rent Photo Studio"});
          await page.fill("#name","Local rental test");
          await page.fill("#email","test@example.invalid");
          const message="Can I rent the studio for a two-hour session?";
          await page.fill("#message",message);
          await page.click("button[type=submit]");
          await page.waitForFunction(()=>document.querySelector(".form-status").textContent.includes("EVS-"));
          const mail=sent.at(-1);
          assert.equal(mail.to,"hello@enhancevisualstudio.com");
          assert(mail.text.split("\n").includes("Service: Rent Photo Studio"));
          assert(mail.text.includes(message));
        }
        if(file==="index.html"){
          await page.locator(".hero-media img").evaluate(img=>img.decode());
          if(process.env.EVS_SCREENSHOTS) await page.screenshot({path:"/private/tmp/evs"+width+".jpg",animations:"disabled"});
          if(width<1080) await page.click(".menu-button");
          await page.click("summary");
          assert(await page.isVisible(".dropdown a"));
        }
      }
    }
    await page.goto(origin+"/portfolio.html");
    assert.equal(await page.locator(".gallery-image").count(),9);
    assert.equal(await page.locator('[data-filter="engagements"], option[value="garden"]').count(),0);
    await page.selectOption("#album","silver");
    assert.equal(await page.locator("figure:visible").count(),2);
    await page.locator(".gallery-image:visible").first().click();
    await page.keyboard.press("ArrowRight");
    assert.equal(await page.textContent(".lightbox-count"),"2 of 2");
    await page.keyboard.press("Escape");
    for(const pack of ["essential","signature","creative-campaign","collective"]){
      const booking = pack!=="collective";
      await page.goto(origin+(booking?"/book.html?package="+pack:"/collective.html"));
      await page.fill("#name","Local test");
      await page.fill("#email","test@example.invalid");
      if(booking){
        await page.click("#next");
        await page.fill("#location","San Francisco");
      } else {
        for(const name of ["profession","city","portfolio","experience"]) await page.fill("[name="+name+"]","Example");
      }
      await page.fill("#message","Local test submission");
      await page.setInputFiles("#photos","images/display/9-480.jpg");
      if(booking){
        await page.click("#next");
        await page.click("#back");
        await page.click("#next");
        await page.click("#next");
        assert((await page.innerText("#review")).includes("$"+({essential:200,signature:350,"creative-campaign":550})[pack]+" before"));
        await page.check("[name=agreement]");
      }
      await page.click("button[type=submit]");
      await page.waitForFunction(()=>document.querySelector(".form-status").textContent.includes("EVS-"));
      const m=sent.at(-1);
      assert.equal(m.to,"hello@enhancevisualstudio.com");
      assert(m.subject.includes(booking?"booking":"Collective"));
      const png = Buffer.from(m.attachments[0].content).toString("base64");
      assert(await page.evaluate(async b=>{const img=new Image();img.src="data:image/png;base64,"+b;await img.decode();return img.height===480},png));
    }
    assert.deepEqual(errors,[]);
    console.log("All pages at four widths, menus, album, keyboard, three prices, collective and four mock attachments passed");
  } finally {await browser.close()}
})()
