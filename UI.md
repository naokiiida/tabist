# Tabist — UI/UX Design Specification & Finesse Roadmap

> How to match the visual finesse of Tablerone while drastically outperforming it in speed, usability, and architecture.

---

## 1. Executive Summary & Design Philosophy

Tablerone won users over with its clean aesthetic, cluster-based timeline concept, and visual tab organization. However, its implementation suffered from critical UI/UX shortcomings:
- **Awkward Full-Canvas Takeovers:** Opening settings or help blurs the entire canvas, destroys the user's scroll position, and loads heavy iframe modals.
- **Sluggish Scrolling with Large Datasets:** As sessions accumulate into hundreds of clusters (e.g. 2,000+ tabs), layout thrashing and unvirtualized DOM nodes cause severe stutter.
- **Cluttered Visual Weight:** Heavy borders, rigid card margins, and fixed icon containers consume unnecessary screen real estate.
- **Lack of Keyboard-First Flow:** Interacting with clusters requires constant mouse hovering and precise target clicking.

### Tabist's Vision: "Raycast-Grade Speed + Studio-Grade Finesse"

Tabist aims to **one-up Tablerone** by delivering:
1. **Smooth, Context-Preserving Overlays:** Replacing full-canvas modal overlays with a sleek, native slide-out sidebar drawer.
2. **Left Navigation Rail:** Persistent or collapsible sidebar for instant date jumps, tags, and workspaces without vertical timeline fatigue.
3. **Card & Header Micro-Finesse:** Custom cluster emoji/icons, inline title editing, domain badges, and hover-revealed action groups.
4. **Adaptive Density Modes:** Instant toggle between High-Density List (for power-users scanning 2,000+ tabs) and Rich Visual Card View.
5. **Command Palette (`Cmd+K`) & Vim Navigation:** Zero-mouse operation for searching, jumping, exporting, and restoring sessions.
6. **Hardware-Accelerated Fluidity:** 120 FPS scrolling using modern CSS `content-visibility: auto`, `@starting-style`, and zero layout thrashing.

---

## 2. Finesse Gap Analysis: Tablerone vs. Tabist

| UX Domain                   | Tablerone Design                                                                | Tabist (Initial Build)                                  | Tabist Target Finesse (One-Upping Tablerone)                                                                                                                                                      |
| :-------------------------- | :------------------------------------------------------------------------------ | :------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Settings Experience**     | Full-canvas blurred modal overlay; disorients user and resets scroll.           | Centered modal backdrop overlay.                        | **Native Slide-Out Sidebar Drawer:** Slides in smoothly from the right, preserving timeline context and scroll state. Live-saving indicators.                                                     |
| **Global Navigation**       | Bulky React/Vue hybrid left sidebar with heavy DOM wrappers.                    | Simple top bar search and tag pills.                    | **Collapsible Left Nav Rail:** Quick-jump timeline anchors (_Today, Yesterday, Last 7 Days, Month_), saved Workspaces, Tags, and Karakeep sync status. Collapses to a 48px icon rail.             |
| **Session / Cluster Cards** | Custom emoji/icons, hover-only button strips, colored badges, and tab counters. | Clean functional cards with static tags and list items. | **Refined Studio Cards:** Custom emoji picker, inline note fold-outs, hover-reveal action toolbar (Restore, Export, Sleep, Pin, Delete), and domain summary chips (`github.com (5)`, `docs (2)`). |
| **View Modes**              | List view and thumbnail screenshot grid (broken in MV3).                        | Fixed vertical list.                                    | **Dual Density Switcher:** High-Density Compact List (1-line rows with monospace URL hints) vs. Expanded Card Grid with OpenGraph metadata previews.                                              |
| **Search & Filtering**      | In-page text search with highlighting; sluggish across >50 clusters.            | Real-time reactive query filter.                        | **Command Palette (`Cmd+K`) + Instant Filter:** Global fuzzy search across all 2,000+ tabs with keyboard selection (`↑`/`↓`), enter to restore, and quick actions (`> export`, `> sleep`).        |
| **Micro-Interactions**      | Standard hover delays, basic CSS transitions.                                   | Immediate state updates, simple toasts.                 | **Spring & Stagger Transitions:** Smooth accordion expansions (`grid-template-rows: 0fr -> 1fr`), subtle micro-bounces on copy, and optimistic UI updates.                                        |

