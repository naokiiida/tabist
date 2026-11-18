# ADR 0001: Chrome Extension vs. External Native App Architecture

- **Status**: Proposed / Under Evaluation
- **Date**: 2026-11-04
- **Context**: High-performance tab session management, timeline scrollback index tab, and browser memory optimization.

---

## 1. Context & Problem Statement

The primary objective of Tabist was to replace **Tablerone**, which had become unacceptably resource-heavy in the user's daily workflow:

- **Tablerone Baseline:** ~320 – 370 MB RAM and a constant 0.5% – 1.0% CPU utilization at idle.
- **Key User Requirements:**
  1. Timeline scrollback UI set as a persistent **index tab** in the browser.
  2. Scheduled nightly sleep/archive routine (archive open windows, reset to a fresh blank window).
  3. Session organization, tagging, and rich multi-format export (Markdown, HTML, Plain text, CSV, JSON).
  4. Integration with self-hosted Karakeep (Hoarder).
  5. Drastic reduction of CPU and RAM impact on the browser.

During initial discussions, two high-level paths were identified:

1. **Completely External Native Tool (macOS / Raycast / CLI daemon):** Zero browser overhead during browsing hours.
2. **Lean Chromium Manifest V3 Extension:** Necessary to provide the in-browser "index tab" experience and direct tab orchestration.

---

## 2. Decision: Initial Implementation as a Lean Chromium MV3 Extension

### Why We Chose a Chrome Extension Initially:

