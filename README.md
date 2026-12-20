# Tabist 🗂️

> High-performance, lightweight tab session manager with timeline scrollback, nightly sleep & fresh window, rich export formats, and self-hosted Karakeep sync.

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

1. **3-Zone Timeline Scrollback & Live Active Window Inspector**
   - **Better History-Inspired Layout:** Clean 3-zone workspace featuring a left navigation rail (with bottom-sticky Settings, Export, and Theme controls), a borderless center activity stream with sticky session headers, and a right-rail chronological scrobbler.
   - **Google Photos Right-Rail Scrobbler:** Full-height vertical timeline track with proportional date/month dots, anti-collision inline labels, single year-boundary markers (`2025`), and smooth click/drag scrubbing.
   - **Live Active Window Inspector:** Inspect currently open tabs directly at the top of the center feed with contextual pill buttons to **Save Window**, **Sleep Window**, or **Discard Inactive Tabs** (`chrome.tabs.discard`) to reclaim RAM without closing tabs.
   - **Light & Dark Mode + Lucide Icons:** Crisp `@lucide/vue` vector iconography and instant light/dark theme switching synced across Timeline, Side Panel, Popup, and Options.

2. **Native Chromium Extension Surface Areas**
   - **Companion Side Panel (`chrome.sidePanel`):** Dock Tabist alongside any webpage (`Alt+Shift+P`) to inspect live windows, switch/discard tabs, or restore saved sessions without leaving your active tab.
   - **Native Tab Groups (`chrome.tabGroups`):** Automatically captures and restores Chromium tab group titles and color badges (`blue`, `red`, `yellow`, `green`, `purple`, `cyan`, `orange`, etc.).
   - **Omnibox Address Bar Search (`t <query>`):** Type `t` + `Space` in the browser address bar to fuzzy-search and jump to any archived tab directly from the keyboard.
   - **Dedicated Options Page (`options_ui`):** Standalone native settings tab (`src/options/index.html`) including a **Tablerone JSON Importer** for one-click migration.

3. **Nightly Sleep & Fresh Window**
   - Automatically wakes at your chosen time (e.g. `03:00` AM) via native `chrome.alarms`.
   - Snapshots all open windows/tabs into dated sessions tagged `#nightly`.
   - Closes open tabs and resets your browser to a fresh window (`about:blank` or your start page), so you wake up to a clean workspace every morning.
   - Includes an instant manual **"Sleep Window"** action (`Alt+Shift+Z`).

4. **Rich Multi-Format Export (Synchronous & Reliable)**
   - Copy any session or tab set with one click:
     - **Markdown List** (`- [Title](url)`)
     - **Markdown Table** (`| Title | URL |`)
     - **Plain Text List** & **Plain Text Table**
     - **HTML List** (`<ul><li>`) & **HTML Table** (`<table>`)
     - **CSV Spreadsheet** & **JSON Data Backup**
   - Synchronous clipboard writes with automatic fallback to prevent user-activation lapse.

5. **Self-Hosted Karakeep (Hoarder) Integration**
   - Built-in REST client to sync session tabs directly to your private self-hosted Karakeep instance with tags and metadata.

6. **Daily Google Drive Backup**
   - Uploads all sessions (the same JSON as **Export**) once a day to a hidden app folder in your Google Drive (`drive.appdata` scope: only Tabist can see it) and keeps the newest N backups (default 3, set in Options).
   - Nothing is sent when the sessions have not changed since the last backup. A failed run (for example Google asks you to sign in again) shows in Options → Backup and as a toast on the Timeline.
   - Restore: download the file from Drive and use **Import Sessions Backup**.

7. **English & Japanese**
   - The UI, notifications, omnibox and store listing follow the browser's UI language (English or Japanese), with dates and counts formatted for that locale.

8. **External Raycast Companions**
   - Ready-to-use Raycast Script Commands in `scripts/raycast/` to grab active browser tabs and format them without opening the browser extension UI.

---

## 🛠️ Development & Building

Tabist uses `pnpm`, `Vite`, `Vue 3`, `TypeScript`, and `Biome`.

```bash
# Install dependencies
pnpm install

# Build extension into dist/ (builds in a temp dir, then syncs, so a
# browser that loaded dist/ unpacked keeps the extension loaded)
pnpm build

# Type check
pnpm typecheck

# Lint & format
pnpm lint
pnpm format

# Run Playwright end-to-end tests (first run: pnpm exec playwright install chromium)
pnpm test
pnpm test:headed

# Release (local, no CI): bump, commit, tag, then publish the store ZIP
git tag vX.Y.Z
scripts/release.sh --dry-run   # lint, typecheck, build release/tabist-vX.Y.Z.zip
scripts/release.sh             # same, then push the tag and create the GitHub Release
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

**If Tabist is gone after every browser restart**, the browser probably has a second, stale entry for the same `dist/` folder. That happens when `dist/` was loaded before the manifest pinned the ID with `key`: the old entry has the ID derived from the folder path, and at startup it clashes with the `key` ID ("Failed to load extension from: …/dist" in the log). Loading `dist/` by hand works until the next restart. To remove the stale entry:

1. Delete `key` from `dist/manifest.json` (`jq 'del(.key)'`), then **Load unpacked** `dist/`. It appears under the path-derived ID, not `fidnpfacechfaffcjjhndcchcakinfbe`. Remove it. This deletes only that old entry's data.
2. Run `pnpm build` (restores `key`) and **Load unpacked** `dist/` again. Your data is back under the pinned ID.

---

## ☁️ Setting up the Google Drive backup

Sign-in uses `chrome.identity.launchWebAuthFlow` (implicit flow), because `getAuthToken` does not work in Brave. The extension ID is pinned by the `key` in `public/manifest.json`, so the redirect URI stays the same for every build: `https://fidnpfacechfaffcjjhndcchcakinfbe.chromiumapp.org/`.

