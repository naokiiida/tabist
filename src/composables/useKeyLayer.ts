import { getCurrentScope, onScopeDispose } from "vue";

/**
 * Priorities of the page's keyboard layers: a keydown goes to the highest
 * layer first and stops at the first one that consumes it. Esc therefore
 * closes a modal before a menu, a menu before clearing the selection, and
 * the selection before anything the feed binds.
 */
export const KEY_LAYER = {
	MODAL: 400,
	MENU: 300,
	SELECTION: 200,
	FEED: 100,
	GLOBAL: 0,
} as const;

/** Return `true` to consume the event (preventDefault, no lower layer sees it). */
export type KeyLayerHandler = (event: KeyboardEvent) => boolean | undefined;

export interface KeyLayerOptions {
	/** Also receive keys typed into text fields (by default they are left alone) */
	allowInInputs?: boolean;
	/**
	 * Lower layers get no keys at all while this layer is registered (a modal
	 * dialog); unconsumed keys keep their default action.
	 */
	exclusive?: boolean;
}

interface Layer {
	priority: number;
	handler: KeyLayerHandler;
	allowInInputs: boolean;
	exclusive: boolean;
}

// One stack per document: each extension page is its own module instance
const layers: Layer[] = [];

// Inputs whose keys are not text entry (checkboxes, buttons, …)
const NON_TEXT_INPUTS = new Set([
	"button",
	"checkbox",
	"color",
	"file",
	"image",
	"radio",
	"range",
	"reset",
	"submit",
]);

/** Whether keys pressed in `el` are typing (text fields, selects, contenteditable) */
export function isTextEntry(el: EventTarget | null): boolean {
	if (!(el instanceof Element)) return false;
	if (el instanceof HTMLInputElement) return !NON_TEXT_INPUTS.has(el.type);
	if (el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) {
		return true;
	}
	return el instanceof HTMLElement && el.isContentEditable;
}

function onKeydown(event: KeyboardEvent) {
	// Held keys, and keys that compose text through an IME, are not commands
	if (event.repeat || event.isComposing || event.keyCode === 229) return;
	const typing = isTextEntry(event.composedPath()[0] ?? event.target);
	// A handler may unregister layers (closing a modal): walk a snapshot
	for (const layer of [...layers]) {
		if (!typing || layer.allowInInputs) {
			if (layer.handler(event) === true) {
				event.preventDefault();
				event.stopPropagation();
				return;
			}
		}
		if (layer.exclusive) return;
	}
}

/**
 * Registers a keyboard layer for the current effect scope (component setup
 * or `effectScope`); it is removed when the scope is disposed. One `window`
 * keydown listener serves every layer: attached with the first, removed
 * with the last. Ignores auto-repeat, IME composition and, unless
 * `allowInInputs`, keys typed into text fields.
 *
 * Layers of equal priority are asked newest first. Returns the unregister
 * function, for use outside a scope.
 */
export function useKeyLayer(
	priority: number,
	handler: KeyLayerHandler,
	opts: KeyLayerOptions = {},
): () => void {
	const layer: Layer = {
		priority,
		handler,
		allowInInputs: opts.allowInInputs ?? false,
		exclusive: opts.exclusive ?? false,
	};
	const at = layers.findIndex((l) => l.priority <= priority);
	layers.splice(at === -1 ? layers.length : at, 0, layer);
	if (layers.length === 1) window.addEventListener("keydown", onKeydown);

	let registered = true;
	function unregister() {
		if (!registered) return;
		registered = false;
		layers.splice(layers.indexOf(layer), 1);
		if (layers.length === 0) window.removeEventListener("keydown", onKeydown);
	}
	if (getCurrentScope()) onScopeDispose(unregister);
	return unregister;
}
