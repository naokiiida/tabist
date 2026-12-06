# Component refactor (behaviour-preserving) — final plan, 2026-12-06

Companion document: `docs/plans/2026-12-06-ideas-roadmap.md` (features built on top of this refactor,
plus the early URL/licence track that runs in parallel with it).

This file is written for an implementer agent with no other context. Read sections 0–3 before starting
any branch, then the section for your branch, then sections 6–8. Claims marked **(verified)** were checked
against `main` at `8206d24`.

---

## 0. Rules every branch follows

- **Package manager** `pnpm` only. Gate for every branch:
  `pnpm typecheck && pnpm lint && pnpm build && pnpm test` (plus perf/visual where stated).
- **Vue rules** (from `.claude/skills/vue-best-practices/` — read `SKILL.md` and `references/{reactivity,sfc,component-data-flow,composables}.md`):
  `<script setup lang="ts">`; props down / events up; typed `defineProps`/`defineEmits`/`defineModel`;
  `provide`/`inject` only through typed `InjectionKey`s in `src/timeline/context/*`; composables clean up
  in `onScopeDispose`; `shallowRef` for large arrays; no component per hot list row.
- **MV3 rules** (AGENTS.md §3): no state in service-worker memory; `onMessage` listeners synchronous;
  no `chrome.windows.query`.
- **Icons** only `@lucide/vue` (`:size` 14/16, `:stroke-width="1.75"`). **No hex colours** — CSS custom
  properties from `src/styles/theme.css`.
- **No visible change** (pixels, copy, DOM classes/ids, focus order, timing of perf marks) unless a section
  below explicitly lists it as an accepted invisible delta.
- **Hot list rows are never components.** SessionCard tab rows, live-window rows, side-panel
  `.compact-card`, scrobbler markers, dedup groups and occurrences stay inline `v-for` (+ the existing
  `v-memo`).
- **Scoped-CSS migration rule (applies to every split).** Vue applies a parent's scope id only to a
  child's *single root*, never to its descendants, and never to the roots of a multi-root (fragment) child.
  When markup moves into a child component:
  1. Rules that style only the moved descendants move **verbatim** into the child's `<style scoped>`.
  2. Rules that depend on an ancestor's state (`.session-section:hover .x`, `.is-dragging .x`) stay in the
     parent and are rewritten as `.ancestor-state :deep(.x)`, **or** the state is passed to the child as a
     class on its root.
  3. Slot content keeps the parent's scope id (it is compiled in the parent), so items an adopter renders
     into a `MenuSurface`/`ModalDialog` slot keep their existing scoped rules.
  4. Containers rendered *by* a shared atom (`.more-menu`, `.menu-backdrop`, `.dropdown-menu`,
     `.modal-dialog`) are styled by the adopter through `:deep(...)` from an element in its own template,
     or move into the atom's scoped style when every adopter uses the same rule.
  5. Each split adds a visual-spec case covering the moved markup in the state that the moved rule styles
     (hover, open, dragging).
- **Commits:** conventional (`refactor(scope):`, `fix(scope):`, `test:`). Do not commit unless the
  orchestrator says so. `git worktree add` must run outside the sandbox (`.git/worktrees` is read-only inside it).

---

## 1. Verified facts that shape the plan

| # | Finding | Evidence | Consequence |
|---|---|---|---|
| V1 | Unreleased features on `main` after `v0.6.0`: `0427492` (`backupIncludeSettings`), `8206d24` (`karakeepAutoSync`). | `git log v0.6.0..HEAD` (verified) | Release **`v0.7.0`** first (Stage R-1). |
| V2 | Every Options settings change saves a session: `handleSave` sends `{action:"save_window", closeTabs:false}`; the SW calls `saveWindowSession` (may auto-push to Karakeep). | `Options.vue:300-315`, `service-worker.ts:440-449` (verified) | Fix in R0. |
| V3 | Changing the sleep time does not reschedule the alarm until restart; `configureDailySleepAlarm()` runs only in `onInstalled`/`onStartup`. | `service-worker.ts:56,64,125-131` (verified) | Fix in R0. |
| V4 | D1: reordering a tab inside one session moves it to the end (row `@drop.prevent` lacks `.stop`; second `move-tab` fires from `handleDropOnList`). | `SessionCard.vue:495-542, 834, 864` (verified) | Fix + test in R0. |
| V5 | D3 (plausible): Esc in the title input may still commit via `@blur="saveTitle"`. | `SessionCard.vue:572-580, 393-399` | R0 test decides; fix in R0 if it reproduces. |
| V6 | `.btn-action` defined three ways (Options, App global, SessionCard scoped); App's global rule leaks into SessionCard. | `Options.vue:1525`, `App.vue:2195`, `SessionCard.vue:1248` (verified) | No shared `controls.css` (visible). Freeze leaking rules in `timeline/shared.css` (I6). |
| V7 | `--group-*` tokens: dark values equal `COLOR_HEX_MAP`, light values differ. | `theme.css:32-40, 79-87` (verified) | Token switch is visible → roadmap F12. |
| V8 | Only App (`<style>` line 1561), Options (1232) and the `body` blocks of Popup/SidePanel are global; all timeline children are `scoped`. | grep (verified) | Scoping work limited to App and Options. |
| V9 | `context.newPage()` opens tabs in the same window. | `tests/active-window.spec.ts` (verified) | Unscoped `.btn-save` clicks stay unique. |
| V10 | Tests pin hardcoded hints: Popup `.btn-sidepanel .shortcut-badge` = `⌥⇧P`; Options first `.shortcut-keys` contains `Alt`. | `native-ui.spec.ts:36,109` (verified) | Refactor keeps glyph strings on every OS. |
| V11 | Group label `"📌 Pinned"` is string-matched by App and the scrobbler. | `utils/sessions.ts:122` (verified) | Foundation adds `TimelineGroup.kind` (additive); emoji removal is roadmap F4. |
| V12 | `useTheme()` adds an `onMounted` settings read and a `matchMedia` listener per call. | `useTheme.ts` (verified) | Foundation: idempotent `initTheme()` + `useThemeState()`. |
| V13 | Two Esc listeners fire per keypress (App global + DeduplicationModal). | `App.vue:362-372`, `DeduplicationModal.vue:359-371` (verified) | Preserved here; fixed in roadmap F1. |
| V14 | `.header-actions` visibility depends on ancestor state (`.session-section:hover`, `:focus-within`, `.is-menu-open`), and `is-menu-open` is bound to `showMoreMenu`. | `SessionCard.vue:1230-1234, 286-307, 552` (verified) | Header markup stays inline in SessionCard; `showMoreMenu` stays in SessionCard. |
| V15 | App reads `mountLimit` directly to schedule the duplicate count. | `App.vue:475-491` (verified) | Feed-mount state stays App-owned behind a context (I9), not inside SessionFeed. |
| V16 | `useBatchActions` hardcodes the single live source (`ACTIVE_SESSION_ID`, `activeWindowTabId`, `refreshActiveWindow`). | `useBatchActions.ts:12,51,112-121` (verified) | Untouched here; roadmap F6 owns it. |
| V17 | `saveSettings(partial)` already merges a patch (read-modify-write). | `storage/db.ts:51-58` (verified) | It is the single "patch writer"; no new writer needed. |
| V18 | `normalizeUrl` lives in `DeduplicationModal.vue:41` and is imported elsewhere. | grep (verified) | Foundation moves it to `utils/duplicates.ts` and fixes imports. |
| V19 | The side panel renders titles only (`.tab-name`), never URLs. | `SidePanel.vue:307-317` (verified) | No URL work on the side panel. |
| V20 | `tests/perf/bench.spec.ts:163` drives J4 through `.scrobbler-track`. | (verified) | Selector is frozen. |

