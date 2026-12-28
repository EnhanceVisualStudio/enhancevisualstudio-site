#!/bin/sh
# Pages bundles functions from the repository root separately.
set -eu
mkdir -p public
cp -R assets images public/
# Retain the retired shoot in source only, including its responsive variants.
for id in 10 11 12 13 14; do
  rm -f "public/images/$id.jpg" public/images/display/"$id"-*.jpg
done
cp *.html style.css script.js sitemap.xml robots.txt _headers _redirects _routes.json LICENSE.txt public/
node tools/check-site.mjs
node tests/confirmations.mjs
