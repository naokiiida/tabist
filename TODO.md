# Tabist — Feature Roadmap & TODO

This document tracks features from **Tablerone** and user discussions (**Karakeep**, **Raycast**, **INSPIRATION.md**, etc.) that have not yet been implemented in Tabist, organized by domain and performance impact.

---

## 1. Tablerone Parity Features

### A. Live Workspace & Open Windows View ("Opened Clusters")

- [x] **Live Open Windows Inspector:** Display active browser windows at the top of the Timeline in real-time, showing which tabs are currently open without needing to manually click "Save Window".
- [x] **Drag & Drop Between Windows:** Drag tabs between active open windows or from saved sessions into open windows (native HTML5 drag-and-drop).
- [x] **Live Tab Closing & Switching:** Close or activate individual open tabs directly from the Tabist Active Window Inspector.
- [x] **Live Tab Detaching:** Pull individual open tabs out into a new browser window from the Timeline UI.

### B. Selection & Batch Operations

- [x] **Multi-Tab Selection:** Shift-click range selection and Cmd/Ctrl-click toggle multi-selection of tabs across one or multiple sessions.
- [x] **Batch Actions:**
  - Move selected tabs to another session or new window.
  - Delete selected tabs in bulk.
  - Export only selected tabs (copy as Markdown/HTML/TXT).
- [x] **Deduplication:** "Find Duplicates" tool to detect identical URLs across open windows or within saved sessions and merge/close them.

### C. Native Browser Bookmarks Sync

- [-] **Native Chrome/Brave Bookmarks Sync (`chrome.bookmarks` API):** Tablerone could mirror saved sessions as folders in the browser's bookmark bar (`Other Bookmarks / Tabist / ...`).
- [-] **Two-Way Bookmarking:** Changes made in browser bookmarks reflect in the Timeline and vice versa.

### D. Tab & Session Annotations

- [x] **Per-Tab Notes:** Add text/markdown notes to individual tabs with inline editor and visual badge indicators.
- [x] **Color Labels & Stars:** Mark sessions or tabs with visual color badges (9 Chromium tab group colors) or star favorites for quick filtering.

### E. Importers from Other Tools

- [x] **Tablerone Migration Importer:** Import existing Tablerone backup JSON files (including clusters, notes, tags, archive history).
- [-] **OneTab / Session Buddy / Toby Importer:** Parse exported text/HTML/JSON from other tab managers.
- [-] **Browser Bookmarks HTML Importer:** Import standard Netscape bookmark HTML files.

### F. Optional Tab Suspension (Discard)

- [x] **Chromium Native Tab Discard (`chrome.tabs.discard`):** Ability to sleep background tabs to free RAM without closing them or taking screenshots.
- [x] _Design constraint:_ Avoid Tablerone's heavy custom URL redirection (`suspend/suspend.html`) to prevent history pollution and URL rewriting bugs; use native `chrome.tabs.discard()`.

### G. Visual Previews (Performance-First Approach)

- [-] **On-Demand Web Previews:** Rather than Tablerone's continuous background screenshotting (which caused 300+ MB bloat and failed in MV3), implement an _on-demand_ preview card that generates a snapshot only when explicitly requested, or uses OpenGraph metadata (`og:image`).

---

## 2. User Discussed & INSPIRATION.md Features

### A. Deep Raycast Integration (Extension & CLI)

- [ ] **Dedicated Raycast Store Extension:**
  - Search Tabist saved sessions directly from the Raycast launcher (`Search Saved Sessions`).
  - Search individual tabs across all sessions with instant browser restore (`Search Tabist Tabs`).
  - "Sleep Window" and "Save Window" Raycast commands that talk to Tabist's native messaging host or local storage.
