// Check the actual Pages output without following external links or submitting forms.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import assert from "node:assert/strict";
const root = new URL("../public/", import.meta.url);
const pages = readdirSync(root).filter((name) => name.endsWith(".html"));
const read = (file) => readFileSync(new URL(file, root), "utf8");
assert(pages.includes("cookies.html"));
for (const page of pages) {
  const html = read(page);
  assert(html.includes('cookies.html">Cookie Policy'), page);
  assert(!/fonts\.(googleapis|gstatic)\.com/.test(html), page);
  for (const [, link] of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
    const u = new URL(link, "https://www.enhancevisualstudio.com/" + page);
    if (u.origin !== "https://www.enhancevisualstudio.com") continue;
    const file = u.pathname.slice(1) || "index.html";
    const target = existsSync(new URL(file, root)) ? file : file + ".html";
    assert(existsSync(new URL(target, root)), page + " → " + link);
    if (u.hash && target.endsWith(".html") && u.hash !== "#studio")
      assert(
        read(target).includes('id="' + u.hash.slice(1) + '"'),
        page + " → " + link,
      );
  }
}
console.log(
  "Checked local links, images and policy navigation on",
  pages.length,
  "pages",
);
