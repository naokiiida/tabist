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
  - Integrated **Find Duplicates** modal trigger button with live duplicate count badge.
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
