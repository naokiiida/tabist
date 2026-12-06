# Link shortener rework: research and decisions (2026-12-06)

Covers the IDEAS.md item "our current link shortener needs rework … there has got
to be better link shorteners and link cleanser library we can use".

## 1. Root cause of the reported bug

`shortenUrl("https://www.youtube.com/watch?v=lcps6wyMj8E&list=RDlcps6wyMj8E&start_radio=1")`
returns `youtube.com/…/watch?v=lcps6wyMj8E&list=RDlcps6wyMj8E` (52 chars, limit 48),
then CSS `text-overflow` cuts the end and adds a second ellipsis.

Bugs in `src/utils/url.ts`:

1. `fitPath` inserts `/…/` even when nothing is hidden. The path is the single segment
   `watch`, but the `["…", last]` candidate is still used.
2. `fitPath` budgets only the path. The query suffix (`?v=…&list=…`) is appended
   unshortened, so the label can exceed `maxLength`.
3. The fallback branch also exceeds `maxLength`, so CSS truncation adds a second `…`.
4. YouTube `list=RD…` (auto-generated radio mix) is not identifying and should be
   dropped by a per-site rule. Real playlists (`PL…`) may stay.

These are algorithm defects; no library is needed to fix them.

## 2. Requirements

| # | Need | Current `url.ts` | Display libs (autolinker smart, crop-url) | `@url-sanitize` |
|---|---|---|---|---|
| **Display** | | | | |
| 1 | Drop scheme/`www.`, domain first | ✅ | ✅ | — |
| 2 | Never insert `…` where nothing is hidden | ❌ bug | ✅ | — |
| 3 | Host+path+query always fits the budget | ❌ bug | △ char-count only | — |
| 4 | Keep identifying params (`v`, `id`, `q`) | ✅ | ❌ | — |
| 5 | Per-site rules (YouTube `v` only, etc.) | ✅ (mechanism) | ❌ | — |
| 6 | Drop path slugs / search terms the title repeats | ✅ | ❌ | — |
| 7 | Keep type segment (`issues`/`pull`) and last segment | ✅ | △ | — |
| 8 | Hash routes (`#/inbox/42`) | ✅ | ❌ | — |
| 9 | `chrome://`, `data:`, `file:` stay identifiable | ✅ | ❌ | — |
| 10 | Percent-decoding (Japanese paths), grapheme-safe cuts | △ decode only | △ | — |
| 11 | Fit actual width (side panel is narrower) | ❌ fixed 48 chars | △ some do pixel width | — |
| 12 | Consistent with search highlighting (`highlightParts`) | △ | ❌ | — |
| **Cleansing** | | | | |
| 13 | Strip tracking params (`utm_*`, `fbclid`, `si`, …) | △ one hand-written regex | — | ✅ ~1,450 rules |
| 14 | Unwrap redirects (`google.com/url?q=`, `l.facebook.com`) | ❌ | — | ✅ |
| 15 | Canonical key for Find Duplicates | ❌ exact URL match only | — | ✅ |
| 16 | Clean URL on copy/export (opt-in) | ❌ | — | ✅ |
| **Constraints** | | | | |
| 17 | Offline, no runtime rule fetch (MV3, privacy) | ✅ | ✅ | ✅ (bundled) |
| 18 | Fast at 10k rows (memoised, no DOM measuring), < 20 MB | ✅ | ✅ | ⚠️ bundle size not yet measured |
| 19 | License compatible with open-source release | — | MIT | see §4 |

## 3. Options considered

### Display-shortening libraries
- **autolinker** `truncate: { location: 'smart' }` (`TruncateSmart`): best URL-aware algorithm,
  MIT. The whole package is a text-linkifier, too heavy to pull in. Borrow the idea:
  allocate the character budget across host, path and query.
- **crop-url**: right shape (`foobar.com/…/index.html`), MIT, unmaintained since 2021.
- **truncate-url** (sindresorhus), **truncate-path**, **truncate-middle**, `@tonybonet/truncate`:
  generic or too simple; none understand identifying params or titles.
- Conclusion: no library covers needs 4–9 and 12. Keep our own engine.

### Cleansing libraries and rule data
- **`@url-sanitize/core`**: zero-dependency TS engine, MIT, actively maintained (2026-11).
  Returns `unchanged | cleaned | redirected | blocked` with the stripped params.
  Catalogs: ClearURLs, Brave, Firefox (default merged), and AdGuard (opt-in).
