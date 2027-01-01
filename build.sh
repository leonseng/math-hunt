#!/bin/sh
# Stage the player files for Cloudflare (run by the Workers Build, or locally before `npx wrangler deploy`).
# Same set the GitHub Pages deploy used to publish: the game only, no README/docs/dev files.
set -e
cd "$(dirname "$0")"
rm -rf _site
mkdir -p _site
cp index.html styles.css app.js .nojekyll _site/
