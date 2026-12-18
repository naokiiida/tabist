# Google Photos scrubber: research and the Tabist rebuild (wave 3)

Status: research done, design proposed. Not committed.
Feedback this answers (docs/archive/IDEAS_2.md:8): the timeline scrollbar is "not as refined as Google Photos", it isn't shared consistently between Nightly Sleep and Activity, and it should stay hidden until you hover there or start scrolling, then fade out again, "like Google Photos".

Sources:

- **A. Live inspection over CDP** of photos.google.com in the user's logged-in Chrome (approved). Window 1669×976 CSS px, DPR 2, desktop layout. Measured on 2026-12-08 with `getComputedStyle`, the CSSOM (`document.styleSheets`), `DOMDebugger.getEventListeners`, MutationObserver timestamps and synthetic `Input.dispatchMouseEvent`/`dispatchKeyEvent`. The page had a third-party colour theme, so **colours below come from Google's stylesheet fallbacks** (`var(--gm3-…, #default)`), not from computed values. No photo content, names or library details were recorded. Years and months are masked, and the scroll position was put back to the top afterwards.
- **B. Public.** Antin Harasymiv, "Building the Google Photos Web UI" (Google Design, Medium, 2018). The open-source clone Immich, `web/src/lib/components/timeline/Scrubber.svelte` (AGPL; read for ideas only, no code copied).
- **C. Tabist source** at v0.12.0. I could not inspect the live Tabist tab: its CDP "Allow debugging" prompt was not accepted. Section 3 comes from reading the code.

---

## 1. How the Google Photos scrubber works

### 1.1 DOM

```
div.q2Kjtf  role=slider tabindex=0 aria-valuemin=0 aria-valuemax=1 aria-valuenow=<rail fraction>
            aria-valuetext="<Month YYYY>" aria-orientation=vertical            ← 24 px hit zone, z-index 150
  div.scwMhd(.hLfJQb enabled)(.FVKzAb scrolling)                          ← 56 px visual panel (fades)
    div.YQ28We                                                            ← tick track: top 24, bottom 24, right 10
      div.JRRmBc(.eLNT1d hidden) ×N  style="transform: translateY(Ypx)"   ← one wrapper per section (month)
        div.HrGXnb data-index=i  "YYYY"                                   ← year label pill
        | div.KALWyc data-index=i > div.Pk50Ic                            ← month dot
    div.O9idR                                                             ← 1 px position line (current scroll)
    div.lVKXif  style="transform: translate3d(0, Ypx, 0)"                 ← bubble carrier
      div.bButFf "Mon YYYY"                                               ← date bubble
      div.CiYUUe > svg (up/down arrows)                                   ← touch-mode drag handle (display:none on desktop)
```

- Every section (one per month here, about 200 in this library) is rendered **once**. Marks that don't fit are switched off with a class (`display:none`) and get no transform. Visible ones get an integer `translateY`. Nothing is created or destroyed as you scroll.
- The scrubber has no listeners of its own. Events reach it through `jsaction` delegation: capture-phase passive listeners on `<body>`. The panel declares `mousedown`, `touchstart`, `mouseenter` and `mouseleave`, and the slider declares `keydown`. Hover tracking (pointer → bubble) runs only while the pointer is over the panel.
- The scroll container is a `c-wiz` element, not the document. It has `scrollbar-width: none`, so the native scrollbar is hidden, and `contain: style`, and it carries a few passive `scroll` and `scrollend` listeners.

### 1.2 Measured numbers