- `@mkljczk/url-purify`: fetches rules at runtime. Rejected (network access, privacy).
- `@quik-fe/clear-urls`: AGPL static fork. Rejected.
- `@backrunner/url-cleaner`: uBO engine, heavy. Rejected.
- **DandelionSprout "Legitimate URL Shortener"**: rejected. Its header (line 15) says
  *"As of 30/06/2026, this list actively prevents users from using it in MV3 extensions"*.
  It uses a custom license (Dandelicence v1.4) with a "≥100 countries" clause, and part of
  the list is borrowed from AdGuard (GPL-3.0). Do not use it even as reference data.

### Browser-native approaches (from external research)
- **`chrome.declarativeNetRequest` live cleaning**: out of scope. It only affects new
  requests, not saved tabs. It needs host permissions (a bigger install warning) and can
  break OAuth and similar flows. Revisit only as a separate opt-in feature if requested.
- **Content script + `history.replaceState` on SPAs**: rejected. It needs content scripts
  on every site, which goes against the lightweight and privacy goals.
- **`URLPattern`**: useful only if per-site rules need path conditions. It cannot express
  "has query param X" independently of param order, so it is no reason to replace
  `hosts: RegExp`.
- **Rules in `chrome.storage.local`**: no. Bundle them as a module at build time.

## 4. License verification

Checked on 2026-12-06 against `gh api` and the published npm tarballs.

| Item | License | OK for GPL-3.0-or-later Tabist |
|---|---|---|
| `@url-sanitize/core` | MIT | ✅ |
| `@url-sanitize/clearurls` (ClearURLs/Rules data) | code MIT; data LGPL-3.0 | ✅ |
| `@url-sanitize/brave` | data MPL-2.0 | ✅ |
| `@url-sanitize/firefox` | data MPL-2.0 (url-sanitize's claim; Mozilla Remote Settings data license UNVERIFIED) | ✅ |
| `@url-sanitize/adguard`, uBlockOrigin/uAssets | GPL-3.0 | ✅ |
| autolinker | MIT | ✅ |
| crop-url | MIT (unmaintained) | ✅ |
| DandelionSprout/adfilt | custom (Dandelicence) | ❌ (see §3) |

The owner decided on 2026-12-06 that Tabist will be **open source**, and GPL is
acceptable. GPL-3.0-or-later is compatible with everything above.

Not done yet:
1. Add a root `LICENSE` (GPL-3.0-or-later) and `"license"` in `package.json` (currently none).
2. Ship third-party license texts and attributions in `dist/`
   (e.g. `public/THIRD_PARTY_LICENSES.txt`: LGPL-3.0, MPL-2.0, GPL-3.0 texts, rule sources).
3. Note the license and rule-data sources in README.

## 5. Decisions and implementation plan

| Layer | Decision |
|---|---|
| Display (needs 1–12) | Keep `src/utils/url.ts`. Fix needs 2 and 3 with a single character budget across host, path and query (TruncateSmart-style): only emit `…` when something is hidden, and shrink query values and params before path segments. Add needs 10 and 11: grapheme-safe cuts and a `maxLength` derived from the row width (side panel vs timeline). Add a YouTube rule that drops `list=RD…` mixes. |
| Cleansing (needs 13–16) | Add `@url-sanitize/core` plus `@url-sanitize/merged` (ClearURLs, Brave, Firefox). Use it for display labels, the Find Duplicates canonical key, and opt-in clean-on-copy/export. **Never rewrite stored URLs**: ClearURLs is occasionally aggressive, and a display-only use is harmless. Adding `@url-sanitize/adguard` (GPL) is decided after measuring the bundle size in `pnpm build`. |
| Live/navigation cleaning | Out of scope (see §3). |

SemVer: display and cleansing changes are user-visible, so they ship in a **minor** release.
Clean-on-copy needs a new setting key, which is also a minor change. No storage migration.

Tests to add in `tests/url.spec.ts`:
- The YouTube radio URL above fits `maxLength` with no `/…/` (exact expected label: `youtube.com/watch?v=lcps6wyMj8E`).
- No label ever exceeds `maxLength`, checked over a fixture of long real-world URLs.
- A single-segment path never gets `…`.
- A `google.com/url?q=…` redirect is unwrapped for display.
- URLs that differ only in tracking params produce the same duplicate key.
