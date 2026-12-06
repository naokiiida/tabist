# IDEAS.md roadmap — final plan, 2026-12-06

Builds on `docs/plans/2026-12-06-component-refactor.md` (read its section 0 "Rules every branch follows" and
sections 4–6 for the contracts referenced here). The link-shortener decisions come from
`docs/plans/2026-12-06-link-shortener-research.md`, which supersedes any earlier URL research; do not redo it.

Each branch section lists: goal, design, **Owns** (exclusive files for that wave), storage, tests,
depends-on. A file not listed for a branch in a wave is read-only to that branch. Existing spec files are
owned **per `test()` block** where two branches must touch the same file.

Gate for every branch: `pnpm typecheck && pnpm lint && pnpm build && pnpm test`, plus `perf.spec` and bench
J6 (vs the R0 numbers) for branches that touch the feed, the card or the scrobbler, plus the committed visual
spec (re-record only the baselines your branch is meant to change, and say which in the PR).

## 0. Timeline and versions

| Step | Branches | Release | Depends on |
|---|---|---|---|
| Early track (parallel with refactor R1–R2) | `chore/license` → `feat/url-display` (U) | `v0.8.0` | refactor R-1 (`v0.7.0`), R0 (`v0.7.1`) |
| Refactor R1–R3 | see refactor doc | `v0.8.1` (patch) | R0 |
| **W1** | F1 commands-core · F2 real-shortcuts · F3 url-cleanse · F4 session-naming | `v0.9.0` | refactor merged; U (for F3) |
| W2 contracts | `feat/w2-contracts` (sequential, invisible) | — | W1 |
| **W2** | F5 action-menu · F6 open-windows · F8 copy-split · F9 url-middle-ellipsis | `v0.10.0` (new key `tabist:copy_format`) | W2 contracts |
| **W3** | F7 vim-keys · F10 scrobbler-granular · F11 search · F12 inline-edit; then F13 sleep-inline after F10 | `v0.11.0` (new key `tabist:keymap`) | W2 |
| **W4** | F14 leader-keymap | `v0.12.0` | F7 |

Every wave is a **minor** release (visible, and several add storage keys). Mention new keys in the release
commit body. No step migrates stored data; stored URLs are never rewritten.

---

## 1. Early track

### L `chore/license` — Tabist is GPL-3.0-or-later
The owner decided Tabist will be open source under **GPL-3.0-or-later**.
- Add root `LICENSE` with the verbatim GPL-3.0 text (from gnu.org).
- `package.json`: `"license": "GPL-3.0-or-later"`.
- Add `public/THIRD_PARTY_LICENSES.txt` (Vite copies `public/` into `dist/`): one section per bundled
  runtime dependency with its licence text — today `vue` (MIT) and `@lucide/vue` (ISC). Generate the list
  with `pnpm licenses list --prod` and check it again at every release that changes `dependencies`.
- `README.md`: a "License" section (GPL-3.0-or-later, "Copyright (C) 2026 the Tabist authors", pointer to
  `THIRD_PARTY_LICENSES.txt`, and the URL-rule data sources once U lands).
- Test: a tiny `tests/license.spec.ts` asserts that `dist/THIRD_PARTY_LICENSES.txt` exists after
  `pnpm build` and names every package in `dependencies`.
- **Owns:** `LICENSE`, `package.json` (`license` field only), `public/THIRD_PARTY_LICENSES.txt`, `README.md`,
  `tests/license.spec.ts`. No release of its own; ships in `v0.8.0`.

### U `feat/url-display` — link shortener rework (display layer)
Follows `docs/plans/2026-12-06-link-shortener-research.md` §1 and §5. Keep and fix our own engine in
`src/utils/url.ts`; no display-shortening library.
- **Engine fixes** (`fitPath` / `createUrlShortener`):
  1. One character budget across host, path and query (TruncateSmart-style). Host is always kept.
  2. Give-up order: per-site drops → non-identifying params → middle path segments → shorten identifying
     param values → leading path segments → final grapheme-safe hard cut.
  3. Emit `…` **only** where something was removed; never `/…/` for a single-segment path; never `…/…`.
  4. The fallback branch also respects the budget, so CSS never adds a second ellipsis.
  5. Grapheme-safe cuts with a module-level `Intl.Segmenter`; length invariant measured in graphemes.
  6. Per-site YouTube rule: drop `list=RD…` (radio mixes), keep real `PL…` playlists.
- **New exports** (existing `shortenUrl` signature unchanged, so every renderer is fixed without template edits):
  ```ts
  export function shortenUrlParts(url: string, title?: string, maxLength?: number): { head: string; tail: string }
  // shortenUrl(...) === head + tail; tail = identity (last segment / identifying params), used by F9
  export function maxLengthForWidth(px: number, avgCharPx?: number): number   // adopted in F9
  ```
