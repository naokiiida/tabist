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

### 5.1 Measurements and the AdGuard decision (`feat/url-display`, 2026-12-06)

Implemented in `src/utils/url.ts` with `@url-sanitize/core` and `@url-sanitize/merged` 2.4.8
(merged catalog: 1,457 rules after dedupe, of which 1,189 strip-param, 254 unwrap-redirect,
4 raw-replace and 10 block-domain; block-domain is off).

**Bundle, `pnpm build` (Vite 8.3.8), kB raw / gzip.** Base is `7dd8813` (v0.7.1).

| Chunk | Loaded by | Before | After | Δ |
|---|---|---|---|---|
| `timeline-*.js` | timeline | 80.35 / 25.40 | 85.33 / 27.51 | +4.98 / +2.11 |
| `url-sanitize-*.js` (lazy) | timeline, after the first labels paint | — | 75.19 / 19.55 | +75.19 / +19.55 |
| `db-*.js` (shared) | timeline, side panel, popup, options, SW | 16.24 / 6.32 | 13.21 / 5.06 | −3.03 / −1.26 |
| `sidepanel-*.js` | side panel | 5.95 / 2.32 | 5.95 / 2.32 | 0 |
| `popup-*.js` | popup | 5.37 / 1.80 | 5.37 / 1.80 | 0 |
| `options-*.js` | options | 29.95 / 9.01 | 29.95 / 9.01 | 0 |
| `service-worker.js` | SW | 18.35 / 5.80 | 18.35 / 5.80 | 0 |
| `useTheme-*.js` (Vue runtime) | all pages | 79.37 / 31.11 | 79.37 / 31.11 | 0 |

The timeline page loads +77.14 kB raw / +20.40 kB gzip in total, of which the catalogs
(`src/utils/url-sanitize.ts`, imported dynamically) arrive after the first rows paint. The other pages and the
service worker load 3 kB less. Before this change, `url.ts` sat in the shared `db` chunk because
`utils/sessions.ts` imports `toLocalDateKey` from it. If it had stayed there, the catalogs and their
top-level merge would also run in the popup, side panel, options page and on every SW wake-up.
`toLocalDateKey` now lives in `src/utils/date.ts` (`url.ts` re-exports it), so only the timeline
loads the rules.

**Heap and CPU, Node 26.14 (V8), `--expose-gc`.** Each measurement ran in a fresh process, 3 runs,
and the runs agreed within 1%. "Retained" is `heapUsed` after two GCs, minus the baseline before
import. "After 2k URLs" means after labelling 2,000 distinct URLs, half with a query and half
without, which tiers up V8's regexps. These numbers are not J6. They are a proxy measured before
the orchestrator's serial bench run.

| Variant | Load + compile | Retained after load | Retained after 2k URLs | Per URL, cold |
|---|---|---|---|---|
| `@url-sanitize/merged` `sanitize` alone | 20 ms | 2.4 MB | 4.6 MB | ~115 µs |
| `url.ts` labels (shipped: merged + label cache) | 23 ms | 2.5 MB | 5.4 MB | ~115 µs |
| `url.ts` + path-only sanitizer for query-less URLs (tried, not shipped) | 23 ms | 2.5 MB | 6.2 MB | ~77 µs |
| merged + `@url-sanitize/adguard` (tried, not shipped) | 42 ms | 6.6 MB | 12.6 MB | ~390 µs |

Per-URL cost is flat (~70–110 µs warm) because the engine tests every rule's `urlPattern` in
turn. Labels are memoised per URL (10k-entry FIFO), and the sanitised URL survives a
title or budget change. So the catalog runs once per URL: about 0.25 s of CPU spread over the
progressive mount for the 2,477-tab bench profile. A second sanitizer built without
strip-param/keep-param rules made query-less URLs 5x faster. It was dropped because it keeps
~0.8 MB more heap (a second compiled copy of ~260 regexps) for the life of the page.

**`@url-sanitize/adguard`: not adopted.** The rule (open question 5 in the roadmap) is to adopt only
if it adds ≤ 30 KB gzip to the timeline chunk and ≤ 1 MB to J6 heap. Measured by building with
`mergeSources([clearurls, adguard, brave, firefox])`:
- timeline chunk 159.97 → 359.95 kB raw, 47.10 → 90.57 kB gzip: **+43.5 KB gzip** (> 30 KB);
- heap: **+4.2 MB after load and +8.0 MB after 2k URLs** over merged (> 1 MB);
- per-URL cost about 3.4x, and load + compile 2x (≈ 42 ms).
It fails both limits, so the GPL-3.0 text is not added to `THIRD_PARTY_LICENSES.txt` for it.

**Bench J1 and J6 (Chrome, `tests/perf/bench.spec.ts`, 1× CPU, 234 sessions / 2,477 tabs).**
Measured A/B on one machine in one sitting, because the R0 numbers were taken on another day.
"Base" is a build of `7dd8813`.

