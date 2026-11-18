# Tabist — Native Extension APIs & UI/UX Finesse Specification

> How to build a studio-grade tab manager by embracing **Chromium's native Extension APIs** (`chrome.sidePanel`, `chrome.tabGroups`, `chrome.tabs.discard`, `chrome.omnibox`, `options_ui`) rather than rolling heavy, awkward in-canvas DOM replicas.

---

## 1. The Core Realization: Native APIs vs. In-Canvas Reinvention

Tablerone's fundamental architectural mistake was trying to re-implement an entire desktop operating system inside a single web page:

- **Awkward In-Canvas Settings Modal:** Opening settings blurs the entire scroll canvas with heavy CSS filters (`blurred-except-modals--extreme`), destroys scroll offset, and traps the user in an awkward in-page overlay.
- **Roll-Your-Own Sidebar:** Injecting complex custom DOM sidebars or frames that squish the page and cause layout thrashing.
- **Archaic URL-Redirect Tab Suspension:** Redirecting tabs to `chrome-extension://.../suspend/suspend.html#url=...`, which polluted browser history, broke navigation, and required storing massive base64 screenshots in IndexedDB.
- **Ignored Browser Primitives:** It completely ignored Chromium's built-in **Tab Groups**, **Side Panel**, **Omnibox**, and **Options UI**.

### Tabist's Approach: Lean, Native Platform Integration

Instead of rolling our own awkward canvas components, Tabist uses Chromium's native surface areas:

1. **Native Browser Sidebar (`chrome.sidePanel`):** Dock Tabist directly in Brave/Chrome's native browser frame beside any web page.
2. **Dedicated Options Page (`options_ui` with `open_in_tab: true`):** Settings open cleanly in an isolated, native options tab via `chrome.runtime.openOptionsPage()`. Zero canvas blur, zero scroll displacement.
3. **Chromium Tab Groups (`chrome.tabGroups`):** Native color-coded tab grouping, collapsing, and restoration.
4. **Native Memory Discarding (`chrome.tabs.discard`):** Real OS-level RAM reclamation with zero URL tampering or history corruption.
5. **Address Bar Command Line (`chrome.omnibox`):** Instant search and restoration directly from the URL bar (`t <query>`).

---

## 2. Deep Dive: Native Chromium Extension APIs to Leverage

### A. Native Browser Side Panel (`chrome.sidePanel`)

Rather than forcing the user to always keep an index tab open, Tabist can live in the **native browser sidebar**:

```
┌──────────────────────────────────────────────┬───────────────────────────────┐
│ ACTIVE WEBPAGE (e.g. Hacker News, GitHub)    │ BROWSER NATIVE SIDE PANEL     │
│                                              │ ┌───────────────────────────┐ │
│                                              │ │ 🗂️ TABIST SESSIONS        │ │
│                                              │ │ [💾 Save] [🌙 Sleep] [🔍]  │ │
│                                              │ ├───────────────────────────┤ │
│                                              │ │ ▼ Today (3 sessions)      │ │
│                                              │ │   📁 Deep Learning (5)    │ │
│                                              │ │   📁 PR Review (3)        │ │
│                                              │ │ ▼ Yesterday               │ │
│                                              │ │   🌙 Nightly Archive (12) │ │
│                                              │ └───────────────────────────┘ │
└──────────────────────────────────────────────┴───────────────────────────────┘
```

#### Why `chrome.sidePanel` One-Ups Tablerone:

1. **Companion Mode:** Browse normally on the left while managing, dragging, and restoring sessions on the right.
2. **Zero Tab Contention:** Doesn't consume a slot in your tab strip.
3. **Native Window Docking:** Handled by Chromium's C++ browser compositor—zero DOM layout thrashing on the active page.
4. **Manifest V3 Configuration:**

   ```json
   {
     "permissions": ["sidePanel"],
     "side_panel": {
       "default_path": "src/sidepanel/index.html"
     }
   }
   ```
5. **Automatic or Explicit Open:**

   ```js
   // Open side panel on action button click
   chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });

   // Or open via dedicated keyboard command (Alt+Shift+P)
   chrome.commands.onCommand.addListener(async (command) => {
     if (command === "toggle_side_panel") {
       const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
       await chrome.sidePanel.open({ windowId: tab.windowId });
     }
   });
   ```

---

### B. Dedicated Options Page (`options_ui` / `chrome.runtime.openOptionsPage`)

Settings should never be an awkward in-canvas scrolling modal that blurs your workspace.

#### The Native Implementation:

```json
{
	"options_ui": {
		"page": "src/options/index.html",
		"open_in_tab": true
	}
}
```

- When the user clicks the Settings gear (`⚙️`) in the Timeline, Popup, or Side Panel:

  ```js
  chrome.runtime.openOptionsPage();
  ```