- **Cleansing for display labels:** add `@url-sanitize/core` + `@url-sanitize/merged` (ClearURLs + Brave +
  Firefox catalogs) as runtime dependencies. Labels are built from the sanitised URL (`cleaned`) or the
  unwrapped target (`redirected`, e.g. `google.com/url?q=`). This replaces the hand-written tracking regex.
  Confirm the package API from its README/types before coding.
- **Memoise** label results in a bounded `Map` (clear above 5k entries) keyed by url+title+maxLength.
- **Bundle and memory:** record timeline/side-panel/SW chunk sizes (raw and gzip) from `pnpm build` before and
  after; run bench J6. If the SW imports `url.ts`, check its bundle too. Decide `@url-sanitize/adguard` (GPL)
  with the rule in open question 5 (section 8) and write the measured numbers and the decision into the research doc's §5.
- **Licences:** append LGPL-3.0 (ClearURLs data), MPL-2.0 (Brave, Firefox data), MIT (`@url-sanitize/core`),
  and GPL-3.0 (only if adguard is adopted) texts and rule-source attributions to
  `public/THIRD_PARTY_LICENSES.txt`; add rule sources to README.
- **Tests (`tests/url.spec.ts`):** the YouTube radio URL → exactly `youtube.com/watch?v=lcps6wyMj8E`; no label
  exceeds `maxLength` over a fixture of long real-world URLs at 20/32/48; a single-segment path never gets `…`;
  a `google.com/url?q=…` redirect is unwrapped for display; Japanese percent-encoded paths cut on grapheme
  boundaries; existing url.spec cases keep passing.
- **Visual:** labels change, so re-record the affected committed baselines (refactor branches rebase onto them).
- **Owns:** `src/utils/url.ts`, `tests/url.spec.ts`, `package.json` (dependencies), `pnpm-lock.yaml`,
  `public/THIRD_PARTY_LICENSES.txt`, `README.md`, the re-recorded visual baselines. Depends on L.

---

## 2. Wave 1 (`v0.9.0`)

### F1 `feat/commands-core` — command registry, key layers, contexts
Enables vim (F7), context menus (F5) and the key editor (F14). Hand-rolled (~150 lines); no dependency
(`tinykeys` cannot expose the pending prefix that which-key and the editor need).
- **Static vs runtime split.** `src/commands/meta.ts` (`COMMAND_META`, from the refactor) gains session/tab/
  selection ids. Runtime binding:
  ```ts
  // src/commands/types.ts
  export type CommandTarget =
    | { kind: 'session'; sessionId: string } | { kind: 'tab'; sessionId: string; tabId: number }
    | { kind: 'live-tab'; windowId: number; tabId: number } | { kind: 'selection' } | { kind: 'global' }
  export interface Command extends CommandMeta {
    when?(t: CommandTarget): boolean; checked?(t: CommandTarget): boolean; run(t: CommandTarget): void | Promise<void>
  }
  export type CommandFactory = (deps: CommandDeps) => readonly Command[]
  export interface CommandDeps { session: SessionCommands; selection: TabSelectionContext; feed: FeedMountContext; toast: ToastContext }
  // src/commands/index.ts — later waves append factories here (F7 owns it in W3)
  export const COMMAND_FACTORIES: readonly CommandFactory[]
  // src/commands/registry.ts
  export function createCommandRegistry(deps: CommandDeps): CommandRegistry  // { commands, run(id,t), itemsFor(t), keysFor(id) }
  // src/timeline/context/commands.ts
  export const COMMAND_REGISTRY: InjectionKey<CommandRegistry>
  ```
  App calls `createCommandRegistry` once and provides it. Every session-target `run` delegates to the
  `SessionCommands` instance, so a click, a key and a context-menu item share one implementation. Selection
  operations live on `TabSelectionContext`, not on `SessionCommands`.
- **Key layers** (`src/composables/useKeyLayer.ts`), no provider needed, works on any surface:
  ```ts
  export const KEY_LAYER = { MODAL: 400, MENU: 300, SELECTION: 200, FEED: 100, GLOBAL: 0 } as const
  export function useKeyLayer(priority: number, handler: (e: KeyboardEvent) => boolean | void,
                              opts?: { allowInInputs?: boolean }): void
  ```
  Module-level per-document stack; one `window` keydown listener attached when the first layer registers and
  removed after the last; registration removed in `onScopeDispose`. Highest priority first; returning `true`
  consumes the event (`preventDefault` + stop). Ignores `event.repeat`, `isComposing`, `keyCode === 229` (IME),
  and focus in `input`/`textarea`/`select`/`[contenteditable]` unless `allowInInputs`.
- **Keymap** (`src/commands/keymap.ts`, pure): grammar `$mod+k`, `g g`, `<leader> c r`; prefix trie with
  1000 ms timeout; `pending` state; `keysFor`, conflict detection, display formatting. `useKeymap(registry,
  bindings)` (`src/composables/useKeymap.ts`) installs a FEED layer resolving the target at keypress time
  from `document.activeElement.closest('[data-session-id],[data-tab-id],[data-live-tab-id]')` (attributes
  already added by the refactor).
