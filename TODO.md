# Tabist — Feature Roadmap & TODO

This document tracks features from **Tablerone** and user discussions (**Karakeep**, **Raycast**, **INSPIRATION.md**, etc.) that have not yet been implemented in Tabist, organized by domain and performance impact.

---

## 1. Tablerone Parity Features

### A. Live Workspace & Open Windows View ("Opened Clusters")

- [ ] **Live Open Windows Inspector:** Display active browser windows at the top of the Timeline in real-time, showing which tabs are currently open without needing to manually click "Save Window".
- [ ] **Drag & Drop Between Windows:** Drag tabs between active open windows or from saved sessions into open windows.
- [ ] **Live Tab Closing & Detaching:** Close individual open tabs or pull them out directly from the Tabist Timeline UI.

### B. Selection & Batch Operations

- [ ] **Multi-Tab Selection:** Shift-click and Cmd-click multi-selection of tabs across one or multiple sessions.
- [ ] **Batch Actions:**
  - Move selected tabs to another session or new window.
  - Delete selected tabs in bulk.
  - Export only selected tabs (copy as Markdown/HTML/TXT).
- [ ] **Deduplication:** "Find Duplicates" tool to detect identical URLs across open windows or within saved sessions and merge/close them.

### C. Native Browser Bookmarks Sync

- [ ] **Native Chrome/Brave Bookmarks Sync (`chrome.bookmarks` API):** Tablerone could mirror saved sessions as folders in the browser's bookmark bar (`Other Bookmarks / Tabist / ...`).
- [ ] **Two-Way Bookmarking:** Changes made in browser bookmarks reflect in the Timeline and vice versa.

### D. Tab & Session Annotations

- [ ] **Per-Tab Notes:** Add rich markdown or text notes to individual tabs (not just whole sessions).
- [ ] **Color Labels & Stars:** Mark sessions or tabs with visual color badges (Red, Orange, Green, Blue) or star favorites for quick filtering.

### E. Importers from Other Tools

- [ ] **Tablerone Migration Importer:** Import existing Tablerone backup JSON files (including clusters, notes, tags, archive history).
- [ ] **OneTab / Session Buddy / Toby / Toby Importer:** Parse exported text/HTML/JSON from other tab managers.
- [ ] **Browser Bookmarks HTML Importer:** Import standard Netscape bookmark HTML files.

### F. Optional Tab Suspension (Discard)

- [ ] **Chromium Native Tab Discard (`chrome.tabs.discard`):** Ability to sleep background tabs to free RAM without closing them or taking screenshots.
- [ ] _Design constraint:_ Avoid Tablerone's heavy custom URL redirection (`suspend/suspend.html`) to prevent history pollution and URL rewriting bugs; use native `chrome.tabs.discard()`.

### G. Visual Previews (Performance-First Approach)

- [ ] **On-Demand Web Previews:** Rather than Tablerone's continuous background screenshotting (which caused 300+ MB bloat and failed in MV3), implement an _on-demand_ preview card that generates a snapshot only when explicitly requested, or uses OpenGraph metadata (`og:image`).

---

## 2. User Discussed & INSPIRATION.md Features

### A. Deep Raycast Integration (Extension & CLI)

- [ ] **Dedicated Raycast Store Extension:**
  - Search Tabist saved sessions directly from the Raycast launcher (`Search Saved Sessions`).
  - Search individual tabs across all sessions with instant browser restore (`Search Tabist Tabs`).
  - "Sleep Window" and "Save Window" Raycast commands that talk to Tabist's native messaging host or local storage.
