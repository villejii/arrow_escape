#!/usr/bin/env bash
# Buildaa ja pushaa pelkän tuotoksen haaraan gh-pages.
set -euo pipefail
cd "$(dirname "$0")/.."
npm run build
rev=$(git rev-parse --short HEAD)
url=$(git remote get-url origin)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
if git ls-remote --exit-code --heads origin gh-pages >/dev/null; then
  git clone -q --depth 1 --branch gh-pages "$url" "$tmp"
  git -C "$tmp" rm -rq --ignore-unmatch .
else
  git -C "$tmp" init -q -b gh-pages
  git -C "$tmp" remote add origin "$url"
fi
cp -r dist/. "$tmp"/
touch "$tmp/.nojekyll"
git -C "$tmp" config user.name "$(git config user.name)"
git -C "$tmp" config user.email "$(git config user.email)"
git -C "$tmp" add -A
if git -C "$tmp" diff --cached --quiet; then echo "Ei muutoksia julkaistavaksi."; exit 0; fi
git -C "$tmp" commit -qm "Julkaisu $rev"${DEPLOY_TRAILER:+ -m "$DEPLOY_TRAILER"}
git -C "$tmp" push -q origin gh-pages
echo "Julkaistu: https://villejii.github.io/arrow_escape/"
