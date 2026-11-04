# Tabist 🗂️

> High-performance, lightweight tab session manager with timeline scrollback, daily scheduled sleep & fresh window, rich export formats, and self-hosted Karakeep sync.

---

## ⚡ Why Tabist? (vs Tablerone)

Tablerone bogs down browser performance because it behaves like a full-blown SPA inside the browser with constant tab event listeners, heavy IndexedDB database writes, and screenshot scraping.

| Metric                    | Tablerone                 | Tabist                                           |
| :------------------------ | :------------------------ | :----------------------------------------------- |
| **Idle Memory Footprint** | ~320 – 370 MB             | **< 20 MB** (95% reduction)                      |
| **Idle CPU Usage**        | 0.5% – 1.0% continuously  | **0.0%** (zero background polling)               |
| **Service Worker**        | Kept alive with polling   | **Pure MV3 ephemeral worker** (sleeps when idle) |
| **Favicon Engine**        | Heavy base64 scrape/cache | **Native `_favicon` cache** (zero extra memory)  |
| **Daily Sleep Routine**   | Heavy background loop     | **`chrome.alarms` native scheduler**             |

---

## 🚀 Key Features

1. **Timeline Scrollback (Index Tab)**
   - Chronological stream of browsing sessions (Today, Yesterday, This Week, Earlier).
   - Designed to be pinned or kept open as your index tab (`chrome-extension://<id>/src/timeline/index.html`).
   - Fast full-text search across titles, URLs, and tags.
   - Tag management (`#work`, `#research`, `#reading`) with instant filtering.

2. **Daily Scheduled Sleep & Fresh Window**
   - Automatically wakes at your chosen time (e.g. `03:00` AM) via native `chrome.alarms`.
   - Snapshots all open windows/tabs into dated sessions tagged `#nightly`.
   - Closes open tabs and resets your browser to a fresh window (`about:blank` or your start page), so you wake up to a clean workspace every morning.
   - Includes an instant manual **"Sleep Window"** action (`Alt+Shift+Z`).

3. **Rich Multi-Format Export (Synchronous & Reliable)**
   - Copy any session or tab set with one click:
     - 📝 **Markdown List** (`- [Title](url)`)
     - 📊 **Markdown Table** (`| Title | URL |`)
     - 📄 **Plain Text List**
     - 📋 **Plain Text Table**
     - 🌐 **HTML List** (`<ul><li>`)
     - 📑 **HTML Table** (`<table>`)
     - 📈 **CSV Spreadsheet**
     - 💾 **JSON Data Backup**
   - Synchronous clipboard writes with automatic fallback to prevent user-activation lapse.

4. **Self-Hosted Karakeep (Hoarder) Integration**
   - Built-in REST client to sync session tabs directly to your private self-hosted Karakeep instance with tags and metadata.

5. **External Raycast Companions**
   - Ready-to-use Raycast Script Commands in `scripts/raycast/` to grab active browser tabs and format them without opening the browser extension UI.

---

## 🛠️ Development & Building

Tabist uses `pnpm`, `Vite`, `Vue 3`, `TypeScript`, and `Biome`.

```bash
# Install dependencies
pnpm install

# Build extension into dist/
pnpm build

# Type check
pnpm typecheck

# Lint & format
pnpm lint
pnpm format

# Run Playwright end-to-end tests
pnpm test
pnpm test:headed
```

---

## 📦 How to Load in Brave / Chrome

1. Build the extension:

   ```bash
   pnpm build
   ```
2. In Brave or Chrome, navigate to `chrome://extensions`.
3. Enable **Developer mode** (toggle in top right).
4. Click **Load unpacked** and select the `/Users/naokiiida/Documents/1_personal/tabist/dist` folder.
5. Click the extension icon in your toolbar, or open the Timeline tab:

   ```
   chrome-extension://<EXTENSION_ID>/src/timeline/index.html
   ```
6. Pin the Timeline tab to use it as your permanent index tab!

---

## ⌨️ Default Keyboard Shortcuts

| Shortcut      | Action                                    |
| :------------ | :---------------------------------------- |
| `Alt+Shift+P` | Toggle Tabist companion side panel        |
| `Alt+Shift+S` | Save active window tabs as session        |
| `Alt+Shift+Z` | Sleep & archive window (leaves fresh tab) |
| `Alt+Shift+O` | Open or switch to Tabist Timeline tab     |

_(Note: `_execute_action` to open the popup can also be assigned in `chrome://extensions/shortcuts`)._
