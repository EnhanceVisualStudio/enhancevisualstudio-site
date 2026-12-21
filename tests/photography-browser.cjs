const assert=require("node:assert/strict");
const {chromium}=require(process.env.EVS_PLAYWRIGHT_MODULE || "playwright");
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.EVS_CHROME_EXECUTABLE});
 try {
 for(const width of [360,1280]){
  const page=await browser.newPage({viewport:{width,height:860}});
  page.setDefaultTimeout(4000);
  let fail=true,post;
  await page.route("**/api/studio/photography?*",route=>{
    const q=new URL(route.request().url()).searchParams;
    return route.fulfill({status:fail?503:200,json:{day:q.get("date"),duration:Number(q.get("minutes")),choices:[480,510,750],starts:[480,750]}});
  });
  await page.route("**/api/inquiry",route=>{
    post=route.request().postDataJSON();
    return route.fulfill({status:409,json:{error:"Availability changed."}});
  });
  await page.goto("http://127.0.0.1:8000/book.html?package=essential");
  await page.fill("#name","Local Test");
  await page.fill("#email","test@example.invalid");
  await page.click("#next");
  await page.fill("#message","Local photography availability test");
  await page.fill("#location","Oakland");
  await page.fill("#preferredDate","2030-03-10");
  await page.getByText(/Availability unavailable/).first().waitFor();
  fail=false;
  await page.locator(".retry-times").first().click();
  const buttons=page.locator(".session-slots button");
  await buttons.first().click();
  assert(await buttons.nth(1).isDisabled());
  await page.selectOption("#package","custom");
  await page.selectOption("[name=sessionMinutes]","90");
  assert.equal(await page.inputValue("#time"),"");
  await buttons.first().click();
  await page.fill("#alternateDate","2030-03-11");
  await buttons.nth(5).click();
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.click("#next");
  await page.click("#next");
  await page.check("[name=agreement]");
  await page.click('form button[type=submit]');
  await page.locator("#preferredDate").waitFor();
  assert.equal(post.time,"08:00");
  assert.equal(post.alternateTime,"12:30");
  assert.equal(post.sessionMinutes,"90");
  assert.equal(await page.inputValue("#time"),"");
  await page.close();
  console.log(width,"passed");
 }
 } finally {await browser.close()}
})();
