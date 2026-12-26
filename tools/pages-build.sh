#!/bin/sh
# Pages bundles functions from the repository root separately.
set -eu
mkdir -p public
cp -R assets images smugmug public/
cp *.html style.css script.js sitemap.xml robots.txt _headers _redirects _routes.json LICENSE.txt public/