---

## 2. Stages and versions

```
R-1  chore(release): v0.7.0                      main, sequential
R0   fix/safety-net  → tag v0.7.1 (patch)          sequential; tests + V2/V3/V4/V5 fixes
R1   refactor/foundation                           sequential; must merge before any R2 fork
R2   A refactor/timeline-shell   ┐
     B refactor/session-card     │ parallel worktrees, exclusive file ownership
     C refactor/timeline-secondary│
     D refactor/options          │
     E refactor/popup-sidepanel  ┘   merge order E → D → C → B → A
R3   refactor/cleanup → tag patch release
```

**Parallel early track (owned by the roadmap doc):** `chore/license` and `feat/url-display` (track U) touch
only `LICENSE`, `package.json`, `pnpm-lock.yaml`, `public/THIRD_PARTY_LICENSES.txt`, `README.md`,
`src/utils/url.ts`, `tests/url.spec.ts` and the committed visual baselines. They may run alongside R1–R2.
No refactor branch edits those files. If U merges first, it re-records the visual baselines; every refactor
branch rebases on `main` before merging and must still pass the (new) baselines unchanged.

**Version at tag time** (AGENTS.md): minor if anything visible merged since the last tag, else patch.
Expected: `v0.7.0` (R-1) → `v0.7.1` (R0) → `v0.8.0` (track U) → `v0.8.1` (R3). If U has not merged by R3,
R3 tags `v0.7.2` instead. The refactor itself never justifies a minor.

---

## 3. Target directory layout

```
src/
  ui/                               cross-surface atoms; never call chrome.*            [R1]
    MenuSurface.vue  ModalDialog.vue  SwitchRow.vue  KbdHint.vue
  commands/
    meta.ts                         COMMAND_META (static, importable anywhere but the SW) [R1]
  composables/
    useTheme.ts                     initTheme() / useThemeState() / useTheme() facade     [R1]
    useFlashMessage.ts                                                                   [R1]
    useSettings.ts                  createSettingsStore()                                 [D]
  utils/                            pure functions only
    runtime.ts download.ts duplicates.ts shortcut.ts tabDrag.ts                           [R1]
    export.ts (+EXPORT_FORMATS)  sessions.ts (+kind, sessionDisplayTitle)                 [R1]
    rows.ts                                                                              [B]
    scrubIndex.ts                                                                        [C]
  timeline/
    layout.ts                       ROW_HEIGHT 30, CARD_HEADER_HEIGHT 40, CARD_CHROME_HEIGHT 52 [R1]
    shared.css                      rules App leaks into SessionCard/live rows (frozen)  [R1]
    context/                        types + InjectionKeys only                          [R1]
      selection.ts sessionCommands.ts tabSelection.ts feedMount.ts tagIndex.ts
    context/toast.ts                provideToast/useToastContext                          [A]
    composables/                    timeline-only composables                             [A/B/C]
    components/
      SessionCard.vue ExportMenu.vue TimelineScrobbler.vue DeduplicationModal.vue (paths unchanged)
      shell/   ViewNav TagNav RailFooter SearchBar DateFilterPopover
               LiveWindowSection SessionFeed FeedEmptyState BatchActionBar ToastHost      [A]
      session/ SessionActionsMenu ColorSwatchPicker InlineTextInput                      [B]
      scrobbler/ ScrobblerBubble                                                         [C]
  options/   sections.ts settingsContext.ts sections/* components/* composables/*        [D]
  popup/     Popup.vue                                                                    [E]
  sidepanel/ SidePanel.vue components/PanelHeader.vue                                    [E]
```

**Placement rules**
- `src/ui/` holds chrome-free atoms with behaviour or an a11y contract used (or planned) on more than one
  surface. No `src/components/` folder is created.
- A component used by one surface stays in that surface's folder.
- `SessionCard.vue`, `ExportMenu.vue`, `TimelineScrobbler.vue` and `DeduplicationModal.vue` keep their paths,
  so App's imports (owned by A) never conflict with B or C.
- Existing composables are not moved between folders.

---

## 4. Foundation contracts (Stage R1, `refactor/foundation`)

One definition each. After its branch merges, no surface keeps a private copy.

### 4.1 Atoms (`src/ui/`)

**`MenuSurface.vue`** — roving focus, Esc/Tab and dismissal for every menu.
```ts
defineOptions({ inheritAttrs: false })
const props = defineProps<{
  label: string                               // aria-label
  menuClass: string                           // "more-menu" | "dropdown-menu" | "batch-move-menu"
  backdropClass?: string                      // "menu-backdrop" | "dropdown-backdrop"; omitted = none
  dismiss?: 'backdrop' | 'document' | 'none'  // each adopter keeps today's mechanism
  autofocus?: 'first' | 'none'
  returnFocusTo?: HTMLElement | null
  closeKeys?: 'escape-tab' | 'none'           // default 'escape-tab'; 'none' = atom ignores Esc/Tab
}>()
const emit = defineEmits<{ close: [reason: 'escape' | 'outside' | 'tab' | 'select'] }>()
defineSlots<{ default(): unknown }>()         // owner renders its <button> items with existing classes
defineExpose<{ focusFirst(): void }>()
```
- Fragment `[backdrop?, div[role=menu].{menuClass}]`; `.menu-backdrop` stays a sibling of `.more-menu`.
- Owner mounts it with `v-if` (zero cost at rest). Keyboard code moved verbatim from `SessionCard.vue:290-333`
  (Arrow/Home/End, Esc with `stopPropagation` on the menu element, focus return). It registers **no**
  window listener.
- **Styling:** the atom has no styles for `menuClass`/`backdropClass`; adopters keep their rules and write
  them as `:deep(.more-menu)` etc. from their own root (rule 0.4).
- Accepted invisible delta: ExportMenu and the batch menus gain arrow-key navigation and `role="menu"`.
  Listed in the release body.
- **Esc/Tab are not part of that delta.** SessionCard's menu keeps the default `closeKeys="escape-tab"`.
  ExportMenu and the batch Copy/Move menus pass `close-keys="none"`, so Esc still bubbles to App's window
  handler (one Esc clears the selection, closing the batch bar and its menu) and Tab moves focus without
  closing, exactly as today.