- **UX Benefit:**
  - Opens in a clean, dedicated tab (`chrome://extensions/?options=...`).
  - The Timeline index tab remains untouched and preserves its exact scroll position.
  - Zero performance cost on the timeline renderer process.
  - Form layout can be cleanly organized into focused tabs:
    - 🌙 **Scheduled Sleep & Reset** (time picker, fresh window destination)
    - 📦 **Karakeep (Hoarder) Sync** (URL, token, tags, list hierarchy)
    - ⌨️ **Keyboard Shortcuts & Commands** (links to `chrome://extensions/shortcuts`)
    - 💾 **Data Backup & Migration** (Tablerone JSON import, JSON export)

---

### C. Chromium Native Tab Groups API (`chrome.tabGroups`)

Tablerone treated tabs as a single flat list within a window. Modern Chromium supports **Tab Groups** with native titles and colors.

#### How Tabist Leverages `chrome.tabGroups`:

1. **Capture Tab Groups on Save:**

   ```js
   // Query tabs and their associated group metadata
   const tabs = await chrome.tabs.query({ currentWindow: true });
   const groups = await chrome.tabGroups.query({ windowId: currentWindowId });

   // Store groupId, group title, and group color ('blue', 'red', 'yellow', 'green', 'purple', 'cyan', 'orange')
   ```
2. **Restore with Native Groups Intact:**

   ```js
   // Re-create tabs, then restore their native groups:
   const newGroupId = await chrome.tabs.group({ tabIds: restoredTabIds });
   await chrome.tabGroups.update(newGroupId, {
     title: savedGroup.title,
     color: savedGroup.color,
     collapsed: savedGroup.collapsed
   });
   ```
3. **Visual Representation in Timeline:**
   - Display tabs clustered with their native colored pills (e.g. `[Work]`, `[Research]`).
   - Group-level export (Export just this Tab Group as Markdown).

---

### D. Native Tab Memory Discarding (`chrome.tabs.discard`)

Tablerone’s infamous `suspend.html` redirect was a fragile hack that broke web apps, forms, and browser history.

#### The Native Replacement:

Chromium has a built-in memory discarding API:

```js
// Discard inactive background tabs to reclaim memory without changing URLs
await chrome.tabs.discard(tabId);
```

- **Reclaims 95% of Tab RAM:** Flushes the V8 isolate and Blink DOM from memory.
- **Preserves Everything:** URL, tab title, favicon, and session history remain identical.
- **Zero URL Rewriting:** When clicked, the browser reloads the tab natively.

---

### E. Omnibox Address Bar Integration (`chrome.omnibox`)

Power users don't want to leave the keyboard to find a tab saved three days ago.

#### Manifest Configuration:

```json
{
	"omnibox": { "keyword": "t" }
}
```

#### Workflow:

1. Press `Cmd+L` to focus the browser address bar.
2. Type `t` followed by `Space`.
3. Type any search term (e.g. `t react docs` or `t #nightly`).
4. Instant autocomplete dropdown shows matching sessions and tabs:

   ```
   t react docs
   ├─ [React 19 Release Notes] - Yesterday (Session: Frontend Research)
   └─ [React Server Components Guide] - Nov 2 (Session: Reading List)
   ```
5. Press `Enter` to restore or jump directly to the tab!

```js
chrome.omnibox.onInputChanged.addListener(async (text, suggest) => {
	const sessions = await getSessions();
	const query = text.toLowerCase();
	const matches = [];

	for (const session of sessions) {
		for (const tab of session.tabs) {
			if (
				tab.title.toLowerCase().includes(query) ||
				tab.url.toLowerCase().includes(query)
			) {
				matches.push({
					content: tab.url,
					description: `<match>${escapeXml(tab.title)}</match> <dim>(${escapeXml(session.title)})</dim> - <url>${escapeXml(tab.url)}</url>`,
				});
			}
		}
	}
	suggest(matches.slice(0, 6));
});

chrome.omnibox.onInputEntered.addListener((url, disposition) => {
	if (disposition === "currentTab") chrome.tabs.update({ url });
	else chrome.tabs.create({ url, active: disposition === "newForegroundTab" });
});
```

---

### F. Context Menus (`chrome.contextMenus`)

Right-click menus for high-frequency actions:

- Right-click anywhere on a webpage:
  - `Tabist` ➔ `Save Active Window`
  - `Tabist` ➔ `Sleep & Reset Window`
  - `Tabist` ➔ `Add Page to Session...`
  - `Tabist` ➔ `Open Timeline in Side Panel`

---

### G. Action Badges & Dynamic Icons (`chrome.action`)

- Show active window tab count on the toolbar icon badge:

  ```js
  chrome.action.setBadgeText({ text: String(validTabs.length) });
  chrome.action.setBadgeBackgroundColor({ color: "#0284c7" });
  ```
- Flash badge with `✓` or `🌙` when a window is archived or nightly sleep runs.

---

## 3. UI Surface Architecture & Component Roles

With native extension APIs in place, Tabist provides **three complementary surface areas** without overlap:

