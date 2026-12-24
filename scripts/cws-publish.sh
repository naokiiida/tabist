#!/usr/bin/env bash
# Upload a store ZIP to the Chrome Web Store and submit it for review
# (Chrome Web Store API v2, plain curl + jq). Called by release.sh --store.
#
#   scripts/cws-publish.sh [--dry-run] [--staged] release/tabist-vX.Y.Z.zip
#
# --dry-run  get a token and read the store status only: no upload, no submit
# --staged   after approval, hold the version until it is published by hand
#            in the Developer Dashboard (publishType STAGED_PUBLISH)
#
# The API cannot create an item: the first version, the store listing and the
# privacy forms are done in the Developer Dashboard. Items publish with the
# visibility saved there; after changing it, publish once by hand.
#
# One-time setup (https://developer.chrome.com/docs/webstore/using-api#setup):
#   1. Google Cloud project, enable "Chrome Web Store API"
#   2. OAuth consent screen (External) and switch it to "In production":
#      in "Testing" the refresh token expires after 7 days (invalid_grant)
#   3. OAuth client (Web application, redirect
#      https://developers.google.com/oauthplayground), then a refresh token
#      for scope https://www.googleapis.com/auth/chromewebstore from the
#      OAuth Playground
#   4. Store the values in the login Keychain (service "tabist-cws"); -w
#      without a value prompts, so the secret stays out of shell history:
#        security add-generic-password -U -s tabist-cws -a CLIENT_ID -w
#        security add-generic-password -U -s tabist-cws -a CLIENT_SECRET -w
#        security add-generic-password -U -s tabist-cws -a REFRESH_TOKEN -w
#        security add-generic-password -U -s tabist-cws -a PUBLISHER_ID -w
#        security add-generic-password -U -s tabist-cws -a EXTENSION_ID -w
#      (PUBLISHER_ID: Dashboard > Publisher > Settings; EXTENSION_ID: the
#      item's 32-character ID.) Environment variables CWS_<NAME> override.
set -euo pipefail

dry_run=0
staged=0
zip=""
for arg in "$@"; do
	case "$arg" in
	--dry-run) dry_run=1 ;;
	--staged) staged=1 ;;
	-*)
		echo "usage: scripts/cws-publish.sh [--dry-run] [--staged] ZIP" >&2
		exit 2
		;;
	*) zip="$arg" ;;
	esac
done
if [ -z "$zip" ] || [ ! -f "$zip" ]; then
	echo "cws: ZIP not found: ${zip:-<none>}" >&2
	exit 2
fi

# CWS_<NAME> from the environment, else the Keychain item tabist-cws/<NAME>
cred() {
	local var="CWS_$1"
	if [ -n "${!var:-}" ]; then
		printf '%s' "${!var}"
	elif ! security find-generic-password -s tabist-cws -a "$1" -w 2>/dev/null; then
		echo "cws: missing $1 (set $var or add it to the Keychain, see the header of $0)" >&2
		return 1
	fi
}

client_id="$(cred CLIENT_ID)"
client_secret="$(cred CLIENT_SECRET)"
refresh_token="$(cred REFRESH_TOKEN)"
publisher_id="$(cred PUBLISHER_ID)"
extension_id="$(cred EXTENSION_ID)"

# Overridable for a local mock in tests
api="${CWS_API_BASE:-https://chromewebstore.googleapis.com}"
token_url="${CWS_TOKEN_URL:-https://oauth2.googleapis.com/token}"
item="publishers/$publisher_id/items/$extension_id"

# Secrets go to curl on stdin, never on its command line (visible in ps)
token_json="$(
	printf 'client_id=%s&client_secret=%s&refresh_token=%s&grant_type=refresh_token' \
		"$client_id" "$client_secret" "$refresh_token" |
		curl -sS "$token_url" --data @-
)"
token="$(jq -r '.access_token // empty' <<<"$token_json")"
if [ -z "$token" ]; then
	echo "cws: token refresh failed: $(jq -r '.error + ": " + (.error_description // "")' <<<"$token_json")" >&2
	echo "cws: invalid_grant usually means the refresh token expired (consent screen left in Testing)" >&2
	exit 1
fi

# call METHOD URL [curl args...]: prints the body, fails on HTTP >= 400
call() {
	local method="$1" url="$2" out status
	shift 2
	out="$(mktemp)"
	status="$(printf 'header = "Authorization: Bearer %s"\n' "$token" |
		curl -sS -K - -X "$method" -o "$out" -w '%{http_code}' "$@" "$url")"
	if [ "$status" -ge 400 ]; then
		echo "cws: $method $url -> HTTP $status" >&2
		jq -r '.error.message // .' "$out" >&2 2>/dev/null || cat "$out" >&2
		rm -f "$out"
		return 1
	fi
	cat "$out"
	rm -f "$out"
}

zip_version="$(unzip -p "$zip" manifest.json | jq -r .version)"
status_json="$(call GET "$api/v2/$item:fetchStatus")"
store_version="$(jq -r '[.publishedItemRevisionStatus.distributionChannels[]?.crxVersion] | first // "none"' <<<"$status_json")"
submitted="$(jq -r '.submittedItemRevisionStatus.state // empty' <<<"$status_json")"
echo "cws: store has $store_version${submitted:+ (a submission is $submitted)}; ZIP is $zip_version"

if [ "$store_version" != "none" ]; then
	highest="$(printf '%s\n%s\n' "$store_version" "$zip_version" | sort -V | tail -1)"
	if [ "$zip_version" = "$store_version" ] || [ "$highest" != "$zip_version" ]; then
		echo "cws: $zip_version is not higher than the published $store_version" >&2
		exit 1
	fi
fi
if [ "$(jq -r .takenDown <<<"$status_json")" = "true" ]; then
	echo "cws: the item is taken down; see the Developer Dashboard" >&2
	exit 1
fi

if [ "$dry_run" -eq 1 ]; then
	echo "cws: dry run: not uploading or submitting"
	exit 0
fi

upload_json="$(call POST "$api/upload/v2/$item:upload" \
	-H "Content-Type: application/zip" --data-binary "@$zip")"
state="$(jq -r '.uploadState // empty' <<<"$upload_json")"
for _ in $(seq 1 30); do
	case "$state" in
	*IN_PROGRESS*)
		sleep 4
		state="$(call GET "$api/v2/$item:fetchStatus" | jq -r '.lastAsyncUploadState // empty')"
		;;
	*) break ;;
	esac
done
case "$state" in
*SUCCE*) echo "cws: uploaded $zip_version" ;;
*)
	echo "cws: upload did not succeed (uploadState: ${state:-none}): $upload_json" >&2
	exit 1
	;;
esac

publish_type=DEFAULT_PUBLISH
[ "$staged" -eq 1 ] && publish_type=STAGED_PUBLISH
publish_json="$(call POST "$api/v2/$item:publish" -H "Content-Type: application/json" \
	--data "{\"publishType\":\"$publish_type\",\"blockOnWarnings\":true}")"
echo "cws: submitted $zip_version for review ($publish_type): $(jq -r '.state // "?"' <<<"$publish_json")"
echo "cws: review status: https://chrome.google.com/webstore/devconsole/"