- [ ] **Cross-Browser Window Query:** Expand beyond the active browser to query tabs across Chrome, Brave, Arc, Safari, and Edge (inspired by Raycast's _Search Browser Tabs_).

### B. Karakeep (Hoarder) Self-Hosted Enhancements

- [ ] **Dedicated Karakeep Lists per Session:** Instead of creating individual loose bookmarks with tags, create a dedicated Karakeep List per session (e.g. `Session - 2026-11-04 Research`).
- [ ] **Two-Way Karakeep Sync:** Fetch saved lists from Karakeep into Tabist as session archives.
- [ ] **Automatic Nightly Push:** Option to automatically push the nightly scheduled sleep session into Karakeep without user intervention.

### C. Multi-Backend & Local File Sync (Floccus / Markdown Inspiration)

- [ ] **Obsidian Vault / Local Markdown Sync:**
  - Auto-export sessions as Markdown files directly into a user-specified folder (e.g. `~/Documents/Vault/Sessions/YYYY-MM-DD.md`) with frontmatter metadata.
- [ ] **WebDAV / Nextcloud / Linkwarden Sync:** Support syncing session backup JSON or Markdown files via WebDAV or S3-compatible object storage.

### D. Arc Spaces & Terminal Workspaces (tmux / zmx Inspiration)

- [ ] **Named Workspaces:** Group sessions into high-level Workspaces / Profiles (e.g. "Work", "Personal", "Research", "Coding") similar to Arc Spaces or tmux sessions.
- [ ] **Workspace Switcher:** Single hotkey to swap the current window's entire tab set with a target workspace's tab set (saving the old one and restoring the new one seamlessly).
- [ ] **Tab Groups Integration:** Save and restore Chromium native colored tab groups (`chrome.tabGroups`).

### E. Omnibox & Browser Integration

- [ ] **Omnibox Keyword (`t <query>`):** Type `t` in the browser address bar followed by a space to search saved Tabist sessions and tabs with instant autocomplete suggestions.

---

## 3. Comprehensive UI/UX Redesign (Better History Inspiration)

- [ ] **Height-Optimized Multi-Zone Layout:**
  - **Left Rail (Tags & Filters Sidebar):**
    - Utilize full window height on the left for tags, categories, and workspace filters with live badge counts.
    - Multi-tag filtering and quick tag search.
  - **Center / Main Content Pane:**
    - Clean, spacious chronological feed displaying session cards and tab lists with generous vertical breathing room.
  - **Right Rail (Date Navigation & Timeline Scrobbler):**
    - Retain and refine the Google Photos-style timeline scrobbler bar along the right edge.
    - Calendar date intervals (Today, Yesterday, Last 7 Days, Month/Year milestones) positioned on the right rail.
- [ ] **Smart Collapsible Sticky Header & Integrated Search Bar:**
  - **Scroll-Responsive Sticky Header:** The search bar and secondary controls smoothly tuck away / collapse on downward scroll to maximize vertical reading room, while retaining the stickiness and essential actions of the top bar (re-revealing instantly on upward scroll).
  - **Integrated Date & Calendar Picker in Search Bar:**
    - Option to embed a calendar / date picker popover directly inside the search bar (filter by date or date range, e.g. `date:YYYY-MM-DD`).
    - Compare ergonomic UX of in-search date picker vs. right-rail calendar picker during prototyping.
- [ ] **Custom Vector Icon System (Emoji Replacement):**
  - Deprecate and replace all raw emojis across all surfaces (`Timeline`, `Popup`, `Options`, `SidePanel`) with crisp, cohesive vector SVG icons (e.g., Lucide / Tabler / bespoke SVG symbols):
    - Actions: Save window, Sleep window, Settings gear, Search, Calendar picker, Open in new window, Delete.
    - Badges: Nightly sleep indicator, Karakeep sync status, Tab groups pills.
    - Format exports: Markdown, HTML, Plain text, CSV, JSON data icons.
- [ ] **First-Class Light & Dark Mode:**
  - Design complete light and dark theme palettes with CSS custom property design tokens (`--bg-primary`, `--bg-surface`, `--border-subtle`, `--text-primary`, `--text-muted`, `--accent`).
  - Automatic system preference detection (`prefers-color-scheme`) with a persistent manual override toggle in settings/header.
  - Accessible contrast ratios conforming to WCAG AA/AAA standards in both themes.
- [ ] **Refined Visual Hierarchy & Micro-Interactions:**
  - High-density yet readable typography following Chromium extension standards.
  - Subtle hover states, smooth transitions, and keyboard focus rings for complete accessibility.