**`ModalDialog.vue`**
```ts
defineProps<{ titleId: string; dialogClass?: string }>()   // root .modal-backdrop > .modal-dialog
const emit = defineEmits<{ close: [] }>()
defineSlots<{ header(): unknown; default(): unknown; footer?(): unknown }>()
```
- Backdrop click and focus restore included. Base `.modal-backdrop`/`.modal-dialog` rules move verbatim from
  `DeduplicationModal.vue` into this atom's scoped style (C does the move when adopting).
- **Esc:** keeps a window `keydown` listener in the refactor (V13 preserved). Roadmap F1 replaces it with a
  key layer.

**`SwitchRow.vue`**
```ts
defineOptions({ inheritAttrs: false })            // $attrs (incl. class) bound to the <input>
const checked = defineModel<boolean>({ required: true })
defineProps<{ title: string; hint?: string; inputId?: string; disabled?: boolean }>()
defineSlots<{ 'title-extra'?(): unknown }>()
```
- No `change` emit and no `inputClass` prop: the owner commits from `@update:model-value`, and
  `class="backup-include-settings"` lands on the `<input>` via `$attrs` (tests target it there).
- DOM copied exactly from Options' `.switch-row`; its CSS moves into the atom's scoped style.

**`KbdHint.vue`**
```ts
defineProps<{
  shortcut: string                  // "Alt+Shift+P", "⇧⌥P", or "" (unassigned)
  as?: 'span' | 'kbd'               // default 'kbd'
  format?: 'glyph' | 'text'         // default 'glyph' on EVERY OS during the refactor (V10)
  emptyLabel?: string               // rendered when shortcut === ""; omitted = nothing
}>()
```
Uses `formatShortcut`. Platform-aware formatting arrives only in roadmap F2.

### 4.2 Composables

```ts
// src/composables/useFlashMessage.ts
export function useFlashMessage(defaultMs?: number): {
  message: Readonly<ShallowRef<string>>; show(msg: string, ms?: number): void; clear(): void
}  // timer cleared in onScopeDispose

// src/composables/useTheme.ts
export function initTheme(): void      // idempotent per document: module refcount; first call reads
                                       // settings, sets html[data-theme], adds the matchMedia listener;
                                       // listener removed when the last caller's scope disposes
export function useThemeState(): {
  theme: Readonly<Ref<ThemePreference>>; resolved: Readonly<Ref<'light' | 'dark'>>
  setTheme(t: ThemePreference): Promise<void>   // writes saveSettings({ theme }) only (V17)
  toggle(): void
}
export function useTheme()             // facade = initTheme() + useThemeState(); removed in R3
```

### 4.3 Utils (pure)

```ts
// utils/runtime.ts
export function sendAction<A extends MessagePayload['action']>(
  msg: Extract<MessagePayload, { action: A }>): Promise<ResponseFor<A> | undefined>
  // resolves chrome.runtime.sendMessage AT CALL TIME (backup.spec monkeypatches it)
export function openSettings(): Promise<void>
  // returns the openOptionsPage()/sendMessage promise (resolved when no runtime) so the popup can
  // keep `openSettings().finally(() => window.close())`; App and SidePanel ignore it
// utils/download.ts    triggerJsonDownload(name, json); formatFileSize(bytes)
// utils/duplicates.ts  normalizeUrl, computeDuplicateGroups (verbatim incl. sourceTitle "Active Window"),
//                      planCloseDuplicateTabs, planSessionDedup. If normalizeUrl has a cache, bound it (clear >5k).
// utils/shortcut.ts    formatShortcut(raw: string, form: 'glyph' | 'text'): string
//                      glyph order ⌃⌥⇧⌘ then key; accepts "Alt+Shift+P" and glyph strings
// utils/tabDrag.ts     encodeTabDrag(dt, p: TabDragPayload); decodeTabDrag(dt): TabDragPayload | null
// utils/export.ts      EXPORT_FORMATS: readonly { id: ExportFormat; label: string; short: string }[]
//                      (labels as ExportMenu shows them; the batch bar keeps its own label overrides)
// utils/sessions.ts    TimelineGroup.kind: 'pinned'|'last-night'|'today'|'yesterday'|'week'|'month' (additive)
//                      sessionDisplayTitle(session)   (moved from SessionCard displayTitle)
```

### 4.4 Static command metadata (`src/commands/meta.ts`)

Replaces the draft's separate `BROWSER_ACTIONS` table. Static data only; any page may import it. The
service worker must not import it (it pulls `@lucide/vue`).
```ts
export type Target = 'session' | 'tab' | 'live-tab' | 'selection' | 'global'
export interface CommandMeta {
  id: string                       // R1 ships the browser ids below; roadmap F1 appends session/tab ids
  title: string; description?: string
  icon: Component                  // constant; never put a CommandMeta into ref()/reactive()
  group: 'browser' | 'session' | 'tab' | 'selection' | 'navigation' | 'view'
  targets: readonly Target[]
  defaultKeys?: readonly string[]  // in-page keymap defaults (F1)
  chromeCommand?: 'save_window' | 'sleep_window' | 'open_timeline' | '_execute_side_panel'
  manifestDefault?: string         // "Alt+Shift+P"
  className?: string               // "btn-save" etc. (popup buttons)
}
export const COMMAND_META: readonly CommandMeta[]
export const BROWSER_ACTIONS: readonly CommandMeta[]   // COMMAND_META.filter(c => c.group === 'browser')
export const POPUP_ACTIONS: readonly CommandMeta[]     // BROWSER_ACTIONS minus open_options (the header
                                                       // gear .btn-gear, not an .action-btn)
// browser ids: save_window, sleep_window, discard_tabs, open_side_panel, open_timeline, open_options
```

### 4.5 Timeline contexts (`src/timeline/context/`, types + keys only)

```ts
// selection.ts       SELECTION_MODE (moved out of SessionCard.vue unchanged)
// sessionCommands.ts SessionCommands interface + SESSION_COMMANDS key (A implements; consumed from F1 on)
// tabSelection.ts
export interface TabSelectionContext {
  isSelected(sourceId: string, tabId: number): boolean   // A implements with TODAY's tab-id-only semantics;
                                                        // F1 fixes D2 inside the implementation only
  toggle(sourceId: string, tabId: number, opts?: { range?: boolean }): void
  clear(): void
  count: Readonly<Ref<number>>
}
export const TAB_SELECTION: InjectionKey<TabSelectionContext>
// feedMount.ts  (App owns the state; V15)
export interface FeedMountContext {
  limit: Readonly<Ref<number>>          // mount units, Infinity when done
  allMounted: Readonly<Ref<boolean>>
  ensureMounted(sessionId: string): Promise<void>   // implemented in A, first used in F1/F10
  mountAll(): void
  registerSpacer(el: HTMLElement | null): void       // SessionFeed hands over .mount-spacer
}
export const FEED_MOUNT: InjectionKey<FeedMountContext>
// tagIndex.ts
export const TAG_INDEX: InjectionKey<Readonly<Ref<ReadonlyMap<string, number>>>>  // tag → count
```

