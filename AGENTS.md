# Project Guidelines: Tabist

## 1. Project Overview & Architecture

Tabist is an ultra-performant, lightweight tab session manager built as a Chromium Manifest V3 extension. It was designed from scratch to replace bloated extensions like Tablerone (which consume 300–400 MB of RAM and constant CPU) with a lean, event-driven architecture consuming **< 20 MB** memory and **0% idle CPU**.

### Core Capabilities:

- **3-Zone Timeline Scrollback (Index Tab):** Better History-inspired 3-zone layout (left navigation rail with bottom-sticky Settings/Export/Theme, center borderless feed with Live Active Window Inspector and sticky session headers, and right-rail Google Photos chronological scrobbler with anti-collision inline labels).
- **Native Chromium Surface Integration:** Built-in Companion Side Panel (`chrome.sidePanel`), Native Tab Groups (`chrome.tabGroups`), Native Memory Discarding (`chrome.tabs.discard`), Omnibox keyword search (`t`), and Dedicated Options Page (`options_ui`).
- **Nightly Sleep & Fresh Window:** `chrome.alarms`-driven scheduled routine (e.g. 03:00 AM) that snapshots open window tabs into a dated session and resets the browser to a clean window so you start fresh every morning.
- **Instant "Sleep Window" Action:** One-click / shortcut (`Alt+Shift+Z`) to archive the active window immediately and open a clean tab.
- **Rich Multi-format Export:** Instant synchronous clipboard copy as Markdown list, Markdown table, Plain text list, Plain text table, HTML list, HTML table, CSV, and JSON.
- **Self-Hosted Karakeep (Hoarder) Sync:** Built-in REST integration to sync sessions directly to a self-hosted Karakeep instance.
- **Raycast Companion Scripts:** External AppleScript commands located in `scripts/raycast/`.

### UI & Design System Conventions:

- **Strings (i18n):** No hard-coded user-visible English in components. Add the text to `src/i18n/messages/en/<surface>.ts` and its Japanese to `src/i18n/messages/ja/<surface>.ts` (typed, so a missing key fails `pnpm typecheck`), then use `t()` / `tn()` (plurals: `<base>_one` / `<base>_other`) / `tFormat()` from `src/i18n`. Look labels up once (module constants), never per row per render. Write a literal `$` as `$$`, and never put two substitutions side by side (`$1$2` makes Chrome reject the whole locale). Dates and numbers use `Intl` with `uiLocale()`. Follow `src/i18n/GLOSSARY.md` for Japanese terms. Playwright runs Chromium in en-US; `TABIST_LANG=ja` switches it (macOS ignores `--lang`, see `tests/chromium-lang.sh`).

- **Icons:** Strictly use `@lucide/vue` SVG components (`:size="14"` or `:size="16"`, `:stroke-width="1.75"`). Do not use raw emoji characters in UI templates.
- **Theming:** Tokens (colours, type, radii, spacing, shadows) are defined once in `src/theme/themes.ts` and generated into CSS; see `docs/DESIGN.md` (generated, `pnpm design-doc`) for the token list and rules. Use `var(--token)` only: `pnpm lint` fails on hex/`rgb()`/`hsl()` colours or px font sizes outside `src/theme/`. Each surface root calls `initTheme()` (`src/composables/useTheme.ts`) once; components that read or change the theme use `useThemeState()`.

---

## 2. Tooling & Package Management

- **Package Manager:** Strictly `pnpm` (version `12.x`). Do not use `npm` or `yarn`.
- **Linter & Formatter:** Biome (pinned as an exact devDependency so `pnpm lint` never depends on a global install; configured via `biome.json`, whose `$schema` points at the installed package).
  - `pnpm lint`: Fast check (`biome check .`).
  - `pnpm format`: Auto-fix and format (`biome check --write .`).
