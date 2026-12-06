import {
	onScopeDispose,
	onUnmounted,
	type Ref,
	ref,
	shallowRef,
	watch,
} from "vue";

type NearCallback = (isNear: boolean) => void;

interface SharedObserver {
	io: IntersectionObserver;
	callbacks: WeakMap<Element, NearCallback>;
}

// One observer per margin, shared by every caller
const observers = new Map<string, SharedObserver>();

function observerFor(rootMargin: string): SharedObserver {
	let shared = observers.get(rootMargin);
	if (!shared) {
		const callbacks = new WeakMap<Element, NearCallback>();
		const io = new IntersectionObserver(
			(entries) => {
				for (const e of entries) callbacks.get(e.target)?.(e.isIntersecting);
			},
			{ rootMargin },
		);
		shared = { io, callbacks };
		observers.set(rootMargin, shared);
	}
	return shared;
}

/** Calls `callback` whenever `target` enters or leaves `rootMargin` of the viewport */
function observe(
	target: Element,
	rootMargin: string,
	callback: NearCallback,
): () => void {
	const { io, callbacks } = observerFor(rootMargin);
	callbacks.set(target, callback);
	io.observe(target);
	return () => {
		io.unobserve(target);
		callbacks.delete(target);
	};
}

/**
 * Becomes true (and stays true) once `el` comes within `rootMargin` of the
 * viewport. Lets long lists defer work for content far off-screen, e.g.
 * hover-only controls that are invisible until the pointer reaches them.
 */
export function useNearViewport(
	el: Ref<Element | null>,
	rootMargin = "1500px 0px",
): Ref<boolean> {
	const near = ref(typeof IntersectionObserver === "undefined");
	let unobserve: (() => void) | null = null;

	function stop() {
		unobserve?.();
		unobserve = null;
	}

	const stopWatch = watch(
		el,
		(target) => {
			stop();
			if (near.value || !target) return;
			unobserve = observe(target, rootMargin, (isNear) => {
				if (!isNear) return;
				near.value = true;
				stop();
				stopWatch();
			});
		},
		{ immediate: true, flush: "post" },
	);

	onUnmounted(() => {
		stop();
		stopWatch();
	});

	return near;
}

/**
 * Whether `el` is within `rootMargin` of the viewport right now: unlike
 * `useNearViewport`, it turns false again when `el` moves away. False
 * until the first observation.
 */
export function useWithinViewport(
	el: Readonly<Ref<Element | null>>,
	rootMargin: string,
): Readonly<Ref<boolean>> {
	const within = shallowRef(false);
	if (typeof IntersectionObserver === "undefined") return within;
	let unobserve: (() => void) | null = null;

	watch(
		el,
		(target) => {
			unobserve?.();
			unobserve = target
				? observe(target, rootMargin, (isNear) => {
						within.value = isNear;
					})
				: null;
		},
		{ immediate: true, flush: "post" },
	);

	onScopeDispose(() => unobserve?.());

	return within;
}