- **V13 fix:** `ModalDialog` uses `useKeyLayer(KEY_LAYER.MODAL)` for Esc; DeduplicationModal's own window
  listener and App's handler are removed; App registers SELECTION (Esc clears selection) and GLOBAL (`$mod+k`
  focuses `#main-search-input`). One Esc closes the modal only.
- **SessionCard contract:** props `session`, `openedTabs`, `searchQuery`, `rowLimit`. `selectedTabIds` and all
  17 emits are removed; the card injects `SESSION_COMMANDS` and `TAB_SELECTION`. SessionFeed stops passing and
  listening to them.
- **D2 fix inside `useTabSelection`:** `isSelected(sourceId, tabId)` keys on the pair. Store selection as
  `Map<sourceId, ShallowRef<ReadonlySet<number>>>` so a card's `v-memo` (which calls `isSelected` inside it)
  tracks only its own source: one select re-renders one card (perf J5).
- **Owns:** `src/timeline/App.vue`, `src/timeline/components/shell/SessionFeed.vue`,
  `src/timeline/components/SessionCard.vue`, `src/timeline/components/DeduplicationModal.vue`,
  `src/ui/ModalDialog.vue`, `src/composables/{useTabSelection,useKeyLayer,useKeymap}.ts`, `src/commands/**`,
  `src/timeline/context/**`, `src/timeline/composables/useFeedMount.ts`, `tests/keymap.spec.ts`, the D2 block
  of `tests/safety-net.spec.ts`.
- **Storage:** none. **Tests:** Esc ordering (modal open + selection active); D2 (`test.fail` removed); one
  select re-renders one card (J5); an IME event with `isComposing` is ignored; `$mod+k` still focuses search.

### F2 `feat/real-shortcuts` — IDEAS (b): show the user's actual shortcuts
- `useCommandShortcuts()` (`src/composables/`): one `chrome.commands.getAll()` (no permission needed); returns
  `shortcutFor(name): string` (`""` when unassigned); refreshes on `visibilitychange`/`focus` only (no change
  event exists; the popup is recreated per open).
- `formatShortcut` becomes platform-aware: normalises `"Alt+Shift+P"` and Chrome's mac glyph strings to `⌥⇧P`
  on mac and `Alt+Shift+P` elsewhere. `KbdHint` gains platform detection (`navigator.userAgentData?.platform`
  with a `navigator.platform` fallback).
- Live data appears in: Popup badges (unassigned → a "Set shortcut" link to `chrome://extensions/shortcuts`,
  opened via `chrome.tabs.create`); side-panel tooltips; Options `ShortcutsSection` (every manifest command,
  "Not set" + link, note that the browser manages them); timeline `FeedEmptyState` `<kbd>`; `LiveWindowSection`
  Save/Sleep `data-tip`. Badges render once data is loaded (no manifest-default flash).
- Also: remove side-panel toast emoji; show the Globe fallback only on favicon error.
- **Owns:** `src/popup/**`, `src/sidepanel/**`, `src/options/sections/ShortcutsSection.vue`, `src/ui/KbdHint.vue`,
  `src/utils/shortcut.ts`, `src/composables/useCommandShortcuts.ts`, `src/timeline/components/shell/{FeedEmptyState,LiveWindowSection}.vue`,
  `tests/shortcuts.spec.ts`, the popup and options-shortcuts blocks of `tests/native-ui.spec.ts` (lines ~36, ~109).
- **Storage:** none. **Tests:** badge text equals `formatShortcut(getAll().find(...).shortcut)` evaluated in the
  page (replaces hardcoded `⌥⇧P`/`Alt`); `formatShortcut` unit cases for both input forms and both platforms;
  `toggle_side_panel` (unassigned) renders "Not set".

### F3 `feat/url-cleanse` — cleansing beyond display labels
Per the research doc §5; display labels were done in U.
- **Find Duplicates canonical key:** `utils/duplicates.ts` `normalizeUrl` first sanitises with
  `@url-sanitize/core` (+ merged catalog), then applies today's normalisation. Close/clean actions still act on
  the original URLs. Message strings unchanged.
- **Opt-in clean-on-copy/export:** new `Settings.cleanUrlsOnCopy: boolean` (default `false`) with a
  `SwitchRow` in Options "Backup & Portability". `src/utils/cleanPref.ts` exposes `getCleanOnCopy(): boolean`
  (synchronous, cached; primed at module evaluation in page contexts from `getSettings()` and kept current via
  `storage.onChanged`). `utils/export.ts` formatters take `opts?: { clean?: boolean }` defaulting to
  `getCleanOnCopy()`, so copy stays synchronous inside the user gesture and no caller changes.
- **Never rewrite stored URLs.** Karakeep push sends stored URLs unchanged (open question 6).
- **Owns:** `src/utils/{duplicates,export,cleanPref}.ts`, `src/types/session.ts` (new key + default),
  `src/options/sections/BackupSection.vue`, `tests/url-cleanse.spec.ts`.