| Build | J1 FMP p50 / p95 (ms) | J6 heap after GC (MB) |
|---|---|---|
| R0 baseline (`docs/perf/r0-baseline.json`) | 121.4 / 125.4 | 74.5 |
| base `7dd8813` | 112.2 / 126.4; J1-only runs ×11: 118.9, 122.3, 123.4 | 75.1 |
| `3b4d7a3`, catalogs imported statically | 162.2 / 180.4 | 77.8 |
| catalogs imported at module load (dynamic, not deferred) | 152.3 / 179.0; ×11: 164.7 | 78.1 |
| diagnostic: label engine with no catalogs | ×11: 119.4 | — |
| **shipped: catalogs loaded after the first labels paint** | 122.1 / 126.2; ×11: 120.8, 125.5 | 77.9, 77.9 |

- **J1 failed the gate as first shipped (+50 ms, about +40%).** The cost was the catalogs, not the
  label engine: without them J1 matched base. Importing them dynamically at module load did not
  help, since the import landed before the first render and still blocked it. They now load after
  the first frame that showed a label, in three tasks (evaluate the chunk and its `mergeSources`
  dedupe, compile the regexps with one warm-up call, then bump the label epoch so rendered rows
  relabel). J1 is now level with base. In 1 of 36 deferred runs, one 63 ms task landed inside the
  J1b window. J1 long tasks p50 stayed 0.
- **J6 passes.** The heap is +2.8 MB over a base build measured the same day (+3.7%), and +3.4 MB
  over R0 (+4.6%), so it stays under the 5% gate (about 3.7 MB). The levers below are not needed.
- Trade-off: on a cold open, the first screen of rows shows the raw URL (tracking params
  included) for about one frame plus the chunk load before it relabels. `tests/url-labels.spec.ts`
  checks that the rows do relabel.

**Watch item for J6.** Merged alone retains about 4.6–5.4 MB once exercised in Node, and about
2.8 MB in Chrome (above). The R0 J6 heap is 74.5 MB, so the 5% gate is about 3.7 MB. If a later
change pushes J6 over the gate, here are the levers, from cheapest to most expensive:
1. Compile only the strip-param and unwrap-redirect rules that match a host present in the
   index, chosen lazily per host.
2. Drop the Firefox catalog, which is small, or the Brave debounce list (~250 redirect rules).
3. Sanitise only URLs that have a query or a known redirect host.
Do not reintroduce a hand-written tracking list.

**Display engine as built** (all of it in `url.ts`, `shortenUrl` signature unchanged):
- The budget is counted in graphemes, using a module-level `Intl.Segmenter` with an ASCII fast
  path. Host, path, query and hash route share one budget.
- Give-up order:
  1. non-identifying params, last first, marked `&…` or `?…`;
  2. middle path segments, keeping the "type" segment (`issues`) longest;
  3. identifying param values, longest first, down to 6 graphemes;
  4. leading path segments (`host/…/last`);
  5. the end of the last segment, down to 4 graphemes;
  6. the hash route (`#/inbox…`, then dropped, marked `#…` unless the label already ends in `…`);
  7. a grapheme-safe cut of the uncollapsed label, which keeps an `…` it lands on instead of
     adding a second.
- Every `…` stands for something hidden. A single segment never gets `/…/`, and no label contains
  `…/…` or `……`. The 20/32/48 invariants are checked over a fixture of long URLs in `tests/url.spec.ts`.
- The hand-written noise regex no longer lists click IDs (`utm_*`, `fbclid`, `gclid`, …) or Google
  search params; the catalogs strip those. It keeps only non-identifying display noise that the
  catalogs leave on generic hosts (`ref`, `source`, `hl`, `lang`, `t`, `si`, …).
- `BUILTIN_URL_RULES` has the YouTube rule, `dropParamValues: { list: /^RD/ }`. It is the default
  for `createUrlShortener()`; custom rule lists can spread it in.
- New exports: `shortenUrlParts(url, title?, maxLength?) → { head, tail }`, where `head + tail`
  equals the `shortenUrl` label, and `maxLengthForWidth(px, avgCharPx = 6.5)` for F9. There is also
  `graphemeLength`.
- Memo: kept the existing per-URL FIFO cache at 10k entries, checked against the title and
  maxLength, instead of "clear above 5k". The bench index has 2.5k tabs, and real indexes
  reach 10k. A full clear at 5k would rebuild every label (and rerun the catalog) on each pass
  over a large index.
- The duplicate-key test listed above belongs to F3 (`feat/url-cleanse`). U tests only that URLs
  differing only in tracking get the same *label*.

**Files changed outside U's Owns list** (for their owners and the release notes):
- `src/utils/date.ts` (new) and `src/utils/sessions.ts`: `toLocalDateKey` moved out of `url.ts`,
  so pages other than the timeline do not load the catalogs (see the bundle notes above).
- `tests/license.spec.ts` (owned by L): `bundledPackages()` now walks transitive runtime
  dependencies with a `packageDir()` resolver that follows pnpm's layout, and a second test was
  added. Without the walk, the `@url-sanitize/{clearurls,brave,firefox}` catalogs, which come in
  through `@url-sanitize/merged`, would have no `THIRD_PARTY_LICENSES.txt` section enforced.
- `src/utils/url-sanitize.ts` (new, one line) is the lazily imported catalog chunk.
- `tests/url-labels.spec.ts` (new) is an extension test: rendered rows drop tracking params and
  unwrap redirects once the lazy catalogs load.