| What | Value (measured) | Notes |
|---|---|---|
| Hit zone (`.q2Kjtf`) | **24 px** wide, from the app-bar bottom (top 64) to the viewport bottom; `right: 16px` in the desktop shell | The only part that reveals the panel on hover while it is hidden |
| Visual panel (`.scwMhd`) | **56 px** wide, right-aligned to the hit zone; `transform: translateZ(0)` (its own layer) | Once visible, `:hover` on the panel keeps it up: the pointer 48 px left of the zone's right edge kept it; 63 px left hid it |
| Hidden state | `visibility:hidden; opacity:0` | Hidden means not hoverable and not clickable |
| Fade | `transition: opacity .15s linear, visibility .15s linear` (in: `transition-delay:0`) | Same 150 ms both ways; no transform or slide on desktop |
| Shown when | `.q2Kjtf:hover`, `.q2Kjtf:focus`, `.scwMhd:hover`, or JS class `.FVKzAb` ("scrolling") | Pure CSS except the scroll trigger |
| Scroll reveal | Class set on the **3rd consecutive scroll event** when each moved **≥ 200 px** (~65–100 ms apart, ≈ 2–3 px/ms) | Never revealed by: 100 px steps every 80 ms (≈ 1.2 px/ms), 50 px steps, two 400 px events, one 1000 px jump. It is a *sustained fast scroll* heuristic, not "any scroll" |
| Scroll hide | Class removed **≈ 1.5 s** after the last scroll event (1716 ms after a fast burst; 1506 ms after a trailing slow scroll) | Once revealed, slow scrolling keeps resetting the timer. Then the 150 ms fade |
| Tick track | Inset **24 px** top and bottom (track height = zone height − 48; 864 of 912) | The inset leaves room for the bubble at the ends |
| Year label | Google Sans Text **12/16 px, weight 500**, padding `0 8px`, radius 10 px, background surface @ 60 %, colour on-surface-variant `#444746`, `translateX(8px)`, right-aligned | A pill over a translucent backing, so it stays legible over thumbnails |
| Month dot | **4×4 px** circle `#dde3ea` (surface-container-highest), inside a 1 px padded backing (surface @ 60 %, radius 3), `translateX(2px)` | |
| Mark spacing (visible marks) | label↔label min **24 px**; dot↔dot min **9 px**; dot→next label min **8 px**; label→next dot min **28 px** | Visible: 15 of about 20 year labels and 25 of about 190 month dots on an 864 px track. The newest and oldest sections are always labelled |
| Position line (`.O9idR`) | **40 × 1 px**, primary `#0b57d0`, `right:0; top:24px`, `pointer-events:none`, `translate3d(0, round(y), 0)` | Marks the current scroll position; does **not** follow hover |
| Bubble (`.bButFf`) | **26 px** tall, min-width **72 px**, padding `2px 8px`, **14/20 px weight 500**, background surface @ 90 %, shadow `0 1px 2px …30%, 0 2px 6px 2px …15%`, **`border-bottom: 2px solid primary`**, radius **`4px 0 0 0`** (top-left only), flush with the zone's right edge | Looks like a tab sitting on a line: its bottom border *is* the hover line |
| Bubble position | `translate3d(0, clamp(pointerY − trackTop, 0, trackH), 0)`. The bubble's bottom edge sits at the pointer: it spans [y − 24, y + 2] | Clamped to the track; at rest (no hover) it follows the scroll position with sub-pixel transforms |
| Bubble text | `"Mon YYYY"` (short month + year) of the section under the pointer; `aria-valuetext` gives the long month (`"November YYYY"`) | One line, no counts |
| Bubble fade | `opacity .15s linear` | |
| Cursor | `row-resize` on the panel and the labels | |
| Press | **Jumps at once** (no smooth scroll) to the pressed rail point; `aria-valuenow` = press y ÷ track height, exactly (0.1296, 0.4774, 0.8241 for 112, 412, 712 of 864) | No snapping to labels |
| Rail → scroll mapping | **Piecewise linear by section**: rail fractions 0.1296 / 0.4769 / 0.8241 landed at scroll fractions 0.1372 / 0.4885 / 0.8267. While scrolling, rail px per 400 scroll px went 0.117 → 0.100 → 0.072 and jumped 0.384 at a month boundary | Each section has a fixed rail span, from its photo count; inside a section, position is linear in that section's pixels |
| Content size | Scroller ≈ **1.64 M px** high, from estimated sections; it grew by +1.4 k and +3.4 k px as jumped-to sections loaded, **while the rail marks stayed put** | Rail geometry comes from the estimates and doesn't move when real heights arrive |
| Keyboard (slider focused) | ↓/→ **+276 px**, ↑ **−299 px** (about one thumbnail row); PageDown **+843 px** (about a viewport less the header); PageUp **−8094 px** (to the previous section's start); Home → 0; End → max | Focus reveals the panel. The focus ring shows only in keyboard mode (`.uOat3d .q2Kjtf:focus{outline:auto}`) |
| Narrow widths | ≤ 1007 px: zone 36 px, panel 24 px; ≤ 599 px: width 0 (hidden). Touch mode (`.jGzJxb`): the bubble becomes a 16 px-radius pill with a 48 px round ↑↓ handle that slides in, `transform .135s cubic-bezier(0,0,.2,1)` | |
| z-index | Zone 150 (200 in touch mode); position line 1 inside the panel | |
| Reduced motion | No `prefers-reduced-motion` rules for the scrubber; only opacity fades are used | |

### 1.3 Section model (public write-up plus what the numbers show)

Harasymiv (2018): the server sends **sections with counts** up front. The client estimates each section's height as count × a typical aspect ratio, reserves placeholder space so "the scrollbar behaves properly", and when a section loads, shifts everything below it by the difference "within a single animation frame". The estimates are "wrong by tens of thousands of pixels", which doesn't matter as long as they are "vaguely representative". Scroll and resize handlers schedule one `requestAnimationFrame`; resize waits 500 ms; reads and writes are kept apart, positions are tracked rather than read back, and fast scrubbing skips loading full-resolution thumbnails.

That matches what I measured: rail positions are a function of the **section estimates** (stable), and the scroll mapping is linear **within each section**. Year labels are spaced by content, not by time (gaps from 24 px to 228 px between consecutive years). Immich implements the same model: `scrubberMonths` with a height share each, a `(month, percentWithinMonth)` ↔ scroll mapping, `lead-in` and `lead-out` segments for non-timeline content, `MIN_YEAR_LABEL_DISTANCE = 16`, `MIN_DOT_DISTANCE = 8`, and a dot only for segments taller than 5 px.

---

## 2. Tabist today (v0.12.0)

- `TimelineScrobbler.vue` is a 48 px fixed aside, **always visible** (`v-show="isScrollable"`, :271). Only the bubble fades (`isHovering || isDragging`).
- The rail is **linear in document pixels**: `railPositions(tops, maxScroll, railHeight)` (`scrubIndex.ts:40-52`). A drag calls `scroll.scrollToProgress(value)` = `value × maxScroll` (`TimelineScrobbler.vue:78-80`). The thumb is a `scroll(root)` CSS animation (:368-385).
- Marks: one tick per **day** (one SVG path), plus greedy labels by priority (relative day, year, month, Monday, day) with a 14 px gap (`placeLabels`). A press within 7 px of a label snaps to it (`SNAP_PX`).
- Good parts to keep: no JS per scroll frame (`progress` settles at `scrollend`, `useDocumentScroll.ts`); one SVG path for the ticks; the gesture is rAF-coalesced with pointer capture; the keyboard model (arrows = days, Page = months, Home/End); jump-then-mount (`ensureMounted`).

## 3. Why Nightly Sleep and Activity don't share the scrollbar

There is one `<TimelineScrobbler :groups="groupedSessions" />` (`src/timeline/App.vue:382`). It looks shared, but almost everything about it depends on the current view's DOM and data, so it comes out different in each view:

1. **Labels and ticks are rebuilt per view, with relative rules.** `groupedSessions` is the filtered grouping (`useTimelineFilters.ts:95-104`). `buildAnchors` labels each day *relative to the previous anchor in that list* (`timelineIndex.ts:143-192`: `trackYear`/`trackMonth`), so the same day is "Nov 23" or "Thu" in Activity and "Nov" or a year in Nightly, where there is usually one session per night. Ticks are per day (`ScrobblerMarks.vue` `tickPath`), so density differs too. Activity also leads with relative groups (Pinned, Last Night, Today, Yesterday, at priority 0).
2. **The rail is mapped to the whole document, which holds content that changes by view.**
   - The live window section is shown only on the unfiltered Activity view (`useTimelineFilters.ts:56-60` `showsLiveWindow`; `App.vue:313-314`). In Activity the top of the rail is a dead band (scroll 0 up to the first anchor's top); in Nightly it isn't there.
   - The mount spacer is sized from **all** sessions, not the filtered ones: `SessionFeed.vue:57` `unmountedHeight(groups, …)` with `groups = allGroups` (`App.vue:343-347`, `useFeedMount.ts`). Until the idle mount finishes (`useProgressiveMount`, `requestIdleCallback`), the Nightly page carries a spacer as tall as the whole unmounted Activity feed. `maxScroll` is inflated by it. Unmounted Nightly anchors are estimated from *filtered* heights only (`timelineIndex.ts:259`), so they bunch into the top of the rail, and dragging the lower part scrolls into blank spacer. When mounting completes the spacer drops to 0 and every mark jumps to new rail positions.
3. **Visibility depends on the view's height.** `isScrollable = maxScroll > 60 && groups.length > 0` (`TimelineScrobbler.vue:101-103`). The short Nightly list can fall under the threshold or flicker around it, so the scrubber exists in Activity and not in Nightly.
4. **Open Windows gets a broken rail.** The feed is hidden with `v-show` (`App.vue:343-344`), but the scrubber still gets `groupedSessions`; `filterSessions` doesn't filter on `"active"` (`utils/sessions.ts:96-98`). `useAnchorOffsets.probe` measures `.card-slot`s inside a `display:none` subtree: `getBoundingClientRect().top` is 0, so every anchor top equals `scrollY` (`useAnchorOffsets.ts:93-101`). All marks collapse onto one y, yet scrubbing scrolls the Open Windows content while the bubble names session days.
5. **No auto-hide at all.** `.timeline-scrobbler` has no hidden state (`TimelineScrobbler.vue:331-346`), only the bubble toggles. Photos hides everything until hover, focus, a drag or a fast scroll.

Root cause in one line: **the rail's geometry and labels are derived from the current view's live DOM and its pixel range** (dead bands, an unfiltered spacer, hidden subtrees), not from a view-independent section model. Photos derives the rail from stable section estimates and maps scroll *per section*.

---

## 4. Rebuild design for wave 3

### 4.1 One rail model, every feed view

New pure module `src/utils/railModel.ts`, replacing `railPositions`, `placeLabels` and most of `buildAnchors` labelling:

```ts
interface RailSection {            // one per calendar month (+ lead-in/lead-out)
  key: string;                     // "lead-in" | "YYYY-MM" | "pinned" | "lead-out"
  estHeight: number;               // Σ estimatedCardHeight + headings/gaps (timelineIndex estimates)
  railTop: number; railSpan: number;   // px on the track: share of Σ estHeight
  label: string; isYearStart: boolean;
  days: DayAnchor[];               // existing anchors, kept for bubble text, keyboard and day dots
}
buildRail(groups, { leadInHeight, trackHeight, now }): { sections, marks }
railToScroll(y, sections, measuredTops): number   // piecewise linear inside the section
scrollToRail(scrollY, sections, measuredTops): number
```

- **Sections are months** (Photos). Pinned, when shown, is its own first section labelled "Pinned". The live window (Activity only) and anything else above the feed become a **`lead-in` section** sized by its measured height, so the dead band is part of the model instead of being stretched over the rail. The trailing part of the page is `lead-out`.
- **Rail geometry comes from estimates only** (`estHeight` shares of the track). It never reads the mount spacer or `maxScroll`, so marks don't move while the feed mounts or when the spacer collapses, and the same month looks the same in every view.
- **Scroll mapping is per section.** `railToScroll` finds the section under y, takes `f = (y − railTop) / railSpan`, and returns `top_i + f × (top_{i+1} − top_i)`. Mounted sections use the measured tops from `useAnchorOffsets` (unchanged: one read per frame, never on scroll); others are estimated as they are now.
- **The label rule is the same in every view**, chosen by span (not by neighbour):
  - span ≥ 2 calendar years: **year labels plus month dots** (Photos);
  - otherwise: **month labels plus day dots**. Today, Yesterday and Last Night are not labelled on the rail; they show in the bubble only.
  - Greedy, top to bottom: a label is placed if it is ≥ **20 px** below the previous label (16 px pill + 4; Photos measured 24 px, Immich 16 px); the first and last sections are always labelled, and a colliding label before the last one is dropped. A dot is placed if its section's span is ≥ 5 px and it is ≥ **8 px** from the previous mark.
- **Fix the inputs.**
  - Give the scrubber `groups = []` in Open Windows (`selectedFilter === 'active'`) so it hides. A per-window rail could come later.
  - Make `SessionFeed`'s spacer count only the visible sessions: `unmountedHeight` over `shownGroups` order, or skip filtered cards inside `unmountedHeight`. Then `maxScroll` matches the view.
  - Replace `isScrollable`'s `> 60` with "content taller than 1.5 viewports" and apply it the same way in every view.

### 4.2 Visibility state machine (auto-hide)

States: `hidden` → `shown` → `hidden`. The panel is shown when **any** of these is true:

| Trigger | Rule |
|---|---|
| Hover | The pointer enters the **24 px hot zone** flush with the right edge; once shown, the **56 px panel** keeps it shown (`:hover` in CSS, as in Photos) |
| Focus | The slider has focus (`:focus-within`); keyboard users always see it |
| Drag | `isDragging` |
| Fast scroll | ≥ **3** scroll events in a burst, each ≥ **150 px** or ≥ **2 px/ms** (the burst breaks after a 150 ms gap). Slow reading scrolls never reveal it |
| Keep-alive | While shown, *any* scroll restarts the hide timer |

Hide **1500 ms** after the last scroll event, once no hover, focus or drag remains, with a **150 ms linear** fade (`opacity` + `visibility`, `transition-delay: 0` going in). In CSS:

```css
.timeline-scrobbler { visibility: hidden; opacity: 0;
  transition: opacity .15s linear, visibility .15s linear; }
.timeline-scrobbler:is(:hover, :focus-within, .is-scrolling, .is-dragging) {
  visibility: visible; opacity: 1; }
@media (prefers-reduced-motion: reduce) {
  .timeline-scrobbler, .timeline-scrobbler * { transition-duration: 0s !important; } }
```

The hot zone is a separate always-present 24 px element (`pointer-events:auto`, transparent), since a `visibility:hidden` panel can't be hovered.

### 4.3 Visuals (Photos-equivalent, with Tabist tokens)

- Track: a 2 px line at `var(--border-subtle)`, inset **24 px** top and bottom.
- Position marker: **40 × 1 px** `var(--accent)` line at the scroll position, replacing the 6×28 px pill.
- Year/month label: 12/16 px weight 500 pill, padding `0 8px`, radius 10 px, background `color-mix(in srgb, var(--bg-app) 60%, transparent)`, `var(--text-secondary)`.
- Dot: 4 px circle at `var(--border-color)` on a 1 px translucent backing.
- Bubble: 26 px tall, min-width 72 px, 14/20 weight 500, background `bg-app` @ 90 %, the Photos shadow, `border-bottom: 2px solid var(--accent)`, radius `4px 0 0 0`, right-aligned to the zone. **Its bottom edge sits on the pointer**, clamped to the track. Title is the day ("Tue, Nov 10"; "Pinned"; "Today"). Keep Tabist's "3 sessions · 41 tabs" as a second line only while dragging, or drop it to match Photos' single line (decide in review).
- At rest (shown by scroll or focus) the bubble sits on the position marker and names the settled day.
- Cursor: `row-resize`.

### 4.4 Input

- **Press anywhere** on the panel: jump at once (`behavior:"auto"`) to `railToScroll(y)`. **Drop `SNAP_PX` label snapping**: Photos maps the pointer exactly. A label is just rail, so press and drag are uniform. A day not mounted yet keeps today's `ensureMounted`-then-scroll path.
- **Drag**: pointer capture plus window listeners as now, rAF-coalesced; `aria-valuenow` = rail fraction (0–1, as Photos); `aria-valuetext` = the day title.
- **Hover**: a `pointermove` listener lives only on the shown panel; the bubble's y is written in a single rAF as `translate3d`.
- **Keyboard** (slider focused): keep Tabist's model (↑↓ day, PageUp/PageDown month = section, Home/End), which is richer than Photos' row and viewport steps. Focus reveals the panel; the focus ring shows only on `:focus-visible`.

### 4.5 Performance budget (idle 0 % CPU, < 20 MB)

- **The position marker follows scroll on the compositor.** Use one Web Animation with **keyframes at section boundaries**: `marker.animate(sections.map(s => ({ offset: s.scrollTop / maxScroll, transform: \`translateY(${s.railTop}px)\` })), { timeline: new ScrollTimeline({ source: document.documentElement }), fill: "both", easing: "linear" })`. That gives piecewise-linear mapping with **no JS per scroll frame**. Rebuild the keyframes only when tops or `maxScroll` change, which `useAnchorOffsets` already reports. Fallback: CSS `--progress` set at `scrollend`, as today.
- **Scroll listener**: one passive `scroll` listener on `window` that reads `performance.now()` and `scrollY` (no layout is pending during a scroll, so the read is cheap) and touches the DOM only on a state change (toggles `.is-scrolling`). One self-re-arming `setTimeout` checks `lastScrollAt` instead of clearing a timer on every event. **No rAF loop**, no ResizeObserver work on scroll, and no listeners firing at idle.
- Marks render once per model change (v-for over placed marks only; for hundreds of day dots, one SVG path as now). Positions are `transform`s; the panel gets `contain: layout paint style` and `will-change: opacity` **only while shown** (the class is removed when hidden, so the layer is freed).
- Memory: the model is O(months + days) typed arrays; no per-scroll allocation.
- Reduced motion: every transition 0 s; the marker animation is position mapping, not decoration, so it stays (it moves 1:1 with the scroll).

### 4.6 Files touched (expected)

`TimelineScrobbler.vue` (state machine, hot zone, new visuals); `scrobbler/ScrobblerMarks.vue` (label pills and dots); `scrobbler/ScrobblerBubble.vue` (tab style, bottom edge on the pointer); `useScrubGesture.ts` (hover only while shown; no snap); new `utils/railModel.ts` (sections, mapping, placement); `scrubIndex.ts` (keep `floorIndex`, `anchorScrollTop`, `tickPath`; retire `railPositions` and `placeLabels`); `timelineIndex.ts` (labels move to the rail model; anchors stay); `SessionFeed.vue:57` (spacer over visible sessions); `App.vue:382` (`groups` empty for Open Windows; lead-in height from the live window section). Versioning: a UI change, so **minor**.

---

## 5. Playwright test plan (wave 3)

Use the `tests/scrobbler.spec.ts` helpers (`openTimeline`, `seedSessions`, `makeRealisticSessions`/`STRESS_SHAPE`). New fixture `RAIL_SHAPE`: about 2.5 years of sessions, with nightly sessions on most days and 2–6 other sessions a day, plus 2 pinned.

Pure model (`tests/rail-model.spec.ts`, no browser):

1. `buildRail` gives sections in feed order; `railTop` increases monotonically; Σ `railSpan` = the track height; lead-in and lead-out spans equal their share.
2. `railToScroll ∘ scrollToRail` is the identity (±0.5 px) at 1,000 random points; both are piecewise linear (exact at section boundaries).
3. Label placement: no two labels closer than 20 px; dots ≥ 8 px from any mark; first and last sections labelled; year mode above 2 years of span, month mode below.
4. The same month gets the same label kind in the Activity and Nightly section lists (label text doesn't depend on its neighbours).

E2E (`tests/scrobbler.spec.ts`, extended):

5. **Hidden at rest**: after load and 2 s idle, the panel has `opacity: 0` and `visibility: hidden`; `elementFromPoint` at the panel's centre is not inside it.
6. **Hot zone**: pointer at `innerWidth − 12` → shown within 250 ms. Then at `innerWidth − 50` → still shown (panel hover). Then at `innerWidth − 80` → hidden within 1.8 s.
7. **Fast scroll reveals, slow doesn't**: three `mouse.wheel(0, 300)` about 60 ms apart → `.is-scrolling` and `opacity: 1`. After it hides, eight `wheel(0, 40)` 300 ms apart → it never shows (poll the whole time).
8. **Auto-hide timing**: after a reveal, hidden at 1500 ms + 150 ms (±250 ms) after the last wheel; a slow scroll while shown postpones the hide.
9. **Drag keeps it shown**: press, move, hold 3 s → shown; release → hidden about 1.65 s later.
10. **Focus**: Tab to the slider → shown; blur → hidden. With `page.emulateMedia({ reducedMotion: "reduce" })` every transition on the panel and bubble computes to `0s`.
11. **Cross-view consistency**: for Activity and Nightly Sleep, the scrubber is present and shown on hover, uses the same label mode, and `aria-valuetext` uses the same format. Pressing the bottom of the track **right after switching views, before `allMounted`**, lands with the view's oldest day in the viewport (no blank-spacer zone), and `scrollY ≈ maxScroll`.
12. **Open Windows**: the scrubber is absent (or `groups` empty: no marks, not focusable).
13. **Stable while mounting**: record every label's `transform` immediately after load and again after `allMounted`; they match within 1 px.
14. **Mapping accuracy**: press at a month label's y → that month's first card is at `ANCHOR_HEADER_OFFSET` (±2 px). Press at the y halfway through a mounted month → `scrollY` is halfway between its top and the next month's top (±2 px).
15. **The marker follows scroll without JS**: `window.scrollTo(…)` and, in the next frame, the marker's computed `transform` equals `scrollToRail(scrollY)` (±1 px), with no `progress` update needed (also true for the 1 M px stress fixture).
16. **Idle cost**: after the panel hides, wrap `requestAnimationFrame`, `setTimeout` and the scroll listener in counters for 3 s → 0 calls. During a 1 s programmatic slow scroll, CDP `Performance.getMetrics` `LayoutCount` grows by ≤ 2. Re-run `tests/perf/bench.spec.ts`; memory stays < 20 MB.
17. **Keyboard regression**: the existing "arrows step days, Page keys months, Home/End" test passes unchanged, in Activity and in Nightly.
18. **Visual**: update `tests/visual.spec.ts` baselines for the scrubber in its shown state (hover) and hidden state, light and dark.

## 6. Follow-ups after v0.15.0 (TODO §6 scrubber nits)

- **Pinned vs the newest month.** Pinned is usually a sliver at the top of the track, so its label and the newest month's collided and Pinned was dropped. Now both stay: the newest month's label steps down to `Pinned.y + LABEL_GAP_PX` (the only label whose `y` is not its section's start; the press mapping is unchanged, a label is just rail). The usual greedy placement then runs on that `y`.
- **Year on month labels** (month mode). A month label names its year only where the year changes: on the first month label when it is not the current year, then on each label in another year than the label above it ("Dec", "Nov", …, "Dec 2025", "Nov"). It is decided over the labels *placed*, so the year still shows when the month that turns it was dropped for room. This is the one label text that depends on its neighbours; the label kind and the year labels of year mode do not.
- **`aria-valuetext`** leads with the month and its session count, then the day with its own counts: "March 2026, 14 sessions. Tue, Mar 10: 2 sessions, 41 tabs" ("Pinned: 2 sessions, 9 tabs" for Pinned). The bubble is unchanged.