- **Build System:** Vite, via `scripts/build.sh` (`pnpm build`): it builds into a temp dir and rsyncs into `dist/`, so a browser that loaded `dist/` unpacked never sees it empty. Do not point `vite build` at `dist/` directly.
  - Options API support is compiled out (`vue({ features: { optionsAPI: false } })` in `vite.config.ts`): every SFC must use `<script setup lang="ts">`, and Vue dependencies must not rely on the Options API (`data`, `methods`, `computed`/`watch` options, lifecycle options, mixins). Such code still builds but silently stops working in the extension.
- **Type Checking:** `pnpm typecheck` runs TypeScript 7's native `tsc --noEmit` over the `.ts` files, then `vue-tsc --noEmit` over everything including `.vue` SFCs.
  - TS7 has no JS API yet, so `typescript` is aliased to `@typescript/typescript6` (the API that `vue-tsc` and editors load) while `@typescript/native` (`typescript@7`) provides the `tsc` binary. Do not replace the alias with plain `typescript@7` until `vue-tsc` supports it.
- **Tests:** Playwright for Chromium Manifest V3 testing (`pnpm test`, `pnpm test:headed`).
  - Single worker to prevent Chrome profile collision.

### Versioning (SemVer, ZeroVer while `0.x`)

- The version lives in **two files that must always match**: `package.json` (`version`) and `public/manifest.json` (`version`). Vite copies the manifest into `dist/`, so never edit `dist/manifest.json`.
- While the major is `0`, follow ZeroVer: bump **minor** (`0.1.0` → `0.2.0`) for new features, UI changes, storage-format changes or anything users notice; bump **patch** (`0.2.0` → `0.2.1`) for fixes, perf and refactors with no visible change. `1.0.0` is reserved for the first public store release.
  - A storage-format change is **minor** even when the previous release can still read the result. That covers new or renamed keys, a `tabist:schema` version bump, and a migration that rewrites stored sessions (e.g. v0.4.0 stripping `data:` favicons, which v0.3.0 can still read). A patch never migrates stored data.
  - Before releasing a storage change, check that the previous release can still read the migrated data. If it cannot (as with v0.2.x after v0.3.0), document the rollback steps in the README.
- Use plain `MAJOR.MINOR.PATCH` only: Chrome rejects pre-release/build suffixes (`-beta`, `+sha`) in `manifest.json`. Use `version_name` in the manifest if a human-readable label is ever needed.
- Bump on `main` after merging a release's branches, in its own commit (`chore(release): vX.Y.Z`), then tag it `vX.Y.Z`. Tags stay local unless asked to push.
- Releases are built and published locally with `scripts/release.sh` (lint, typecheck, `scripts/package-store.sh`, push the tag, `gh release create`); there is no GitHub Actions workflow. Run it only when asked to publish. `--store` also uploads the ZIP to the Chrome Web Store and submits it for review (`scripts/cws-publish.sh`, API v2; credentials in the macOS Keychain, setup in that script's header); `--store-only` retries just that step.
- Mention storage migrations (key renames such as `tabist_opened_urls` → `tabist_opened_tabs`, or `tabist:schema` version bumps) in the release commit body.

---

## 3. Chromium Manifest V3 Rules (Critical)

1. **Service Worker Lifetime:**
   - Ephemeral: Do not store state in memory variables. Persist in `chrome.storage.local`.
   - Never reference `document` or `window` in `src/background/service-worker.ts`.
2. **`chrome.runtime.onMessage` Listeners:**
   - Handlers must be regular synchronous functions.
   - Return `true` **only** when an asynchronous response will be delivered via `sendResponse`.
   - Never pass an `async` arrow function directly to `addListener()`.
3. **Window Management:**
   - `chrome.windows.query()` does NOT exist. Always use `getAll`, `getLastFocused`, or `getCurrent`.
4. **Clipboard Security:**
   - Uses `clipboardWrite` permission and immediate synchronous user-gesture handling to prevent transient activation expiry.
