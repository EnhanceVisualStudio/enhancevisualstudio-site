import { build } from "esbuild";
import { chdir } from "node:process";
import { fileURLToPath } from "node:url";
chdir(fileURLToPath(new URL(".", import.meta.url)));
export const bundle = async (entry, opts) =>
  build({
    absWorkingDir: process.cwd(),
    entryPoints: [entry],
    bundle: true,
    format: "esm",
    target: "es2022",
    legalComments: "inline",
    ...opts,
  });
await bundle("vendor.mjs", {
  minify: true,
  outfile: "../assets/gallery/vendor.mjs",
});