---

## 3. Detailed UI Component Specifications

### A. Native Settings Sidebar Drawer (Replacing the Awkward Canvas Scroll)

```
┌───────────────────────────────────────┬───────────────────────────┐
│ TIMELINE CANVAS (Scroll preserved)    │ SETTINGS DRAWER           │
│                                       │ [✕] Close                 │
│ ┌───────────────────────────────────┐ │                           │
│ │ Session: 2026-11-04 Research      │ │ 🌙 Daily Scheduled Sleep  │
│ │ - [Tab 1]                         │ │ [x] Enable 03:00 AM       │
│ │ - [Tab 2]                         │ │ Destination: about:blank  │
│ └───────────────────────────────────┘ │                           │
│                                       │ 📦 Karakeep Sync          │
│                                       │ URL: http://localhost:8080│
│                                       │                           │
│                                       │ 💾 Data & Backup          │
│                                       │ [Export JSON] [Import]    │
└───────────────────────────────────────┴───────────────────────────┘
```

- **Behavior:** Slides out from the right edge with a smooth `transform: translateX(0)` spring curve (`cubic-bezier(0.16, 1, 0.3, 1)`).
- **Context Retention:** The timeline canvas slightly dims or slides left by 40px, but remains fully visible and does **not** reset its scroll offset.
- **Tabbed Layout Inside Drawer:**
  - `General`: Scheduled sleep time, fresh window destination URL, keyboard shortcut references.
  - `Sync & Cloud`: Karakeep (Hoarder) endpoint, API keys, WebDAV/local folder paths.
  - `Appearance & Density`: Compact list vs. Expanded card view, theme accents, font scaling.
  - `Backup`: Export/import JSON and cloud backups.

---

### B. Collapsible Left Navigation Rail

```
┌────┬──────────────────────────────────────────────────────────────┐
│ ☰  │ 🔍 Search sessions, tabs, or tags... (Cmd+K)               │
│ 🏠 │                                                              │
│ 🌙 │ Today (4 sessions, 28 tabs)                                  │
│ 📁 │ ┌──────────────────────────────────────────────────────────┐ │
│ 🏷️ │ │ 📁 Research Deep-Dive                             [↗] [📋]│ │
│ ⚙️ │ │ #ai #chrome-extensions                                    │ │
│    │ │ ├─ 🌐 Chrome Extensions MV3 Guide                        │ │
│    │ │ └─ 🌐 Vite Plugin Documentation                          │ │
│    │ └──────────────────────────────────────────────────────────┘ │
└────┴──────────────────────────────────────────────────────────────┘
```

- **Collapsed State (48px wide):** Minimalist icon rail with tooltips:
  - 🏠 **Home / Timeline** (Scrolls to top)
  - 🌙 **Nightly Archives** (Filters sessions with `#nightly`)
  - 📁 **Workspaces** (Work, Personal, Dev)
  - 🏷️ **Tags Manager**
  - ⚙️ **Settings Drawer Trigger**
- **Expanded State (220px wide):**
  - Timeline Jump Links: Today, Yesterday, This Week, Last Month, Archives.
  - Quick-filter workspaces and favorite pinned clusters.

---

### C. Refined Cluster Card Anatomy

Every session card is treated as a first-class workspace card:
1. **Header Row:**
   - **Emoji / Icon Trigger:** Clickable emoji icon (defaults to `📁` or `🌙` for nightly archives). Clicking opens a lightweight native emoji picker popover.
   - **Editable Title:** Inline editable text that activates on double-click or pencil click, saving on Enter or blur.
   - **Context Pills:**
     - Relative timestamp (`2 hours ago`, `Yesterday 3:00 AM`).
     - Tab count pill (`14 tabs`).
     - Domain distribution tag: hovering shows top domains (e.g. `github.com (6), docs.rs (4)`).
   - **Hover Action Group (`opacity: 0 -> 1` on card hover):**
     - ↗ **Restore Window** (opens new window)
     - 📋 **Copy as...** (instant dropdown)
     - 📌 **Pin / Favorite**
     - 🌙 **Sleep Window**
     - ✕ **Delete Session**