| Surface                  | URL / Entry Point                               | Purpose                                                                                                                       |
| :----------------------- | :---------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------- |
| **Index Tab (Timeline)** | `src/timeline/index.html`                       | Full-screen visual timeline for browsing history, deep searching, multi-format export, and session management.                |
| **Native Side Panel**    | `chrome.sidePanel` (`src/sidepanel/index.html`) | Companion workspace docked beside your active browsing tab. Drag-and-drop links, quick-restore tabs, or monitor open windows. |
| **Native Options Page**  | `chrome.runtime.openOptionsPage()`              | Dedicated settings tab (`src/options/index.html`) for scheduled sleep, Karakeep credentials, and data backups.                |
| **Omnibox & Shortcuts**  | `t <query>`, `Alt+Shift+S/Z/O/P`                | Instant keyboard-driven capture, sleep, and retrieval.                                                                        |

---

## 4. Implementation Roadmap for Native APIs

1. [x] **Separate Options Page:** Move `SettingsModal.vue` into a standalone native `src/options/index.html` options page using `chrome.runtime.openOptionsPage()`.
2. [x] **Side Panel Integration:** Register `sidePanel` permission and build a high-density, vertical companion view (`src/sidepanel/index.html`).
3. [x] **Tab Groups Support:** Add `tabGroups` permission to serialize and re-create native colored Chromium tab groups on save and restore.
4. [x] **Omnibox Search (`t`):** Add `omnibox` keyword in manifest and provide instant address bar autocomplete suggestions.
5. [x] **Native Tab Discarding:** Implement a "Discard Inactive Tabs" command using `chrome.tabs.discard()`.
6. [x] **Context Menus:** Register right-click shortcut actions in the background service worker.

---

## 5. Timeline 3-Zone Architecture & Design System

The Timeline index tab (`src/timeline/App.vue`) uses a borderless **3-zone architecture** inspired by Better History and Google Photos:

```
┌──────────────────────┬────────────────────────────────────────────────────┬──────────────┐
│ LEFT RAIL (220px)    │ CENTER FEED (Fluid, Borderless Stream)             │ RIGHT RAIL   │
│                      │                                                    │ (88px)       │
│  [Clock] Tabist      │  Activity   [ Search title, URL, or #tag... Cmd+K] │    (Sun/Moon)│
│                      │  ────────────────────────────────────────────────  │      │       │
│  [Activity] All      │  Active Window (8 tabs)   [Save] [Sleep] [Discard] │  Today ●     │
│  [Folder] Tags       │    □ Tab 1 — https://...                    08:56  │  Nov 9 ●     │
│    #nightly          │  ────────────────────────────────────────────────  │  Oct   ●     │
│    #work             │  Tuesday, 2026/11/10 — Morning Research            │  Sep   ●     │
│                      │    [Restore] [Export] [Karakeep] [Delete]          │   2025       │
│  ──────────────────  │    □ Tab A — https://...                    08:30  │  Dec   ●     │
│  [Download] Export   │    □ Tab B — https://...                    08:25  │  Nov   ●     │
│  [Sliders] Settings  │                                                    │      │       │
│  [Sun/Moon] Theme    │                                                    │              │
└──────────────────────┴────────────────────────────────────────────────────┴──────────────┘
```

### Key Architectural Conventions:

1. **Left Navigation Rail (`220px`, sticky):**
   - Top navigation for **Activity (All Sessions)** and **Tags** filtering.
   - Bottom-sticky utility bar housing **Export All JSON**, **Settings** (`chrome.runtime.openOptionsPage()`), and the **Light / Dark Theme Toggle**.
2. **Center Borderless Activity Feed:**
   - Top search bar (`Cmd+K` / `/`) without redundant top-right action or settings clutter.
   - Contextual **Active Window Inspector** at the top of the feed with inline pill actions (`Save Window`, `Sleep Window`, `Discard Inactive`) and live open tabs (`Switch`, `Discard`).
   - Borderless session sections with **sticky headers** (`position: sticky; top: 0`) that pin the session title/date alongside contextual pill actions (`Restore`, `Window`, `Export`, `Karakeep`, `Delete`) while scrolling through long tab lists.
   - Two-line tab rows (bold title on line 1, muted full URL on line 2, right-aligned timestamp and hover actions).
3. **Right-Rail Google Photos Scrobbler (`src/timeline/components/TimelineScrobbler.vue`):**
   - Full-height vertical track (`top: 42px` to `bottom: 24px`) with proportional session/date dots.
   - Inline labels (`Today`, `Yesterday`, `Nov 8`, `Oct`, `Sep`) positioned directly to the left of each dot on the track.
   - **Anti-Collision Spacing:** Enforces a minimum `4.2%` vertical separation threshold between visible text labels while keeping intermediate dots interactive on hover.
   - **Year Transition Markers:** Avoids repeating `'26` on every month; renders a single subtle year boundary label (e.g. `2025`) between December and January.
4. **Semantic Light & Dark Theme (`src/styles/theme.css` + `src/composables/useTheme.ts`):**
   - Shared CSS custom properties (`--bg-app`, `--bg-rail`, `--bg-sticky`, `--text-primary`, `--border-subtle`, `--accent`, etc.) synced across all extension surfaces via `chrome.storage.local` (`settings.theme`).
5. **Vector Iconography (`@lucide/vue`):**
   - Crisp 1.75px stroke SVG icons across `src/timeline/`, `src/popup/`, `src/sidepanel/`, and `src/options/` with zero raw emoji icons.