- **Storage:** new settings key `cleanUrlsOnCopy` (minor). **Tests:** URLs differing only in tracking params
  share a duplicate key; `t=42s` survives; copy with the toggle off is byte-identical to today; with it on, `utm_*`
  are stripped from Markdown/CSV/JSON output; existing dedup counts unchanged.

### F4 `feat/session-naming` — better naming of session groups
- `src/utils/naming.ts`: `deriveSessionTitle(tabs, createdAt, { groups })`, priority: (1) a Chrome tab-group
  title covering ≥ 50% of tabs; (2) one tab → its title; (3) top 2 hosts + "+N" (e.g.
  "github.com, docs.google.com +3"); (4) time-of-day bucket ("Morning", "Evening"). `deriveWindowName` reuses it
  (consumed by F6).
- The service worker uses it for **new sessions only**, replacing `Window - <date> <time> (N tabs)`. Legacy
  titles are left unchanged, so the displayed title, search, side panel, omnibox, export and Karakeep always
  read the same stored string.
- Timeline groups: label `"📌 Pinned"` → `"Pinned"` (display already strips the emoji, and the scrobbler matches
  `kind` since the refactor); days 2–6 inside "This Week" become weekday labels.
- Remove toast emoji (`⚡`, `✓`) in `useWindowCommands` and `useSessionCommands`.
- **Owns:** `src/utils/{naming,sessions}.ts`, `src/background/service-worker.ts` (session-title code only),
  `src/timeline/composables/{useWindowCommands,useSessionCommands}.ts`, `tests/naming.spec.ts`, the side-panel
  search block of `tests/native-ui.spec.ts` (line ~88 asserts `.card-title` contains "Window"; update it to the
  derived title).
- **Storage:** none. **Tests:** naming unit cases; weekday labels; new-session title used for Karakeep; the
  pinned group is still found by `kind`.

---

## 3. Wave 2 (`v0.10.0`)

### W2 contracts `feat/w2-contracts` (sequential, invisible, merges before W2 forks)
1. **MenuSurface v2 API** (props accepted, current behaviour kept until F5 implements them):
   `anchor?: HTMLElement | null`, `at?: { x: number; y: number } | null`, `pressDrag?: boolean`.
2. **Mount points in App:** `<ActionMenuHost />` and `<KeyHints />`, both new empty no-prop components in
   `src/timeline/components/`, rendering nothing. F5 and F7 fill them without touching App.
3. **`useCopyPreference()`** (`src/composables/useCopyPreference.ts`): module singleton, preloads on first
   import, `{ last: Readonly<Ref<ExportFormat>>, counts, record(format) }`, storage key
   **`tabist:copy_format` = `{ last: ExportFormat, counts: Partial<Record<ExportFormat, number>> }`**, kept out
   of `tabist_settings` (that key triggers the SW settings listener and alarm reconfiguration).
4. **Preference backup:** `src/storage/preferences.ts` exports `PREFERENCE_KEYS = ['tabist:copy_format',
   'tabist:keymap'] as const`; the Drive backup includes them when `backupIncludeSettings` is on, and restore
   writes them back (edit `src/backup/run.ts` and the restore path in `src/backup/`).
5. **URL parts CSS:** `src/styles/url-parts.css` (`.url-head { min-width: 0; overflow: hidden; text-overflow:
   ellipsis }`, `.url-tail { flex-shrink: 0 }`), imported once by the timeline entry.

### F5 `feat/action-menu` — right-click actions and press-and-drag menus
- `MenuSurface` internals become native `popover="auto"` + CSS anchor positioning (`anchor` / `at`), light
  dismiss replacing the backdrop element (the `.menu-backdrop` test becomes an outside-click assertion), and
  `focusgroup="menu"` when supported (feature-detect; otherwise the existing roving code). Top layer escapes the
  `backdrop-filter` containing block (D4). No reka-ui.
- Press-and-drag (`pressDrag`): mouse only; select on `pointerup` after > 4 px movement or > 250 ms; a quick
  click keeps the menu open; no pointer capture; the menu never opens over its trigger.
- `ActionMenuHost.vue`: one `contextmenu` listener on `document`, filtered by
  `closest('[data-session-id],[data-tab-id],[data-live-tab-id]')`, plus Shift+F10 and the ContextMenu key.
  Items from `COMMAND_REGISTRY.itemsFor(target)` (`src/commands/menus.ts` groups/orders them),
  `menuitemradio` for colours. Shift + right-click falls through to the native menu. The ellipsis button stays.
- **Owns:** `src/ui/MenuSurface.vue`, `src/timeline/components/ActionMenuHost.vue`,
  `src/timeline/components/session/SessionActionsMenu.vue`, `src/commands/menus.ts`, `tests/menus.spec.ts`.
- **Tests:** right-click a row opens the menu with the tab target; Shift+F10; `mouse.down/move/up` selects an
  item; quick click keeps it open; Esc returns focus; after F8 merges, long-press on Copy opens at the pointer
  and drag-release selects a format (F5 merges after F8 and adds this test).