1. In Google Cloud, create an OAuth client of type **Web application** and add that redirect URI. Enable the **Google Drive API** for the project. There is no client secret to configure.
2. Put the client ID in `OAUTH_CLIENT_ID` in `src/backup/auth.ts` (a client ID is public). Forks that change the `key` get a different extension ID and need their own redirect URI.
3. In Options → Backup, turn on **Back up daily** and sign in. **Back up now** runs one immediately.

Access tokens last about an hour and there is no refresh token, so the daily run asks Google for a new one silently. If Google no longer allows that, the run is recorded as failed ("sign in again") until you press **Reconnect Google**. The private key that belongs to `key` is not in the repository.

---

## ⏪ Rollback to v0.2.x

v0.3.0 stores each session under its own key (`tabist:s:<id>` plus a `tabist:index`) instead of one big `tabist_sessions` array. It migrates once on first run and leaves the old array in place, untouched, as a backup. To go back to a v0.2.x build:

1. **Before downgrading**, open **Options → Backup & Portability → Export All Sessions (JSON)**.
2. Load the v0.2.x `dist/` folder as above.
3. Import the JSON file in v0.2.x's Options. The export format is the same in both versions, so this works in either direction.

Without the export, v0.2.x shows the frozen `tabist_sessions` backup: your sessions **as they were at migration time**, without anything saved or edited since. Alternatively, **Options → Backup & Portability → Developer → Write v0.2 Backup** overwrites that backup with your current sessions, so v0.2.x picks them up directly.

Upgrading to v0.3 or later again notices that v0.2.x changed the backup and merges it back in, session by session, keeping the copy with the newer `updatedAt`. Deletions are not carried over: a session deleted in v0.2.x is still in v0.3's storage, and one deleted in v0.3 but still in the v0.2 backup comes back. Nothing is lost, but you may need to delete those again.

---

## ⌨️ Default Keyboard Shortcuts

| Shortcut      | Action                                    |
| :------------ | :---------------------------------------- |
| `Alt+Shift+P` | Toggle Tabist companion side panel        |
| `Alt+Shift+S` | Save active window tabs as session        |
| `Alt+Shift+Z` | Sleep & archive window (leaves fresh tab) |
| `Alt+Shift+O` | Open or switch to Tabist Timeline tab     |

_(Note: `_execute_action` to open the popup can also be assigned in `chrome://extensions/shortcuts`)._

---

## 📜 License

Copyright (C) 2026 the Tabist authors

Tabist is free software: you can redistribute it and/or modify it under the terms of the GNU General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version (`GPL-3.0-or-later`). It is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See [`LICENSE`](LICENSE) for the full text. `pnpm build` ships a byte-identical copy, [`public/LICENSE.txt`](public/LICENSE.txt), as `dist/LICENSE.txt` so the built extension carries the licence too; keep the two files identical (`tests/license.spec.ts` checks this).

The built extension bundles third-party code (`vue` under MIT, `@lucide/vue` under ISC, `@url-sanitize/core` and `@url-sanitize/merged` under MIT) and URL rule data. Their licence texts are in [`public/THIRD_PARTY_LICENSES.txt`](public/THIRD_PARTY_LICENSES.txt), which `pnpm build` copies to `dist/THIRD_PARTY_LICENSES.txt`.

### URL rule data

Tab-row URL labels hide tracking parameters (`utm_*`, `fbclid`, `si`, …) and show the real target of redirect wrappers (`google.com/url?q=…`, `l.facebook.com`). The rules are bundled at build time, never fetched at runtime, and only change how a URL is displayed: stored URLs, exports and Karakeep pushes keep the original. They come from [`@url-sanitize/merged`](https://github.com/antonio-orionus/url-sanitize), which combines:

| Source                                                                     | Data licence  | Upstream                                                                                                                                       |
| -------------------------------------------------------------------------- | ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| ClearURLs Rules (`@url-sanitize/clearurls`)                                | LGPL-3.0-only | [ClearURLs/Rules](https://github.com/ClearURLs/Rules)                                                                                          |
| Brave Debouncer, query-filter and clean-URLs lists (`@url-sanitize/brave`) | MPL-2.0       | [brave/adblock-lists](https://github.com/brave/adblock-lists)                                                                                  |
| Firefox Query Stripping (`@url-sanitize/firefox`)                          | MPL-2.0       | [Mozilla Remote Settings `query-stripping`](https://firefox.settings.services.mozilla.com/v1/buckets/main/collections/query-stripping/records) |

The AdGuard URL Tracking list (`@url-sanitize/adguard`) is not included; see `docs/plans/2026-12-06-link-shortener-research.md` §5 for the measurements behind that.
