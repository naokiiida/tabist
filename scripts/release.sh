#!/usr/bin/env bash
# Publish a GitHub Release from a local build (no CI).
#
# Run on main after the release commit is tagged (see AGENTS.md, Versioning):
#   git tag vX.Y.Z
#   scripts/release.sh            # checks, builds, pushes the tag, creates the release
#   scripts/release.sh --dry-run  # checks and builds only
#
# The tag must point at HEAD and match package.json / public/manifest.json.
# The ZIP is the same one uploaded to the Chrome Web Store (package-store.sh).
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$root"

dry_run=0
case "${1:-}" in
"") ;;
--dry-run) dry_run=1 ;;
*)
	echo "usage: scripts/release.sh [--dry-run]" >&2
	exit 2
	;;
esac

version="$(jq -r .version package.json)"
tag="v$version"

if [ -n "$(git status --porcelain)" ]; then
	echo "working tree is not clean; commit or stash first" >&2
	exit 1
fi
if [ "$(git rev-parse --abbrev-ref HEAD)" != "main" ]; then
	echo "not on main" >&2
	exit 1
fi
if ! git rev-parse -q --verify "refs/tags/$tag" >/dev/null; then
	echo "tag $tag does not exist; run: git tag $tag" >&2
	exit 1
fi
if [ "$(git rev-list -n 1 "$tag")" != "$(git rev-parse HEAD)" ]; then
	echo "tag $tag does not point at HEAD" >&2
	exit 1
fi

pnpm lint
pnpm typecheck
# package-store.sh also checks that the two version fields match.
zip_path="$(scripts/package-store.sh)"
echo "built $zip_path"

if [ "$dry_run" -eq 1 ]; then
	echo "dry run: not pushing $tag or creating the release"
	exit 0
fi

git push origin "$tag"
gh release create "$tag" "$zip_path" --verify-tag --title "$tag" --generate-notes
