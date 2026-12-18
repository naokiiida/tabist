#!/usr/bin/env bash
# Build into a temp dir, then sync the result into dist/ in place.
#
# A browser that loaded dist/ unpacked (Brave in particular) unloads the
# extension when manifest.json disappears, which `vite build --emptyOutDir`
# does for the whole build. Here dist/ always holds a complete build: new and
# changed files are copied first, stale hashed assets are removed last.
#
# Usage: scripts/build.sh   (what `pnpm build` runs)
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$root"

build_dir="$(mktemp -d "${TMPDIR:-/tmp}/tabist-build.XXXXXX")"
trap 'rm -rf "$build_dir"' EXIT

pnpm exec vite build --outDir "$build_dir" --emptyOutDir

mkdir -p dist
# manifest.json goes last among the copies so the browser never reads a new
# manifest that points at assets not yet written.
rsync -a --delete-after --exclude manifest.json "$build_dir/" dist/
cp "$build_dir/manifest.json" dist/manifest.json.tmp
mv dist/manifest.json.tmp dist/manifest.json