### F6 `feat/open-windows` — IDEAS (c): "Open Windows", all windows of the profile
- `useOpenWindows()`: `chrome.windows.getAll({ populate: true, windowTypes: ['normal'] })`; one `shallowRef`
  of slim tabs per window (identity kept per window); per-window `tabs.query({ windowId })` refetch debounced
  100 ms from the `windowId` that tab events carry; ignore `onUpdated` when `changeInfo` touches only
  undisplayed fields; `windows.onCreated/onRemoved`; `onFocusChanged` sets `focusedWindowId` only (ignores
  `WINDOW_ID_NONE`); no polling; incognito hidden.
- **Live sources:**
  ```ts
  export interface LiveTabSource { id: `window:${number}`; windowId: number
    tabs: Readonly<ShallowRef<readonly SlimTab[]>>; refresh(): Promise<void> }
  ```
  `useTabSelection` and `useBatchActions` look sources up by id (`isLiveSource(id)` replaces
  `ACTIVE_SESSION_ID`); batch close/move/copy work per window.
- **UI:** nav item and view title "Open Windows" with a total-tab badge (internal filter key stays `'active'`;
  not persisted). One `LiveWindowSection` per window: host first and expanded, headed "This window"; others
  collapsed (rows `v-if`'d), headed by `deriveWindowName` + tab count, focused one marked. Every section keeps
  `.active-window-section`, adds `.is-host`; `data-window-id` already exists. Save/Sleep/Discard pass `windowId`
  (the SW already supports it). Dedup input renamed `openTabs`, with per-window `sourceTitle`. Live rows render
  `shortenUrlParts` into `.url-head`/`.url-tail`.
- **Owns:** `src/timeline/App.vue`, `src/timeline/components/shell/{ViewNav,LiveWindowSection}.vue`,
  `src/composables/{useOpenWindows,useActiveWindow,useTabSelection,useBatchActions}.ts`,
  `src/timeline/composables/useWindowCommands.ts`, `src/timeline/components/DeduplicationModal.vue`,
  `src/utils/duplicates.ts`, `tests/active-window.spec.ts`, `tests/open-windows.spec.ts`, the live-window
  heading block of `tests/native-ui.spec.ts` (~138, heading becomes "This window").
- **Storage:** none. **Tests:** second window via `chrome.windows.create` → its section, collapse, save with that
  `windowId`; batch-delete selected live tabs from a second window; the no-polling spy wraps `tabs.query` and
  `windows.getAll`; dedup across windows.

### F8 `feat/copy-split` — "Copy As" runs the default
- `src/timeline/components/SplitButton.vue` (timeline-only until a second surface needs it). Primary
  `.btn-copy-primary` shows "Copy" + a format chip (e.g. "MD list") and copies with the **last-used** format
  (default `markdown-list`); holding > 300 ms opens the menu with `at` = pointer and `pressDrag`. The chevron keeps
  `.btn-icon.btn-copy-as` with visually hidden text "Copy as" (`tabist.spec:41` still opens the menu). Chrome's
  menu guidance: one control must not both run a command and open a menu.
- `writeText` runs synchronously in the click with no prior `await`; `useCopyPreference().record()` afterwards,
  not awaited. Counts only order the menu.
- `ExportMenu.vue` becomes the per-card split control (path kept; still owns `.export-toast`); the batch bar uses
  `SplitButton` and shares the preference.
- **Owns:** `src/timeline/components/{SplitButton,ExportMenu}.vue`, `src/timeline/components/shell/BatchActionBar.vue`,
  `tests/copy-split.spec.ts`.
- **Storage:** uses `tabist:copy_format` (introduced by W2 contracts). **Tests:** copy, reload, primary click copies
  the remembered format (clipboard assertion); chevron opens the menu; batch bar shares the preference.

### F9 `feat/url-middle-ellipsis`
- Two spans per `.tab-url`: `.url-head` gives up width first, `.url-tail` keeps identity. `highlightParts` runs
  on the full string and is split at `head.length`; `v-memo` part reuse kept.
- Width-derived budget: `src/composables/useUrlBudget.ts` — one `ResizeObserver` on the feed column, returning
  `maxChars` = `maxLengthForWidth(width)` quantised to steps of 8 so re-renders are rare; the value enters the
  rows' memo key.
- **Owns:** `src/timeline/components/SessionCard.vue`, `src/utils/rows.ts`,
  `src/timeline/composables/useSessionRows.ts`, `src/composables/useUrlBudget.ts`, `tests/url-ellipsis.spec.ts`.
- **Tests:** in a narrow timeline (e.g. 640 px viewport), `.url-tail` has `scrollWidth <= clientWidth` and shows
  the identity (e.g. `482` for an issue URL); J1/J6 within budget.

**W2 merge order:** F9 → F8 → F5 → F6.

---

## 4. Wave 3 (`v0.11.0`)

### F7 `feat/vim-keys`
- Defaults (in `src/commands/nav.ts`, appended to `COMMAND_FACTORIES`): `j`/`k` rows, `J`/`K` sessions,
  `gg`/`G`, `h`/`l` collapse/expand; `/` search (`$mod+k` stays); `o`/Enter, `O`/Shift+Enter; `x` select, `s`
  star, `p` pin, `r` rename, `t` tag, `c 1-9` colour, `y` copy (default format via `useCopyPreference`), `Y` copy
  menu, `dd` delete with undo, `u` undo, `.` actions menu (F5's host), `?` cheat sheet (`KeyHints`).
- Cursor = real DOM focus on `a.tab-title` with `scrollIntoView({ block: 'nearest' })`; no reactive per-row
  state, `v-memo` untouched; past the last mounted row → `FEED_MOUNT.ensureMounted`; flows across cards and into
  each open window's section.
- WCAG 2.1.4: single-key shortcuts can be turned off — "Vim keys" switch in a new Options `KeyboardSection`.
- **Owns:** `src/commands/{nav,index}.ts`, `src/timeline/components/KeyHints.vue`,
  `src/options/sections/KeyboardSection.vue`, `src/options/sections.ts`, `src/composables/useKeymapPrefs.ts`,
  `tests/vim.spec.ts`.
- **Storage:** new key **`tabist:keymap` = `{ v: 1, vim: boolean }`** (backed up via `PREFERENCE_KEYS`).
- **Tests:** `j` moves `activeElement`; `gg`/`G`; `dd` then undo; toggle disables letters; keys ignored while typing.

### F10 `feat/scrobbler-granular` — IDEAS (a): Google-Photos-style scrubbing
- Pure `src/utils/timelineIndex.ts`: one anchor per local day plus Pinned. Mounted cards: `y` from one rAF read
  over `.card-slot[data-day]`; unmounted: estimated with `layout.ts` (52 + 30 per row). Sorted `Float64Array`,
  binary search both ways. Rebuilt on groups / `FEED_MOUNT.limit` / resize — never on scroll.
- Rendering: day ticks as one `<svg><path>`; labels placed greedily in pixels (14 px gap) by priority
  Pinned/Today/Yesterday > year > month > Monday > day; bubble "Tue, Nov 10 · 3 sessions · 41 tabs" moved by
  `transform`; thumb via `animation-timeline: scroll(root)` (no JS per scroll); `aria-valuenow`/`aria-valuetext`
  on `scrollend` (replaces the 2 s timer).
- Input: pointer events with `setPointerCapture`, one `scrollTo` per frame; jumping to an unmounted day awaits
  `ensureMounted`; keyboard ↑/↓ day, PgUp/PgDn month, Home/End.
- **Owns:** `src/timeline/components/TimelineScrobbler.vue`, `src/timeline/components/scrobbler/**`,
  `src/timeline/composables/{useDocumentScroll,useAnchorOffsets,useScrubGesture}.ts`,
  `src/utils/{timelineIndex,scrubIndex}.ts`, `src/timeline/components/shell/SessionFeed.vue` (`data-day`),
  `tests/scrobbler.spec.ts`, the J4 block of `tests/perf/bench.spec.ts`.
- **Tests:** rewrite scrobbler.spec to assert `[data-anchor]` days, bubble text at a pointer position and
  `aria-valuenow` (instead of 3 `.rail-marker` and `top: 100%`); anchor accuracy on the STRESS fixture during
  progressive mount; keep `.scrobbler-track` (or update J4 in the same PR); J4 janky frames ≤ baseline.

### F11 `feat/search` — search on par with the omnibox
- `@leeoniya/ufuzzy` (~4 KB gz, no deps) — third runtime dependency (open question 1); add its licence to
  `THIRD_PARTY_LICENSES.txt`. Verify the current version before adding.
- `src/utils/search.ts` (pure; SW-importable): one search string per unique canonical URL (sanitised key from
  F3), replacing the two existing caches; `parseQuery`: `site:`, `tag:`/`#tag`, `before:`/`after:`/`on:`,
  `is:pinned|starred|nightly`, `in:open`, `-word`, `"phrase"` — operators fill the date chip and tag state;
  `rank`: text score (title word-start > host > path > fuzzy) × (1 + frecency from `createdAt` buckets, log of
  sessions containing the URL, star/pin boost); rank only the top slice above 1k candidates.
- Index tab: chronological hide/show stays; "Top matches" combobox (~8 rows) under `#main-search-input`:
  ↑/↓/Enter opens, `$mod`+Enter reveals in the timeline (`ensureMounted`); per-term highlight from uFuzzy ranges.
  SessionCard keeps `searchQuery`; rows derive a module-memoised `getMatcher(query)`.
- Side panel and omnibox share the functions; the SW keeps a rebuildable module cache cleared on
  `storage.onChanged` (disposable cache, not state — call this out in review per AGENTS.md §3.1).
- **Owns:** `src/utils/search.ts`, `package.json`, `pnpm-lock.yaml`, `public/THIRD_PARTY_LICENSES.txt`,
  `src/timeline/components/shell/{SearchBar,DateFilterPopover}.vue`, `src/timeline/composables/useTimelineFilters.ts`,
  `src/timeline/composables/useSessionRows.ts`, `src/utils/rows.ts`, `src/sidepanel/**`,
  `src/background/service-worker.ts` (omnibox section), `tests/search.spec.ts`.
- **Tests:** parser units; out-of-order terms match; `site:github.com tag:work` sets chip and tag; omnibox
  returns ranked results (SW evaluate); J3 keystroke ≤ 50 ms × SLACK at STRESS; heap via J6.

### F12 `feat/inline-edit` — one-gesture tag and colour editing
- Header colour dot always present (empty ring on hover when unset); click → swatch `menuitemradio` menu on
  `MenuSurface`, or press-drag-release onto a swatch. Swatches switch to `var(--group-*)` (V7: light theme changes;
  re-record those baselines).
- Ghost "+ tag" pill on hover → `InlineTextInput` with an autocomplete listbox fed by `TAG_INDEX` (inject).
- Keyboard comes from F7 (`t`, `c 1-9`) and F14 (`<leader> c`, `<leader> t`). The ellipsis menu keeps every item;
  nothing new is visible at rest.
- Optional: drag a tag from the rail onto a card.
- **Owns:** `src/timeline/components/SessionCard.vue`, `src/timeline/components/session/{ColorSwatchPicker,InlineTextInput,TagAutocomplete}.vue`,
  `src/timeline/components/shell/TagNav.vue` (optional drag only), `tests/inline-edit.spec.ts`.
- **Tests:** dot click picks a colour; press-drag-release picks a colour; ghost pill adds a tag with autocomplete;
  nothing new visible at rest (visual spec).

### F13 `feat/sleep-inline` — edit the nightly schedule where it matters (merges after F10)
- Time chip ("03:00" / "Off") on the **Nightly Sleep** rail item; in the nightly empty state (replaces "Set the
  time in Settings"); in the **Last Night** group header. All open one `SleepSchedulePopover`.
- Popover content: `SleepScheduleFields` moved from `src/options/components/` to `src/ui/SleepScheduleFields.vue`
  (chrome-free `v-model` atom using `SwitchRow`), plus "Next sleep in 7h 12m" from
  `chrome.alarms.get(DAILY_SLEEP_ALARM)`.
- Writes: the popover (mounted with `v-if`) calls `createSettingsStore()` in its own scope and
  `commit('scheduledSleepEnabled', 'scheduledSleepTime', ...)`. The SW reschedules from `onChanged` (R0 fix); the
  page never schedules.
- **Owns:** `src/ui/SleepScheduleFields.vue`, `src/options/components/SleepScheduleFields.vue` (delete),
  `src/options/sections/SleepSection.vue`, `src/timeline/components/SleepSchedulePopover.vue`,
  `src/timeline/components/shell/{ViewNav,FeedEmptyState}.vue`, `src/timeline/components/shell/SessionFeed.vue`
  (after F10 merges: the Last Night header slot only), `tests/sleep-inline.spec.ts`.
- **Storage:** existing keys. **Tests:** changing the time in the popover updates `scheduledTime` without a
  restart; the chip reflects Options edits live.

**W3 merge order:** F12 → F7 → F11 → F10 → F13.

---

## 5. Wave 4 (`v0.12.0`)

### F14 `feat/leader-keymap`
- Leader default **Space**, active only when focus is not on a button or input (j/k focus anchors, so Space is
  free there). Which-key popover (in `KeyHints`) after 400 ms of pending prefix.
- Options `KeymapEditor`: every command with its keys, record, conflict warning, per-row reset, vim toggle, leader
  choice; browser commands link to `chrome://extensions/shortcuts`.
- **Storage:** `tabist:keymap` grows to `{ v: 1, vim, leader, overrides: Record<id, string[] | null> }`
  (differences only; additive within v1; still minor).
- **Owns:** `src/options/sections/KeyboardSection.vue`, `src/options/components/KeymapEditor.vue`,
  `src/timeline/components/KeyHints.vue`, `src/composables/useKeymapPrefs.ts`, `src/commands/keymap.ts`,
  `tests/leader.spec.ts`.
- **Tests:** rebind survives reload; conflict warning; leader sequence; which-key appears only after the delay.

---

## 6. Ownership of contested files

| File | Early | W1 | W2 | W3 | W4 |
|---|---|---|---|---|---|
| `src/timeline/App.vue` | — | F1 | contracts → F6 | — | — |
| `shell/SessionFeed.vue` | — | F1 | — | F10, then F13 | — |
| `SessionCard.vue` | — | F1 | F9 | F12 | — |
| `ExportMenu.vue` | — | — | F8 | — | — |
| `shell/LiveWindowSection.vue` | — | F2 | F6 | — | — |
| `shell/ViewNav.vue`, `FeedEmptyState.vue` | — | F2 (FeedEmptyState) | F6 (ViewNav) | F13 (both) | — |
| `DeduplicationModal.vue` | — | F1 | F6 | — | — |
| `src/utils/duplicates.ts` | — | F3 | F6 | — | — |
| `src/utils/url.ts` | U | — | — | — | — |
| `src/utils/rows.ts`, `useSessionRows.ts` | — | — | F9 | F11 | — |
| `src/ui/MenuSurface.vue` | — | — | contracts → F5 | — | — |
| `src/ui/ModalDialog.vue` | — | F1 | — | — | — |
| `useTabSelection.ts` | — | F1 | F6 | — | — |
| `src/sidepanel/**` | — | F2 | — | F11 | — |
| `service-worker.ts` | — | F4 (titles) | — | F11 (omnibox) | — |
| `package.json` / lockfile / `THIRD_PARTY_LICENSES.txt` | L, U | — | — | F11 | — |
| `src/options/sections.ts` | — | — | — | F7 | — |
| `options/sections/KeyboardSection.vue` | — | — | — | F7 | F14 |
| `src/commands/**` | — | F1 | F5 (`menus.ts`) | F7 (`nav.ts`, `index.ts`) | F14 (`keymap.ts`) |
| `tests/native-ui.spec.ts` | — | F2 (popup, options blocks), F4 (side-panel block) | F6 (live heading block) | — | — |

Merge order inside a wave: smallest blast radius first, feed-touching branches last (orders given per wave).

---

## 7. Critique log (roadmap)

| Critique | Decision |
|---|---|
| Registry ownership / three action abstractions | **Accepted** → `COMMAND_META` (static) + `createCommandRegistry(deps)` provided by App; session `run` delegates to `SessionCommands`. |
| Key-layer contract | **Accepted** → `useKeyLayer` module stack (F1). |
| `useSettings` in the timeline | **Accepted** → F13 uses `createSettingsStore()` in the popover scope. |
| F1 prop wording | **Accepted** → `session`, `openedTabs`, `searchQuery`, `rowLimit`. |
| SplitButton / `src/components/` placement | **Accepted** → `timeline/components/SplitButton.vue`; `src/ui/SleepScheduleFields.vue`. |
| F1 vs F2 on LiveWindowSection | **Accepted** → `data-*` added in the refactor; selection signature frozen (I8). |
| W2 interdependencies | **Accepted** → `feat/w2-contracts`; F7 moved to W3; F6 reuses U's `shortenUrlParts` + shared CSS instead of duplicating F9. |
| F6 misses `useBatchActions` | **Accepted** → owned by F6 with `LiveTabSource`. |
| Gate fallback breaks ownership | **Accepted** → header inline from the start; copy control stays a separate file (`ExportMenu.vue`) so F8 never edits SessionCard; SessionCard serialised F1 → F9 → F12. |
| F4 test gap and title inconsistency | **Accepted** → native-ui:88 block owned by F4; derived names for new sessions only. |
| F7 backup / preference keys | **Accepted** → `PREFERENCE_KEYS` + backup edit in W2 contracts. |
| F12 tag counts; F10 `.scrobbler-track` | **Accepted** → `TAG_INDEX` from the refactor; J4 block owned by F10. |
| Ship cheap items before the refactor | **Partly accepted** → URL display fix (U) + licence (L) run in parallel with the refactor. **Rejected** for F2 (collides with refactor D/E files and needs `KbdHint`) and F13 (needs the settings store and SessionFeed). |
| Draft's own URL research (hand-rolled cleaner, vendored lists, no library) | **Superseded** by the research doc → `@url-sanitize/core` + `merged`; display engine kept and fixed. |

## 8. Open questions (defaults apply if unanswered)

1. **uFuzzy** as a runtime dependency for search (F11)? **Default: adopt.** Alternative: a ~150-line matcher
   without exclusions, phrases or match ranges.
2. **"Better naming of session groups"** = session titles and timeline group labels? **Default: both**, new
   sessions only for titles (no rename of legacy titles; a later opt-in "rename auto-named sessions" action is
   possible).
3. **Vim keys on by default; leader key.** **Default: vim on** (with the Options toggle) and **leader Space**
   (`,` is the alternative).
4. **Copy-As primary format.** **Default: last-used** (the chip names it; counts only order the menu).
5. **`@url-sanitize/adguard`.** **Default: adopt only if it adds ≤ 30 KB gzip to the timeline chunk and ≤ 1 MB to
   J6 heap**; otherwise skip and record the numbers in the research doc.
6. **Clean-on-copy default and scope.** **Default: off (opt-in), applies to copy/export only; Karakeep push and
   Drive backups always use stored URLs.**
7. **Third-party licence file.** **Default: maintained by hand, checked with `pnpm licenses list --prod` at each
   release that changes `dependencies`** (no new build plugin).