1. **Direct In-Browser "Index Tab" UX:** The user specifically required the timeline scrollback UI to be set and pinned as their browser index tab (with new tabs opening Hacker News). External desktop apps cannot easily be embedded directly as a browser tab.
2. **Native Tab Orchestration:** Chromium's `chrome.tabs`, `chrome.windows`, and `chrome.alarms` APIs provide direct, granular, and cross-platform access to tab states, window IDs, and scheduled alarms without requiring OS accessibility permissions, AppleScript sandboxing escapes, or external native messaging hosts.
3. **Zero Native Host Installation:** A pure MV3 extension requires no background daemons, launchd plists, or binary compilers on the host system.
4. **Immediate Elimination of Background CPU Leaks:** By moving to an ephemeral Manifest V3 Service Worker, we achieved **0.0% idle CPU** (eliminating Tablerone's polling loops and screenshot canvas crunching).

---

## 3. Empirical Production Benchmark (Brave Browser Task Manager)

After importing a real-world Tablerone production backup containing **212 sessions and 2,243 tabs**, live Brave Task Manager measurements revealed the following:

| Process                        | Memory Footprint | CPU Usage | Process ID |
| :----------------------------- | :--------------- | :-------- | :--------- |
| **Extension: Tabist Timeline** | **220 MB**       | **0.0%**  | `9042`     |
| **Tab: Extensions - Tabist**   | **99.7 MB**      | **0.0%**  | `76711`    |
| **Total Footprint**            | **~319.7 MB**    | **0.0%**  | —          |

### Root Cause Analysis of Memory Usage:

1. **Chromium Renderer Baseline:** Every separate extension page / tab inside Chromium allocates an isolated Blink rendering engine and V8 isolate, which carries an unavoidable baseline of ~70–100 MB regardless of code size.
2. **Non-Virtualized DOM Overhead:** 2,243 tab items, favicon `<img>` elements, tags, and reactive Vue VNodes are hydrated simultaneously into the DOM tree. In modern Chromium, 2,000+ complex DOM nodes with event listeners consume ~80–120 MB of DOM and layout memory.
3. **Monolithic In-Memory Array:** The entire collection of 212 sessions is retrieved as a single JSON array from `chrome.storage.local` and held in the V8 heap in reactive state.

_Takeaway:_ While Tabist successfully eliminated **100% of idle CPU drain** (down to a flat 0.0%), keeping thousands of tabs rendered in an in-browser index tab still ties up ~300 MB of Chromium renderer RAM.

---

## 4. Evaluation: Should We Move to an External Native App?

To achieve a true sub-20 MB or zero-browser footprint, we evaluate three architectural paradigms:

```
┌─────────────────────────────────────────────────────────────────────────────────┐
│ ARCHITECTURE OPTIONS                                                            │
├─────────────────────────┬─────────────────────────────┬─────────────────────────┤
│ Option A:               │ Option B:                   │ Option C:               │
│ Virtualized MV3         │ External Native App         │ Hybrid: Native Daemon   │
│ Extension               │ (Swift / Raycast)           │ + Light Extension       │
│                         │                             │                         │
│ [Chromium Renderer]     │ [Native macOS / Raycast]    │ [Rust/SQLite Daemon]    │
│  - Virtualized Scroller │  - 0 MB Browser RAM         │  - 5-15 MB RAM          │
│  - Paginated Storage    │  - AppleScript/CDP Bridge   │  - Feeder to Raycast &  │
│  - Memory: ~40-60 MB    │  - Standalone Window        │    Browser Index Tab    │
└─────────────────────────┴─────────────────────────────┴─────────────────────────┘
```

### Detailed Option Comparison

| Dimension                   | Option A: Virtualized Extension              | Option B: External Native App (Raycast / Swift) | Option C: Hybrid Daemon + Bridge             |
| :-------------------------- | :------------------------------------------- | :---------------------------------------------- | :------------------------------------------- |
| **Browser RAM Impact**      | ~40 – 60 MB (in Chromium)                    | **0 MB** (outside browser entirely)             | ~10 MB (in browser) + ~15 MB daemon          |
| **Host System RAM**         | 0 MB                                         | ~20 – 35 MB (native AppKit / Raycast)           | ~15 MB (lightweight Rust/Go SQLite)          |
| **Index Tab UX**            | Native browser tab (exact match)             | Floating macOS window / Raycast panel           | Streamed into browser tab or native app      |
| **Browser Compatibility**   | Brave, Chrome, Edge (MV3)                    | macOS only (AppleScript / JXA / CDP)            | Any browser via WebSocket / Native Messaging |
| **Tab Control Reliability** | 100% (Native Chrome API)                     | 90% (Subject to AppleScript UI permissions)     | 100% (via lightweight extension bridge)      |
| **Implementation Effort**   | **Low** (Add virtual scrolling + pagination) | **High** (Rebuild UI in Swift or Raycast API)   | **Medium** (SQLite backend + minimal UI)     |

---

## 5. Architectural Findings & Options for Next Session

### Immediate In-Extension Optimization (Low-Hanging Fruit):

Before discarding the browser extension entirely, we can drastically reduce the current 320 MB down to **~40–60 MB** through two optimizations:

1. **Virtual Windowing (`@tanstack/vue-virtual`):** Only render the 20–30 session cards currently in the viewport. Virtualizing 2,243 tab items prevents allocating thousands of live DOM elements and image requests.
2. **Chunked Storage / Pagination:** Load only the latest 30 days of sessions into V8 memory on initial load; load older archived sessions on scroll or search.

### Arguments for Moving to an External Native / Raycast Architecture:

If the user's hard constraint is **zero browser memory bloat**:

1. **Raycast Extension:** Raycast is already running on macOS. Moving session indexing to Raycast means browser memory consumption is **literally 0 MB**.
2. **Decoupled Lifecycle:** When Brave is closed, restarted, or crashes, the external native session manager remains intact with instant state recovery.
3. **Global Accessibility:** Access, search, and restore sessions from anywhere in macOS using a system-wide hotkey without needing to focus the browser.

---

## 6. Open Questions for Discussion in Next Session

1. **Index Tab vs. Global Floating Window:** Is having the timeline as an actual tab inside Brave essential to your muscle memory, or would a global Raycast dashboard / native macOS floating window (`Cmd+Shift+T`) be faster and more convenient?
2. **Multi-Browser Use:** Do you plan to manage tabs across multiple browsers (e.g. Brave + Safari + Arc), which strongly favors an external native app, or strictly Brave?
3. **Two-Stage Rollout:** Should we first apply DOM virtualization to Tabist to verify if ~50 MB inside Brave is acceptable, or transition directly to an external native architecture?