### 4.6 Exact R1 edits to existing files (the baseline every R2 branch forks from)

| File | Edit |
|---|---|
| `src/timeline/App.vue` | Import `SELECTION_MODE` from `context/selection.ts`; `computeDuplicateGroups`/`normalizeUrl` from `utils/duplicates.ts`. Cut the I6 rules verbatim into `timeline/shared.css` and `@import "./shared.css";` as the first line of App's global `<style>`. Nothing else. |
| `src/timeline/components/SessionCard.vue` | Remove `SELECTION_MODE` (import from context); replace local `displayTitle` with `sessionDisplayTitle` import. Nothing else. |
| `src/timeline/components/DeduplicationModal.vue` | Remove `normalizeUrl` and `computeDuplicateGroups`; import them from `utils/duplicates.ts`. Nothing else. |
| `src/composables/useTheme.ts` | Split per 4.2; `useTheme()` facade keeps every caller working. |
| `src/utils/sessions.ts`, `src/utils/export.ts` | Additive exports per 4.3. |
| Popup, SidePanel, Options | **Untouched** in R1 (the facade covers them). |

New files: everything marked `[R1]` in section 3. R1 merges before any R2 worktree is created.

---

## 5. Branch specs (Stage R2)

### A. `refactor/timeline-shell`

```
App.vue (coordinator: stores, filters, providers, layout; target ≲ 300 script lines)
  initTheme() · provideToast() · provide(SESSION_COMMANDS, createSessionCommands(...))
  provide(SELECTION_MODE) · provide(TAB_SELECTION) · provide(FEED_MOUNT, useFeedMount(...)) · provide(TAG_INDEX)
  keeps the window keydown handler (Esc order + mod+k via #main-search-input) unchanged
├ aside.left-rail > nav.rail-nav > ViewNav (fragment) + TagNav (fragment); RailFooter (#perf-hud, hidden file input)
├ header.top-header > SearchBar (#prefix date chip, #suffix DateFilterPopover) + dedup button inline
├ .feed-content > LiveWindowSection (v-if, host window only) + SessionFeed (v-show)
│                 SessionFeed: renders groups, .card-slot loop, SessionCard; registers .mount-spacer via FEED_MOUNT
│                 └ FeedEmptyState (kind: 'filtered'|'nightly'|'none'|'error')
├ DeduplicationModal (frozen I5)  ├ BatchActionBar (owns Move/Copy menu state via MenuSurface)
├ TimelineScrobbler :groups (I4)  └ ToastHost
```

- **Composables** (`src/timeline/composables/`): `useOpenedMarks`, `useDuplicateCount` (idle-scheduled;
  watches `FEED_MOUNT.allMounted` — no `allMounted` emit), `useStorageErrorToasts`, `useTimelineFilters`
  (`showPicker` moves into `DateFilterPopover`), `useFeedMount` (wraps the existing `useProgressiveMount`
  and implements `FeedMountContext`; `ensureMounted` raises `limit` to cover the session and awaits
  `nextTick`), `useSessionCommands` (`createSessionCommands`: App.vue 532-717 and 782-834; must keep the
  object identity of every untouched `TabItem`), `useWindowCommands` (through `sendAction`).
- **State ownership:** App — sessions, loadError, filters, selection, opened marks, window tabs, duplicate
  count, feed mount, `showDedupModal`. SessionFeed — the `queryFor` cache. BatchActionBar /
  DateFilterPopover — their open state. LiveWindowSection — collapse and drag state. TagNav — tag search,
  expanded. RailFooter — file input; theme toggle via `useThemeState`.
- **Toasts:** `.global-toast` goes through `provideToast` + `ToastHost`. Local toasts (`.export-toast`,
  `.modal-toast`, Options statuses, side-panel/popup banners) keep their DOM and only share `useFlashMessage`.
- **KbdHint:** the empty-state `<kbd>` uses `KbdHint` with the literal manifest default and `format="glyph"`.
- **Additive attributes (invisible):** `data-live-tab-id` on `.active-tab-row`, `data-window-id` on
  `.active-window-section`.
- **CSS:** move a rule into a child's scoped style only when its selector matches nothing outside that child;
  apply rule 0.4 to ancestor-state rules. Never touch `timeline/shared.css`.
- **Owns:** `src/timeline/App.vue`, `src/timeline/components/shell/**`, `src/timeline/composables/{useOpenedMarks,useDuplicateCount,useStorageErrorToasts,useTimelineFilters,useFeedMount,useSessionCommands,useWindowCommands}.ts`,
  `src/timeline/context/toast.ts`, `src/composables/{useBatchActions,useDateFilter,useToast,useProgressiveMount,useTabSelection}.ts` (prefer leaving the last two unchanged), `src/utils/errors.ts`.

### B. `refactor/session-card`

Header markup **stays inline** in `SessionCard.vue` (V14; avoids a relay layer that F1 would delete).
Only lazily mounted pieces with real state become components.

```
SessionCard.vue  [1 per session; owns list DOM, header markup, showMoreMenu (→ is-menu-open), renaming,
                  addingTag, editingNoteTabId, isExpanded; inline v-memo rows]
  useSessionRows · useCardContainment · useTabDragDrop (decodeTabDrag; row drop keeps the R0 .stop)
├ ExportMenu.vue (existing, 1 per card, unchanged instance count) — trigger .btn-icon "Copy as",
│   .export-toast, clipboard write + useFlashMessage; its menu list now on MenuSurface (v-if)
├ session/SessionActionsMenu.vue (v-if) on MenuSurface .more-menu + .menu-backdrop
│   emits a single typed union: action: [SessionMenuAction]
│   └ session/ColorSwatchPicker.vue (v-if, COLOR_HEX_MAP kept)
└ session/InlineTextInput.vue (v-if) for title, tag and note (≤1 note editor on the page)
```

- **Public contract I1 frozen:** props (`session`, `selectedTabIds`, `searchQuery`, `openedTabs`, `rowLimit`),
  all 17 emits and the root element are unchanged. SessionCard maps `SessionMenuAction` to its own emits.
