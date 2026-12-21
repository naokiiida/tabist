#!/usr/bin/env bash
# Fails when a colour or a font size is written outside the design tokens.
# Colours (hex, rgb()/rgba(), hsl()/hsla()) and `font-size: <n>px` belong in
# src/theme/themes.ts; components use the generated custom properties
# (docs/DESIGN.md). Run by `pnpm lint`.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

status=0
check() {
	local what="$1" pattern="$2"
	local hits
	hits="$(rg -n --pcre2 "$pattern" src -g '*.vue' -g '*.css' -g '*.ts' -g '!src/theme/**' || true)"
	if [ -n "$hits" ]; then
		echo "check-tokens: $what outside src/theme/ (use a token from docs/DESIGN.md):" >&2
		echo "$hits" >&2
		status=1
	fi
}

check "hex colour" '(?<![\w&/`-])#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b(?![\w-])'
check "rgb()/hsl() colour" '\b(?:rgba?|hsla?)\('
check "font-size in px" 'font-size:\s*[\d.]+px'

exit "$status"
