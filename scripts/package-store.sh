#!/usr/bin/env bash
# Build a Chrome Web Store / GitHub Release package: tabist-vX.Y.Z.zip
#
# Builds into a temp dir (never touches dist/, which a browser may have loaded
# unpacked), drops the dev-only "key" from manifest.json (the store assigns
# its own extension ID), checks the two version fields match, then zips.
#
# Usage: scripts/package-store.sh [output-dir]   (default: release/)
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
out_dir="${1:-$root/release}"
cd "$root"

pkg_version="$(jq -r .version package.json)"
manifest_version="$(jq -r .version public/manifest.json)"
if [ "$pkg_version" != "$manifest_version" ]; then
	echo "version mismatch: package.json=$pkg_version public/manifest.json=$manifest_version" >&2
	exit 1
fi

build_dir="$(mktemp -d "${TMPDIR:-/tmp}/tabist-package.XXXXXX")"
trap 'rm -rf "$build_dir"' EXIT

pnpm exec vite build --outDir "$build_dir" --emptyOutDir

jq 'del(.key)' "$build_dir/manifest.json" >"$build_dir/manifest.tmp"
mv "$build_dir/manifest.tmp" "$build_dir/manifest.json"
if jq -e 'has("key")' "$build_dir/manifest.json" >/dev/null; then
	echo "key was not stripped from manifest.json" >&2
	exit 1
fi

mkdir -p "$out_dir"
zip_path="$out_dir/tabist-v$pkg_version.zip"
rm -f "$zip_path"
# Finder metadata copied from public/ has no place in the store package
(cd "$build_dir" && zip -qr "$zip_path" . -x "*.DS_Store" -x "*/._*" -x "._*")

echo "$zip_path"
