// Explicit asset allowlist. Never ship the checkout, secrets or client files.
import { mkdirSync, copyFileSync, existsSync, readdirSync } from "node:fs";
import { dirname } from "node:path";
const files = [
  "admin.html",
  "events.html",
  "style.css",
  "assets/fonts/manrope-latin.woff2",
  "assets/fonts/montserrat-light.woff2",
  "assets/fonts/Montserrat-OFL.txt",
  "assets/fonts/Manrope-OFL.txt",
  "script.js",
  "assets/booking-catalog.mjs",
  "assets/evs-icon.png",
  "assets/enhance-visual-studio-logo.webp",
  ...[
    "app.mjs",
    "gallery.css",
    "licenses.txt",
    "manage.mjs",
    "watermark.mjs",
    "vendor.mjs",
    "zip.mjs",
  ].map((name) => "assets/gallery/" + name),
];
const root = ".preview-assets/";
if (existsSync(root))
  for (const f of readdirSync(root, { recursive: true, withFileTypes: true })) {
    if (
      f.isSymbolicLink() ||
      (!f.isDirectory() &&
        !files.includes(
          f.parentPath
            .replace(/^\.preview-assets\/?/, "")
            .replace(/(.+)/, "$1/") + f.name,
        ))
    )
      throw Error("Unexpected staging entry " + f.name);
  }
for (const f of files) {
  mkdirSync(dirname(root + f), { recursive: true });
  copyFileSync("../" + f, root + f);
}
