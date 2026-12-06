import { onScopeDispose, type Ref, shallowRef } from "vue";
import {
	createKeymap,
	createSequenceMatcher,
	eventChord,
	type KeyBinding,
	type Keymap,
	SEQUENCE_TIMEOUT_MS,
} from "../commands/keymap";
import type { CommandRegistry, CommandTarget } from "../commands/types";
import { isTextEntry, KEY_LAYER, useKeyLayer } from "./useKeyLayer";

const TARGET_SELECTOR = "[data-session-id],[data-tab-id],[data-live-tab-id]";

/**
 * The targets a key could mean with focus on `el`, most specific first: a
 * focused saved row is its tab, then its session; a live row its tab;
 * anything else (and every one of those) also the page.
 */
export function targetsAt(el: Element | null): CommandTarget[] {
	const out: CommandTarget[] = [];
	const hit = el?.closest<HTMLElement>(TARGET_SELECTOR);
	if (hit) {
		const { tabId, liveTabId } = hit.dataset;
		const sessionId =
			hit.closest<HTMLElement>("[data-session-id]")?.dataset.sessionId;
		if (liveTabId !== undefined) {
			const windowId = Number(
				hit.closest<HTMLElement>("[data-window-id]")?.dataset.windowId,
			);
			out.push({ kind: "live-tab", windowId, tabId: Number(liveTabId) });
		} else if (tabId !== undefined && sessionId !== undefined) {
			out.push({ kind: "tab", sessionId, tabId });
		}
		if (sessionId !== undefined) out.push({ kind: "session", sessionId });
	}
	out.push({ kind: "global" });
	return out;
}

export interface UseKeymapOptions {
	/** What `<leader>` expands to (default Space) */
	leader?: string;
	/** Pending-sequence timeout (default 1000 ms) */
	timeout?: number;
	/** Whether the selection target applies (e.g. tabs are selected) */
	selectionActive?: () => boolean;
	/**
	 * Read at each key press: while false the layer ignores keys and drops
	 * any pending sequence, so a prefix typed in a menu cannot complete
	 * once it closes (default: always on)
	 */
	enabled?: () => boolean;
}

/**
 * Installs `bindings` on the page as the FEED key layer, running commands
 * through `registry`. The target is resolved at key press time from the
 * focused element (`targetsAt`); a command runs on the first target it
 * accepts, or the key is left alone.
 *
 * In a text field only chords with Ctrl, Alt or ⌘ count (`$mod+k` still
 * works while typing; `j` types a j). `pending` holds the chords typed so
 * far of an unfinished sequence, for a which-key hint.
 */
export function useKeymap(
	registry: CommandRegistry,
	bindings: readonly KeyBinding[],
	opts: UseKeymapOptions = {},
): { keymap: Keymap; pending: Readonly<Ref<readonly string[]>> } {
	const keymap = createKeymap(bindings, { leader: opts.leader });
	const timeout = opts.timeout ?? SEQUENCE_TIMEOUT_MS;
	const matcher = createSequenceMatcher(keymap, timeout);
	const pending = shallowRef<readonly string[]>([]);
	let timer: ReturnType<typeof setTimeout> | undefined;

	function setPending(chords: readonly string[]) {
		clearTimeout(timer);
		pending.value = chords;
		if (chords.length > 0) {
			timer = setTimeout(() => {
				matcher.reset();
				pending.value = [];
			}, timeout);
		}
	}

	function run(command: string): boolean {
		const candidates = targetsAt(document.activeElement);
		if (opts.selectionActive?.()) {
			candidates.splice(candidates.length - 1, 0, { kind: "selection" });
		}
		const target = candidates.find((t) => registry.canRun(command, t));
		return !!target && registry.run(command, target);
	}

	onScopeDispose(() => clearTimeout(timer));

	useKeyLayer(
		KEY_LAYER.FEED,
		(event) => {
			if (opts.enabled && !opts.enabled()) {
				if (pending.value.length > 0) {
					matcher.reset();
					setPending([]);
				}
				return;
			}
			const chord = eventChord(event);
			if (!chord) return;
			const strong = event.ctrlKey || event.altKey || event.metaKey;
			if (!strong && isTextEntry(event.composedPath()[0] ?? event.target)) {
				return;
			}
			const result = matcher.feed(chord, event.timeStamp);
			setPending(matcher.pending);
			if (result.kind === "pending") return true;
			if (result.kind === "match") return run(result.command);
			return;
		},
		{ allowInInputs: true },
	);

	return { keymap, pending };
}

/** The default bindings of every command in a registry (`keysFor`). */
export function registryBindings(registry: CommandRegistry): KeyBinding[] {
	return registry.commands.flatMap((c) =>
		registry.keysFor(c.id).map((keys) => ({ keys, command: c.id })),
	);
}