- `type SessionMenuAction = { type: 'toggle-star' } | { type: 'toggle-pin' } | { type: 'add-tag' } |
  { type: 'set-color'; color: string | null } | { type: 'toggle-select-session' } | { type: 'sync-karakeep' } |
  { type: 'delete' }` (extend only to cover today's menu items exactly).
- `InlineTextInput`: `defineProps<{ initial: string; placeholder?: string }>()`,
  `defineEmits<{ commit: [value: string]; cancel: [] }>()`, `inheritAttrs` default so `.title-input` /
  `.tag-input` / `.tab-note-input` fall through to its single root `<input>`. Focus + select on mount;
  Esc emits `cancel` and suppresses the following blur-commit (keeps the R0 D3 fix).
- **`v-memo`:** `noteInput` leaves the array, replaced by `editingNoteTabId === tab.id`.
- **Unchanged:** `isTabSelected(tab.id)` semantics (D2 fixed in F1); colour hex values (V7).
- **Additive attributes (invisible):** `data-session-id` on the root, `data-tab-id` on `.tab-item`.
- **Instance budget:** SessionCard + ExportMenu = 2 per card, as today. Gate: bench J6 (heap, DOM nodes)
  and perf J1 within 5% of the R0 baseline; otherwise investigate before merging.
- **CSS:** `.more-menu`, `.menu-backdrop` rules stay in SessionCard as `:deep(...)` from the card root;
  `.color-picker-dropdown` rules move into ColorSwatchPicker; ExportMenu's `.dropdown-menu` rules become
  `:deep(.dropdown-menu)`.
- **Owns:** `src/timeline/components/SessionCard.vue`, `src/timeline/components/ExportMenu.vue`,
  `src/timeline/components/session/**`, `src/timeline/composables/{useSessionRows,useCardContainment,useTabDragDrop}.ts`,
  `src/utils/rows.ts`, `src/composables/{useNearViewport,useListRelayout}.ts`.

### C. `refactor/timeline-secondary`

- **Scrobbler:** extract `useDocumentScroll`, `useAnchorOffsets` (still `getElementById(group.id)`),
  `useScrubGesture` (keep window listeners and `preventDefault()` on `pointerdown`), `ScrobblerBubble`
  (bubble rules move into it; scrobbler-state rules use `:deep` or a root class), and
  `utils/scrubIndex.ts` (`layoutMarkers`, `nearestEntry`, same 4.2% gap rule). Pinned group matched on
  `group.kind === 'pinned'`. Thumb style stays `top: N%`. `.scrobbler-track` is frozen (V20).
- **Dedup:** `useDuplicateActions` (isProcessing; message via `useFlashMessage`; one `updateSessions`
  batch write) and the `ModalDialog` shell. **Group and occurrence markup stay inline** in
  `DeduplicationModal.vue` with a stable `:key` (group key, not index). Message strings unchanged.
- **Frozen:** `TimelineScrobbler` props `groups: TimelineGroup[]`; `DeduplicationModal` props
  `activeWindowTabs`, `sessions`, emits `close`, `refresh-active`, `refresh-sessions`.
- **Owns:** `src/timeline/components/{TimelineScrobbler,DeduplicationModal}.vue`,
  `src/timeline/components/scrobbler/**`, `src/timeline/composables/{useDocumentScroll,useAnchorOffsets,useScrubGesture,useDuplicateActions}.ts`,
  `src/utils/scrubIndex.ts`, `src/ui/ModalDialog.vue` (style move only). Must not touch `utils/duplicates.ts`.

### D. `refactor/options`

- `sections.ts` registry (`sleep`, `karakeep`, `shortcuts`, `backup`, `performance`, `appearance`);
  `Options.vue` root (`initTheme()` once, `provideSettings()`); `OptionsSidebar` (`v-model` section);
  `<KeepAlive><component :is></KeepAlive>` (workflow state survives switches; only one section's DOM exists:
  `.backup-card` count = 3, strict `.test-status.status-success`).
- Section files: `sections/{SleepSection,KarakeepSection,ShortcutsSection,BackupSection,PerformanceSection,AppearanceSection}.vue`.
  Components: `SleepScheduleFields` (`v-model` of `Pick<Settings, 'scheduledSleepEnabled'|'scheduledSleepTime'|'freshWindowOnSleep'|'freshWindowUrl'|'includePinnedTabs'>`,
  `idPrefix` keeps `#sleep-time-input`), `DriveBackupCard`, `DriveBackupList`, `LocalBackupCards`,
  `LegacySnapshotTools`, `StatusText`, `InfoTip`. Composables: `useBackupStatus`, `useDriveBackupBrowser`,
  `useKarakeepActions`.
- **Settings store** (`src/composables/useSettings.ts`):
  ```ts
  export function createSettingsStore(): {
    settings: Readonly<ShallowRef<Settings>>      // committed values
    draft: Settings                               // reactive working copy for v-model
    loaded: Readonly<Ref<boolean>>
    isDirty(key: keyof Settings): boolean
    commit(...keys: (keyof Settings)[]): Promise<void>  // saveSettings(pick(draft, keys)) — patch only (V17)
  }   // owns one storage.onChanged listener; merges external changes except dirty keys;
      // listener removed in onScopeDispose
  ```
  `src/options/settingsContext.ts`: `provideSettings()` (calls `createSettingsStore()` once at the Options
  root) and `useSettingsContext()` (inject; throws if missing — no fallback store). Other surfaces call
  `createSettingsStore()` inside a short-lived scope (e.g. a `v-if` popover).
- **Separate `fix(options):` commits (invisible):** patch-key `commit` instead of full-object writes; the
  external `onChanged` merge; `loaded` gating; a single theme write. `SwitchRow` and `useFlashMessage` adopted.
- **Kept native:** `confirm()`, `alert()`, and `getToken(true)` as the first await in its click handler.
- **Hex fix:** `.btn-pin-index:hover { #fff }` → `var(--on-accent)` (same computed colour in both themes;
  prove with a computed-style probe).
- **Owns:** `src/options/**`, `src/composables/useSettings.ts`, `src/backup/types.ts` (`describeBackupState` only).
  Must not touch the service worker.

### E. `refactor/popup-sidepanel`

- **Popup:** `v-for` over `POPUP_ACTIONS` (not `BROWSER_ACTIONS`, whose `open_options` is the header gear);
  one `hoveredId` shallowRef replaces the per-button listeners.
  `<KbdHint as="span" class="shortcut-badge" format="glyph" :shortcut="a.manifestDefault" />`. Keep
  `.action-btn.btn-{save|sleep|discard|sidepanel|timeline}` and `sr-only` descriptions. `sendAction`, keeping
  the `.finally(window.close)` order; the gear uses `openSettings().finally(() => window.close())`.
- **SidePanel:** `PanelHeader` (`v-model:query`, emits `action`), tooltips stay hardcoded. `.compact-card`
  **stays inline** (hot row). Callback `sendMessage` → `sendAction` (removes "Unchecked runtime.lastError"
  warnings). Date label via a module-level `Intl.DateTimeFormat`. Not fixed here (visible): Globe fallback,
  toast emoji (roadmap F2).
- **Owns:** `src/popup/**`, `src/sidepanel/**`.

---

## 6. Frozen interfaces during R2

| ID | Interface | Producer / consumer | Rule |
|---|---|---|---|
| I1 | `<SessionCard>` props + 17 emits; root `section.session-card.session-section[data-color]` | A renders, B implements | Byte-identical except B's additive `data-session-id`. |
| I2 | `SELECTION_MODE` (`context/selection.ts`) | A provides, B injects | Moved in R1. |
| I3 | `SessionCommands` + `SESSION_COMMANDS` | A implements/provides | Only A consumes it in R2. |
| I4 | `<TimelineScrobbler :groups>`; DOM `.timeline-group[id=group.id]`; `.scrobbler-track` | A renders ids, C reads | Keep ids and the `v-show` stream. |
| I5 | `<DeduplicationModal>` props/emits; `utils/duplicates.ts` | A, C | Moved in R1; frozen. |
| I6 | `timeline/shared.css`: `.btn-action`, `.btn-action.btn-icon-only`, `.collapse-btn`, `.tab-checkbox-wrapper`, `.tab-leading`, `.tab-favicon`, `.tab-body`, `.btn-tab-action`, `.is-filtered-out`, `.link-btn` | A, B read | Nobody edits it in R2; R0 probe guards the cascade. |
| I7 | `src/ui/*`, `utils/*` (R1), `commands/meta.ts`, `useFlashMessage`, `useTheme` split | everyone | Bugs fixed on `refactor/foundation`, then all branches rebase. |
| I8 | `TAB_SELECTION` / `TabSelectionContext` | A provides and consumes (live rows) | Signature frozen; F1 changes only the implementation. |
| I9 | `FEED_MOUNT` / `FeedMountContext` | A implements; consumed by SessionFeed, `useDuplicateCount`, later F1/F10 | Frozen. |
| I10 | `TAG_INDEX` | A provides | Consumed from F12 on. |

---

## 7. Test-selector preservation list

**Timeline shell**
- Rail: `.left-rail`; `.brand-name` "Tabist"; `.left-rail .nav-item` (first contains "Activity");
  `.rail-nav .nav-item` hasText "Activity", "Starred", "Pinned", "Nightly Sleep"; `.tags-list-nav .tag-item`;
  `.left-rail .btn-settings`; `.theme-toggle-btn` (flips `html[data-theme]`); `.footer-btn.btn-pin-tab` then
  `.global-toast`; `#perf-hud` (looked up by id in `perfHud.ts`); body background equals `--bg-app`.
- Header: `.search-input`, `#main-search-input`, `.btn-clear-search`; `.btn-date-toggle`; `.date-popover`
  (visible, then hidden after a preset); `.date-preset` "Today", "Last 7 days", "Last month", `.nth(2)`;
  `.date-chip`, `.date-chip .clear-date-btn`, `.clear-date-btn`; `.btn-find-duplicates`, `.dedup-btn-badge`.
- Live window: `.active-window-section` stays `v-if` (count 0 while searching); `.section-heading` "Active
  Window"; `.btn-save` (12 unscoped clicks), `.btn-sleep`, `.btn-discard`; `.active-tab-row`;
  `.btn-detach-active-tab`; the `chrome.tabs.query` spy sees no polling.
- Feed: `.empty-state.load-error` ("No saved sessions yet" absent on error); `.mount-spacer`;
  `.card-slot > .session-card`; `.session-card:visible` (`is-filtered-out` stays on the slot); `.timeline-group[id]`.
- Batch bar: `.batch-action-bar`, `.batch-count-badge`, `.btn-batch-export`, `.batch-copy-item` "Markdown table",
  `.btn-batch-delete`.
- Toast: `.global-toast`, `.global-toast.is-error`, `.toast-undo-btn`.
- Perf marks `tabist:rows-painted`, `all-mounted`, `storage-read-start/end`: timing relative to first render unchanged.

**Session card**
- Root: `.session-card` = `.session-section` with `is-starred`, `is-nightly`, `is-pinned`; `data-color` absent
  without colour; `border-left-width: 0px`.
- Header: `.session-sticky-header`, `.session-title` (dblclick), `.title-input`;
  `.session-sticky-header .session-color-dot.dot-blue` background `var(--group-blue)`; `.state-star`;
  `.meta-count` ("1 of"); `.tag-pill` ("#research"); `.tag-input`; `.header-actions` opacity 0 → 1 on header
  hover, `position: absolute`; `.btn-restore`; `.btn-icon` hasText "Copy as" opens the menu; page-level
  `.dropdown-item` ("Markdown List"/"Markdown Table"); `.export-toast` inside the card, "Copied as markdown-list".
- More menu: `.btn-more` → `.more-menu` inside the card; `.menu-backdrop` click closes; `.btn-star.active`,
  `.btn-pin`, `.btn-add-tag`, `.btn-color`; `.color-picker-dropdown` inside the card,
  `.color-swatch-btn[title="blue"]`, `.color-clear-btn`; `.btn-select-session` (`.active`, "Deselect all tabs");
  `.btn-delete` scoped to the card.
- Rows: `.tab-item` (height < 40px; `:visible`; `mark`) with `is-opened`, `is-starred`, `is-selected`, no
  `.tab-time`; `.tab-checkbox`; `.tab-title` (click opens background tab); `.tab-url`, `.opened-indicator`;
  `.btn-tab-star.active`; `.btn-tab-note` → focused `.tab-note-input` → `.tab-note-snippet .tab-note-text`;
  `.btn-detach-tab[aria-label="Open in new window"]`; `.btn-remove-tab` → `.toast-undo-btn`.

**Scrobbler:** `.timeline-scrobbler`; `.rail-marker` count 3 with seed data; `.scrobbler-thumb` style
`/top: 100%/`; `.scrobbler-rail` = `.scrobbler-track`; `.scrobbler-bubble .bubble-title` "Today",
`.bubble-subtitle` "2 sessions"; dragging the thumb scrolls; bench J4 via `.scrobbler-track`.

**Dedup:** `.modal-dialog`, `#modal-title` "Deduplication Tool", `.duplicate-group-card`, `.group-title`,
`.occurrence-item` (2), `.btn-bulk.btn-close-tabs`, `.btn-bulk.btn-clean-sessions`, `.modal-toast` inside the
dialog, `.btn-dialog-close`; texts "Closed 1 duplicate open tab", "Removed 3 duplicate tabs across 3 sessions";
bulk clean = one storage `set`.

**Options:** `.brand-name`; `.nav-item` hasText "Karakeep Sync", "Shortcuts & Omnibox", "Backup & Portability",
"Performance & Tabs", exactly one item containing "Backup"; strict `getByText("Backup & Portability")`;
`.section-title` texts; `#sleep-time-input`; `.shortcuts-table`; first `.shortcut-keys` contains "Alt";
`.backup-card` = 3; `.btn-backup` "Export"; native alert "Export failed"; `.backup-status`;
`.btn-backup-reconnect`; `.backup-include-settings` (on the input); `.btn-backup-list`; `.drive-backup-item`
("2.0 KB"); `.btn-drive-restore` + native confirm; `.drive-action-status`; `.dev-tools summary`,
`.btn-legacy-snapshot`, `.legacy-snapshot-status`; `.btn-discard`, `.btn-pin-index`; strict
`.test-status.status-success`.

**Popup / side panel:** Popup `.brand-name`; `.btn-sidepanel .shortcut-badge` = `⌥⇧P`. Side panel
`.brand-title`; `.compact-card` (`.is-pinned`; `.card-title` in `createdAt` desc; taller than 30px);
`.btn-restore`, `.btn-delete` (native confirm); `.search-input`; `.empty-panel`, `.empty-panel.load-error`
("Couldn't load sessions").

**All surfaces:** `html[data-theme]` follows the OS live; a stored theme wins.

---

## 8. Stage details

### R-1 `chore(release): v0.7.0` (on `main`)
Bump `package.json` and `public/manifest.json` to `0.7.0`. Body: new settings keys `backupIncludeSettings`,
`karakeepAutoSync`. Tag `v0.7.0` locally.

### R0 `fix/safety-net` → `v0.7.1`
**Tests (new files `tests/safety-net.spec.ts`, `tests/visual.spec.ts`):**
- drag reorder within a session (D1); Esc on title and tag inputs (D3); menu Arrow/Home/End/Esc focus;
  row Enter / Shift+Enter; shift-click range; same tab id in two sessions (D2, `test.fail()` until F1);
  an Options setting change creates no session (V2); changing the sleep time updates
  `chrome.alarms.get(DAILY_SLEEP_ALARM).scheduledTime`, read from the service worker (V3);
- computed-style probes for the I6 selectors on `.session-card` and live rows;
- **visual baselines, committed** in `tests/visual.spec.ts-snapshots/`:
  timeline light and dark; with a selection; date popover open; header hovered; more-menu open; Copy-as menu
  open; colour picker open; scrobbler bubble visible (mid-drag); dedup modal open; each Options section;
  popup; side panel. Determinism: seed sessions directly into storage with fixed `createdAt` values (do not
  create them via `.btn-save`), `page.clock.setFixedTime(...)` before navigation, `mask` the live-window
  section and any relative timestamps, fixed viewport, `animations: 'disabled'`. Configure the visual project
  with `updateSnapshots: 'none'` so a missing baseline fails. Baselines are darwin-suffixed; the visual
  project skips on other platforms.

**Fixes:** D1 (`@drop.prevent.stop` on the row); SW `storage.onChanged` calls `configureDailySleepAlarm()`
when `scheduledSleepEnabled` or `scheduledSleepTime` changes; remove the `save_window` send from
`Options.handleSave`; D3 guard flag (like the note editor's) if the test reproduces.

**Baselines:** record perf J1, J1b, J2, J3, J5 and bench J4, J6, and paste the numbers into the PR body
(every later branch compares against them).

Release `v0.7.1` (patch) after merge; body lists the fixes.

### R1 `refactor/foundation`
Section 4 exactly. Verification: full gate + visual spec unchanged. Merge before any R2 fork.

### R2 parallel branches
One worktree per branch, forked from `main` after R1. Ownership is exclusive (section 5 "Owns").
A file not listed for any branch is read-only for all of them.

**Per-branch verification:** full gate; visual spec passes unchanged; A and B also run `perf.spec` and bench
J6 against the R0 numbers (within 5%, or within SLACK for budgets). Run perf specs **serially** across worktrees.

**Merge order:** E → D → C → B → A. Each branch rebases on `main` (including track U if it merged) and reruns
the full suite before merging. A goes last so SessionFeed perf is measured against the final card.

### R3 `refactor/cleanup`
- Remove the `useTheme()` facade once no caller uses it (Popup/SidePanel/Options/timeline call `initTheme()` +
  `useThemeState()`).
- Move I6 rules from `shared.css` into SessionCard's scoped style only where the computed-style probe proves no
  change; otherwise leave them.
- Delete dead code. Release per section 2 (body lists R0 fixes and the invisible a11y delta on menus).

#### Accepted invisible / near-invisible deltas from R2 (for the release notes)

Recorded in R3 from the R2 reviews; each was accepted as-is rather than reverted.

| Branch | Delta | Before → after |
|---|---|---|
| E | Side-panel status toast goes through `useFlashMessage(2000)`. | A second toast shown within 2 s used to vanish when the first one's timer fired; it now restarts the timer and stays the full 2 s. |
| A | The batch bar's Copy menu closes when the selection empties. | Its open state used to survive clearing the selection (only the Move menu was reset, and only by the bar's own clear), so it reappeared open with the next selection; the bar now resets both menus whenever the count reaches 0. |
| A/B | ExportMenu's format list and the batch Move/Copy menus render on `MenuSurface`. | They gain `role="menu"`/`menuitem` and Arrow/Home/End roving focus. Esc and Tab keep their old behaviour (`close-keys="none"`, §4.1). |
| A | The hidden JSON-import `<input type="file">` moved from the App root into `RailFooter`. | Same element, attributes and behaviour; only its DOM position changed. |

#### R3 outcome

- `useTheme()` facade removed; every surface calls `initTheme()` once and `useThemeState()` where needed.
- I6: `timeline/shared.css` is gone. Of its rules only `.btn-action.btn-icon-only { padding: 5px 7px }` actually
  reached a saved card (it outranked the card's own `.btn-icon-only`); it moved verbatim into SessionCard's scoped
  style. Every other rule was already shadowed there by SessionCard's scoped copy. Since R2 also made the live
  window, the feed and the empty state scoped components, each of them received its own scoped copy of the rules it
  uses (LiveWindowSection: `.collapse-btn`, `.btn-action`, `.btn-action.btn-icon-only`, `.tab-checkbox-wrapper`,
  `.tab-leading`, `.tab-favicon`, placed first so `.btn-save` still wins ties; SessionFeed: `.is-filtered-out`;
  FeedEmptyState: `.link-btn`). Proof: the I6 computed-style probe (`tests/safety-net.spec.ts`) is unchanged, the
  visual baselines are unchanged, and a full computed-style dump of every timeline element (rest, 12 hover states,
  search-filtered and nightly-empty views) was identical before and after (a one-off script, not committed). The
  live-window hover states, where `.btn-save:hover` now beats the equally specific `.btn-action:hover` only by
  source order, are guarded by a committed probe (`live window header controls keep their rest and hover styles`,
  values recorded on `cc72906`).
- `SleepScheduleFields` emits one-key `update` patches (`SleepSchedulePatch`) instead of a `v-model` of the whole
  schedule: two edits before a re-render no longer put back the first one's value.

#### J1 at 4x after the shell split (investigation)

`docs/perf/r2-after-refactor.json` showed J1 FMP at 4x rising from 253 ms (R1) to 290–320 ms. Findings:

- **Most of it is machine noise.** Re-measured side by side (same session, J1 only, 15 loads per run), the R1 build
  (`d9d080b`) gave 307/307/331 ms, the pre-shell build (`4991c4f`) 275/304/341 ms and `main` (`cc72906`)
  299/355/385 ms: R1 itself no longer reproduces 253 ms, and the per-round spread of one build (±30–50 ms) is as
  large as the gap.
- **A small real cost remains: per-component overhead.** In order-balanced rounds `main` was 20–25 ms slower than
  the pre-shell build at 4x (means 362 vs 340 ms). Instrumented runtime counts show identical mounts on the J1 path
  (18 SessionCard, 18 ExportMenu, 563 Icon, 21 BaseTransition) except the 12 shell components; CPU profiles
  (10 loads × 2 rounds per build) put the extra self time in `setupComponent`/`finishComponentSetup` and GC, not in
  any one component, watcher, computed or await. Checked and ruled out: `useHostWindow`'s `chrome.tabs.getCurrent`
  (a build without it gave 294/346/359 ms, within noise of `main`), the tag index, the opened marks, the
  provide/inject wiring, the module graph (same depth, no extra waterfall) and style/layout (equal
  `UpdateLayoutTree`/`Layout` in traces). The `storage.read` jump in r2 (46 → 197 ms) is an ordering artefact of the
  one read taken right after seeding; it flips between builds when profiled.
- **Candidate fix, unconfirmed (no visible change):** every component is `<script setup>`, so the build drops
  Options API support (`vue({ features: { optionsAPI: false } })`): no per-instance option merge, runtime chunk
  84.7 → 80.2 kB. The bundle saving is certain; the first-paint gain is a hypothesis. It was measured on `main` +
  the flag alone (`8a6bae9`'s change applied to `cc72906`), not on the branch head, and the branch head's own
  numbers below give most of it back. The flag stays because it is safe (no SFC, dependency or icon uses the
  Options API; AGENTS.md §2 now forbids it) and shrinks the runtime, not because it is shown to fix J1 at 4x.

J1 FMP p50 (ms), four order-balanced rounds of 15 loads each, means (the machine was under outside load, so absolute
numbers run high):

| Build | 1x | 4x |
|---|---|---|
| `main` (`cc72906`) | 144.5 | 384 |
| `main` + Options API off | 134 | 324 |
| `refactor/cleanup` (all R3 commits) | 147 | 352 |

J1/J3/J6, `main` vs `refactor/cleanup`, two runs each (7 loads, 32 keystrokes), p50:

| Metric | `main` | `refactor/cleanup` |
|---|---|---|
| J1 FMP 1x | 147, 148 | 170, 164 |
| J1 FMP 4x | 449, 381 | 391, 370 |
| J3 keystroke 1x | 41, 39 | 51, 39 |
| J3 keystroke 4x | 146, 154 | 142, 139 |
| J3 clear 1x / 4x | 90, 104 / 360, 300 | 128, 105 / 436, 298 |
| J6 idle 10 s task ms | 219, 223 | 252, 232 |
| J6 heap after GC (MB) / DOM nodes | 47.8 / 112 346 | 47.7 / 112 346 |

**What these numbers do and do not show.** Every run above was on a loaded machine (load average 5–6, another
browser's renderer at ~75% CPU, other worktrees running Playwright), with 1x J1 at 145–170 ms against 114–122 ms in
r1/r2 and a per-round spread of ±20–50 ms. They do not show that the flag fixes the R2 first-paint regression on the
shipped build, nor that the I6 scoped-CSS move is perf-neutral. Read at face value, `refactor/cleanup` is behind
`main` at 1x on J1 FMP (+11–15%, both runs), J6 idle (both runs) and J3 clear (one run), all over the §11.3 5%
tolerance; the 28 ms gap at 4x between the branch head and `main` + flag is unexplained (the traces show equal
style/layout time, but no idle re-run backs calling it noise). The J1b interactive regression already in
`r2-after-refactor.json` (4x p50 801 → 883 ms, long tasks 3 → 4, longest 214 → 243 ms vs r1) was not investigated.
No R3 `docs/perf` baseline has been recorded.

**Release gate for R3 (before tagging):**
1. On an idle machine, run the full bench (`PERF_BENCH=1`, all journeys, several rounds) order-balanced across
   `cc72906`, `cc72906` + the flag alone, and the branch head (`TABIST_DIST` points the bench at each build).
2. Commit the result as `docs/perf/r3-*.json` and compare it with r1/r2 within the 5% tolerance, J1b included.
3. If the branch head is still more than 5% behind `main` at 1x on J1 or J3 clear, bisect between `db9ef67` (I6
   scoped copies) and `8a6bae9` (the flag) before release.
4. Release notes describe the flag as measured alone (or by the step-1 numbers), never as a measured fix of the
   branch head.

---

## 9. Non-goals

No visual changes (colour tokens, emoji removal, Globe fallback, labels, copy). No new features, settings or
storage keys. No service-worker changes beyond R0. No component per list row; no virtualisation. No change to
V13 Esc double-handling or D2 selection semantics (both F1). No popover/Teleport migration of menus (F5). No new
runtime dependencies. No moving existing composables between folders. No renaming DOM classes or ids.

---

## 10. Critique log (decisions on review feedback)

| Critique | Decision |
|---|---|
| Feed-mount state belongs to App, not SessionFeed | **Accepted** → `FEED_MOUNT` context (I9); `allMounted` emit removed. |
| SessionCardHeader is a forwarding split | **Accepted** → header inline; only lazy pieces extracted. Alternative (consume `SESSION_COMMANDS` in the refactor) **rejected**: it changes I1 while A and B run in parallel; F1 does it once. |
| Three action abstractions; registry ownership unclear | **Accepted** → static `COMMAND_META` in R1 (absorbs `BROWSER_ACTIONS`); runtime registry is F1's `createCommandRegistry` in App (roadmap). |
| Key-layer registration contract missing | **Accepted** → roadmap F1 `useKeyLayer` (module stack, no provider). Refactor atoms register no window keymap. |
| `useSettings` dual role | **Accepted** → `createSettingsStore()` + Options-only `provideSettings`/`useSettingsContext`; theme writes `saveSettings({ theme })`. |
| F1 prop contract wording | **Accepted** (roadmap F1). |
| CopyAsMenu must be a pure list | **Accepted, simplified** → ExportMenu stays mounted and owns clipboard + toast; only its list moves onto `MenuSurface`. |
| DuplicateGroupCard per group | **Accepted** → groups stay inline. |
| Placement contradictions (SplitButton, `src/components/`) | **Accepted** (roadmap F8/F13); no `src/components/`. |
| SwitchRow double APIs; `initTheme` idempotence | **Accepted** (4.1, 4.2). |
| Scoped CSS does not reach child descendants / fragments | **Accepted** → rule 0.4 + `:deep` contract on MenuSurface + extra visual cases. |
| Visual baselines unusable across worktrees | **Accepted** → committed, deterministic, `updateSnapshots: 'none'`. |
| `data-*` attributes collide in W1 | **Accepted** → added in A/B (invisible). Selection signature frozen as I8. |
| KbdHint platform-dependent in a patch | **Accepted** → glyph on every OS until F2. |
| R1 edits undescribed | **Accepted** → table 4.6. |
| (self-found) Draft made `.compact-card` both a hot row and a component | Fixed → stays inline. |

## 11. Open questions (defaults apply if unanswered)

1. Commit darwin-only visual baselines in R0? **Default: yes.**
2. Release `v0.7.0` now for the two unreleased features? **Default: yes.**
3. Perf gate tolerance for A/B: 5% vs R0 baseline. **Default: 5%, rerun once on failure before investigating.**
