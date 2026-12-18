#!/bin/sh
# Chromium on macOS ignores --lang: it takes its UI language from the
# AppleLanguages default, which an app also reads from the argument pair
# `-AppleLanguages (xx)`. Playwright refuses "(xx)" (it looks like a page to
# open) and headless Chromium allows one page argument, so tests/fixtures.ts
# launches this wrapper, which swaps the trailing about:blank for the pair.
# The first tab then shows an error page for the address "(xx)".
n=$#
i=0
for arg do
	i=$((i + 1))
	[ "$i" -eq 1 ] && set --
	if [ "$i" -lt "$n" ] || [ "$arg" != "about:blank" ]; then
		set -- "$@" "$arg"
	fi
done
exec "$TABIST_CHROMIUM_BIN" "$@" -AppleLanguages "($TABIST_CHROMIUM_LANG)"