2. **Tag Strip:**
   - Color-coded pills (`#research`, `#dev`, `#reading`).
   - Inline `+ Tag` input with autocompletion from existing tags.
3. **Collapsible Tabs Tree:**
   - Smooth accordion collapse using CSS grid transition:

     ```css
     .tab-tree {
       display: grid;
       grid-template-rows: 1fr;
       transition: grid-template-rows 0.2s cubic-bezier(0.16, 1, 0.3, 1);
     }
     .tab-tree.collapsed {
       grid-template-rows: 0fr;
     }
     ```
   - Crisp 16px favicons via Chromium's native `_favicon` API.
   - Title and clean domain subtitle.
   - Per-tab hover actions: open in background (`Middle Click`), copy link, remove tab.

---

### D. Density Switcher: Compact vs. Visual View

- **Compact List Mode (Default for high tab counts):**
  - Single-line rows with favicon, title, and faint right-aligned domain.
  - Highly optimized for scanning 50+ tabs in a single screen without scrolling.
- **Card / Visual Mode:**
  - 2-column or 3-column responsive card grid.
  - Embedded OpenGraph metadata snippet or note preview.

---

### E. Keyboard-First Interaction & Command Palette (`Cmd+K`)

- **Global Shortcuts:**
  - `Cmd+K` or `/`: Open Command Palette / Focus global search.
  - `j` / `k` (or `↓` / `↑`): Move cursor through session cards.
  - `Enter`: Restore highlighted session.
  - `Space`: Expand / collapse highlighted session.
  - `e`: Open Export dropdown for highlighted session.
  - `t`: Open tag manager for highlighted session.
  - `Esc`: Close any open drawer, dropdown, or clear search.
- **Command Palette Capabilities:**
  - Type to filter across all 2,000+ tabs in real-time.
  - Prefix `>` to run commands:
    - `> Sleep current window`
    - `> Save active window`
    - `> Export all as Markdown`
    - `> Sync to Karakeep`
    - `> Open Settings`

---

### F. Performance-Driven Polish (How Tabist Outperforms Tablerone)

1. **Zero Layout Thrashing:**
   - Fixed aspect ratios and dimension reservations (`contain-intrinsic-size`) prevent layout jumps when favicons load.
   - Uses `content-visibility: auto` on off-screen session cards so the browser only paints what is currently in view.
2. **Modern CSS Architecture:**
   - Uses native CSS nesting and CSS Custom Properties for theme tokens (`oklch` for smooth dark/light contrast).
   - Zero heavyweight CSS-in-JS runtime overhead.
3. **Synchronous Gesture-Safe Clipboard:**
   - Immediate in-gesture copy with tactile feedback toast (`✓ Copied as Markdown table`), eliminating Tablerone's asynchronous permission dropouts.

---

## 4. Implementation Phasing

- [ ] **Phase 1: Native Settings Drawer:** Implement slide-out right drawer for settings, replacing the modal overlay.
- [ ] **Phase 2: Card Polish & Emoji Badges:** Add custom emoji selector, domain pills, and hover-action toolbar.
- [ ] **Phase 3: Collapsible Left Nav Rail:** Implement navigation rail with date jumps and workspace filters.
- [ ] **Phase 4: Density Switcher & Card Grid:** Toggle between high-density rows and visual cards.
- [ ] **Phase 5: Command Palette (`Cmd+K`):** Keyboard-driven search, jump, and action execution.
- [ ] **Phase 6: Virtual Scrolling:** Integrate `@tanstack/vue-virtual` to lock rendering at 60/120 FPS regardless of session count.