- [ ] **Cross-Browser Window Query:** Expand beyond the active browser to query tabs across Chrome, Brave, Arc, Safari, and Edge (inspired by Raycast's _Search Browser Tabs_).

### B. Karakeep (Hoarder) Self-Hosted Enhancements

- [x] **Dedicated Karakeep Lists per Session:** Instead of creating individual loose bookmarks with tags, create a dedicated nested Karakeep List per explicitly named or pinned session under the root `tabist` list.
- [ ] **Two-Way Karakeep Sync:** Fetch saved lists from Karakeep into Tabist as session archives.
- [x] **Automatic Nightly Push:** Option to automatically push the nightly scheduled sleep session into Karakeep without user intervention (toggleable via **Auto-sync sessions** in Options).

### C. Multi-Backend & Local File Sync (Floccus / Markdown Inspiration)

- [-] **Obsidian Vault / Local Markdown Sync:**
  - Auto-export sessions as Markdown files directly into a user-specified folder (e.g. `~/Documents/Vault/Sessions/YYYY-MM-DD.md`) with frontmatter metadata.
- [x] **Google Drive Scheduled Backup:** Daily upload of all sessions to the Drive `appDataFolder`, newest N generations kept, skipped when unchanged (v0.5.0).
- [-] **WebDAV / Nextcloud / Linkwarden Sync:** Support syncing session backup JSON or Markdown files via WebDAV or S3-compatible object storage.

### D. Arc Spaces & Terminal Workspaces (tmux / zmx Inspiration)

- [ ] **Named Workspaces:** Group sessions into high-level Workspaces / Profiles (e.g. "Work", "Personal", "Research", "Coding") similar to Arc Spaces or tmux sessions.
- [ ] **Workspace Switcher:** Single hotkey to swap the current window's entire tab set with a target workspace's tab set (saving the old one and restoring the new one seamlessly).
- [x] **Tab Groups Integration:** Save and restore Chromium native colored tab groups (`chrome.tabGroups`).

### E. Omnibox & Browser Integration

- [x] **Omnibox Keyword (`t <query>`):** Type `t` in the browser address bar followed by a space to search saved Tabist sessions and tabs with instant autocomplete suggestions.

---

## 3. Comprehensive UI/UX Redesign (Better History & Google Photos Inspiration)

- [x] **Height-Optimized Multi-Zone Layout:**
  - **Left Rail (Tags & Filters Sidebar):**
    - Utilize full window height on the left for categories (`Activity`, `Active Window`, `Pinned`, `Nightly Sleep`, `Starred`) and tags with live badge counts.
    - Quick tag search and filtering.
    - Sticky bottom footer for `Pin Tab` helper, `Advanced Export`, `Settings` (dedicated options tab), and `Theme` toggle.
  - **Center / Main Content Pane:**
    - Clean, borderless chronological feed displaying sessions and tab lists with hairline dividers (no heavy card frames or nested padding clutter).
    - Live **Active Window Inspector** at top with contextual `Save Window`, `Sleep Window`, and `Reclaim RAM` action buttons.
    - Sticky session headers (date, title, tab count, and action buttons) during scrolling.
  - **Right Rail (Google Photos Style Timeline Scrobbler):**
    - Vertical timeline scrobbler bar along the right edge with inline date/month labels (`Today`, `Yest`, `Nov`, `Oct`, etc.) directly adjacent to track dots.
    - Anti-collision spacing (`>= 4.2%` separation) that hides overlapping labels while preserving interactive dots and hover badges.
    - Single year boundary labels (e.g. `2025`) between December and January instead of repeating year suffixes on every month.
- [x] **Smart Sticky Header & Integrated Search Bar:**
  - Search title or URL with `⌘K` keyboard shortcut hint.
  - Integrated Date & Calendar Picker popover in header (filter by date or quick presets: `Today`, `Yesterday`, `Last 7 Days`, `All Dates`).
  - **Duplicates** view from the left rail item with a live count (the header badge was removed after v0.15.0).
- [x] **Pin as Index Tab Helper & Options Integration:**
  - Dedicated "Pin Tabist as Index Tab" in Options (Performance & Tabs) and Timeline Left Rail footer with live pinned state detection.
- [x] **Custom Vector Icon System (Emoji Replacement):**
  - Deprecate and replace all raw emojis across all surfaces (`Timeline`, `Popup`, `Options`, `SidePanel`, `ExportMenu`) with crisp, cohesive `@lucide/vue` vector SVG icons.
- [x] **First-Class Light & Dark Mode:**
  - Complete light and dark theme palettes (`src/styles/theme.css` & `src/composables/useTheme.ts`) with CSS custom property design tokens conforming to WCAG AA/AAA.
  - Automatic system preference detection (`prefers-color-scheme`) with a persistent manual override toggle in settings and left-rail footer.
- [x] **Refined Visual Hierarchy & Micro-Interactions:**
  - High-density yet readable typography following Chromium extension standards.
  - Borderless list layout with hairline dividers, subtle hover states, and accessible focus rings.

---

## 4. Chrome Web Store Release

- [x] Privacy tab: tick Web history + Authentication information, set the policy URL (`PRIVACY.md` on `main`), save and verify after reload
- [x] Distribution tab: visibility (Unlisted first), regions
- [x] Submit for review (`docs/store-listing.md` has the checklist)
- [x] Google Cloud OAuth client: add redirect URI `https://apolnjlkdaikpkopiicjfjoamnfijemd.chromiumapp.org/`, consent screen to "In production"
- [x] After installing the store build: restore data from the Drive / JSON backup (the store ID differs from the unpacked one)
- [x] Releases are local: `scripts/release.sh` replaces the GitHub Actions workflow (removed)
- [x] Decide on the unpacked-build unload problem in Brave: load from a stable copy or build atomically instead of `emptyOutDir` on the loaded `dist/` -> `scripts/build.sh` builds in a temp dir and rsyncs into `dist/`
- [x] The daily disappearance itself (2026-12-20): a stale pre-`key` entry (path-derived ID) for the same `dist/` clashed with the pinned ID at every startup. Removed it; survives restarts now. Steps in README, "How to Load"

## 5. i18n

English and Japanese, following the browser's UI language (no in-app switch).

- [x] Manifest: `default_locale: "en"`, `__MSG_` name, description, action title and command descriptions; `_locales/{en,ja}/messages.json` are generated at build time from `src/i18n/messages/**`
- [x] UI: a thin `chrome.i18n` wrapper (`t`, `tn`, `tFormat`, `uiLocale` in `src/i18n/`), not `vue-i18n`; no English table ships in the bundle
- [x] Every surface extracted (timeline, popup, side panel, options, background, shared UI) with `ja`; ja files are typed so a missing key fails `pnpm typecheck`; terms in `src/i18n/GLOSSARY.md`
- [x] Japanese store listing text (`docs/store-listing.md`) and `TABIST_LANG=ja` store screenshots (`store-screenshots/ja/`)
- [x] Dates, weekday/month names and counts go through `Intl` with the UI locale
- [ ] Upload the Japanese listing text and `store-screenshots/ja/` in the Chrome Web Store dashboard (manual)

## 6. Leftovers from Earlier Waves

- [x] Swatch menu: Left/Right grid navigation (Up/Down by row, wraps out to the menu)
- [x] Drag a tag from the rail onto a session to add it
- [x] Visual baselines stay darwin-only (no CI, macOS development; other platforms skip with the reason); the live window mask is the theme surface instead of magenta; all 25 re-recorded
- [x] 4x-CPU first paint back level with R1 rebuilt beside it (284 vs 312 ms p50, before 351; docs/perf/v0.16.0.json); DOM 184k to 140k nodes (row labels lost their fragment anchors). 253 ms was an idle-machine figure R1 itself no longer reproduces here
- [x] A keymap edit in Options no longer cancels a pending leader sequence that still exists
- [x] Released on the trigger without reaching an item keeps the menu open (macOS-like)
- [x] Esc chain: closes Top matches, leaves the box with the filter on (j/k walk matches), then clears the query; "Scheduled Sleep" is now "Nightly Sleep"
- [x] Collapsing from a row stays `h h` (tree convention: left goes to the parent, left again collapses)
- [x] Keep one still keeps starred / noted / pinned copies, and now says so (tooltip and a "Kept N annotated copies" note)
- [x] Duplicates: the rail item is the single entry point (header badge removed)
- [x] Scrubber nits: Pinned and the newest month both labelled, year only where it changes, month counts in `aria-valuetext`

## 7. Theming Follow-ups (after v0.18.0)

Theme foundation shipped in v0.17.0 (src/theme/, docs/DESIGN.md). Classic stays selectable; `data-palette` (palette id) sits beside `data-theme` (light/dark) on purpose. v0.18.0 shipped the first round of follow-ups: one Japanese tab counter (rule in `src/i18n/GLOSSARY.md`), the lowercase wordmark in the headers, a one-line "This window" when it holds no other tabs, Japanese section labels marked by weight and ink (`--caps-*`), the asagao and tagline on the empty feed, the theme echo fix, a density-aware feed spacer, sentence case in Options / side panel / context menu, and Frappé accent text at 4.8:1.

- [ ] Decide: English Title Case left in the export menu items ("Markdown List", "Plain Text Table": `shared_export*`), the default session titles ("Active Window", `shared_activeWindow`, `shared_untitledSession`, `shared_importedSession`, `shared_batchSessionTitle`: changing them leaves older saved sessions with the old casing) and the shortcut descriptions on chrome://extensions/shortcuts (`cmd_*` in `common.ts`)
- [ ] Decide: the side panel shows 「4 件のセッション」 next to 「12 タブ」 (GLOSSARY keeps `$1 件のセッション`); switch sessions to 「4 セッション」 for the same tight style?
- [ ] Later: in a window that holds only the timeline tab, the empty feed still says to use Save in "This window", whose Save is disabled there
- [ ] Later: the ja empty-feed hint names 「このウィンドウ」 literally; it would drift if `timeline_thisWindow` changes
- [ ] Later: the asagao star's light disc clears the star tips by about 0.4px at 56px (`FeedEmptyState.vue`); recheck if the symbol is drawn larger
- [ ] Ideas, not decided: more palettes (Nord, Solarized, Rosé Pine, Gruvbox: one entry in `PALETTES`, the contrast test checks it), an accent colour choice

## 8. Shipped from IDEAS.md / IDEAS_2.md

The raw feedback is archived in `docs/archive/IDEAS.md` and `docs/archive/IDEAS_2.md`; everything in them shipped by v0.15.0.

### IDEAS.md (v0.7.0 to v0.12.0)

- Finer-grained vertical scrubber (Google Photos / T3 Code style)
- Show the real configured shortcuts in the action menu; list all windows of the profile, not just the active one
- Vim bindings; right-click actions
- macOS-style press-drag-release menu selection
- "Copy As" button runs the last-used format; dropdown separate
- Link shortener rework (`youtube.com/.../watch?v=...` ellipsis placement) and link cleaning
- Edit the nightly sleep schedule without digging through Options
- Better session naming; one-gesture tag/colour editing, leader key; omnibar-grade search

### IDEAS_2.md (v0.13.0 to v0.15.0)

- v0.13.0: press-drag-release everywhere and closes on release; native right-click on links; Esc releases focus; "Copy as" and nightly label polish
- v0.14.0: session cursor and `dd` to delete a session; show full session from a filtered view (`f`); full-screen Duplicates view with per-link "Keep one"
- v0.15.0: scrubber rebuilt (hover / scroll reveal, fades out, shared between views); see `docs/plans/2026-12-08-scrubber-research.md`
